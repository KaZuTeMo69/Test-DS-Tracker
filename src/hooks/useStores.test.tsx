// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../lib/settings";
import { useSettingsState } from "./useSettings";
import { useStores } from "./useStores";

const LINKED = { headers: ["Store Name", "City"], rows: [["Olaya", "Riyadh"]] };
const NEW = { headers: ["الفرع", "City"], rows: [["العليا", "Riyadh"]] };
const link = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const notify = () => {};
let down = false;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("dst.sheetId", "LINKED");
  down = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (down) throw new TypeError("offline");
      const t = url.includes("/NEW/") ? NEW : LINKED;
      const table = {
        cols: t.headers.map((label) => ({ label })),
        rows: t.rows.map((r) => ({ c: r.map((v) => ({ v })) })),
        parsedNumHeaders: 1,
      };
      const text = `google.visualization.Query.setResponse(${JSON.stringify({ status: "ok", table })});`;
      return { ok: true, status: 200, text: async () => text };
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const open = async () => {
  const view = renderHook(() => useStores(notify));
  await act(async () => {});
  return view.result;
};

describe("the Columns menu's sheet", () => {
  it("stays on a new sheet waiting for its columns while the linked one refreshes", async () => {
    const data = await open();
    expect(data.current.sheetTable?.id).toBe("LINKED");
    await act(async () => void (await data.current.importSheet(link("NEW"))));
    expect(data.current.sheetTable?.id).toBe("NEW");
    await act(async () => data.current.syncSheet());
    expect(data.current.sheetTable?.id).toBe("NEW");
    expect(data.current.stores.map((s) => s.name)).toEqual(["Olaya"]);
    // Its columns chosen, it becomes the linked sheet
    await act(async () => void (await data.current.applyColumnChoices({ name: "الفرع" })));
    expect(data.current.sheetId).toBe("NEW");
    expect(data.current.stores.map((s) => s.name)).toEqual(["العليا"]);
  });

  it("is there when the linked sheet's own Store Name column is renamed", async () => {
    localStorage.setItem("dst.sheetId", "NEW");
    const data = await open();
    expect(data.current.syncError).toContain("Store Name");
    expect(data.current.sheetTable?.headers).toEqual(NEW.headers);
  });

  it("goes back to the linked sheet when the window is opened again, and to none without one", async () => {
    const data = await open();
    await act(async () => void (await data.current.importSheet(link("NEW"))));
    act(() => data.current.startImport());
    expect(data.current.sheetTable?.id).toBe("LINKED");
    expect(data.current.error).toBeNull();
    act(() => data.current.resetSample());
    expect(data.current.sheetTable).toBeNull();
  });

  it("says in the window why the linked sheet couldn't be read with the chosen columns", async () => {
    const data = await open();
    down = true;
    await act(async () => void (await data.current.applyColumnChoices({ city: "City" })));
    expect(data.current.error).toContain("Couldn't reach the Google Sheet");
    expect(data.current.stores.map((s) => s.name)).toEqual(["Olaya"]);
  });
});

describe("settings", () => {
  it("two changes made together are both kept", () => {
    const { result } = renderHook(() => useSettingsState());
    act(() => {
      result.current.updateSettings({ includeVat: true });
      result.current.updateSettings({ leadDays: 77 });
    });
    const want = { ...DEFAULT_SETTINGS, includeVat: true, leadDays: 77 };
    expect(result.current.settings).toEqual(want);
    expect(JSON.parse(localStorage.getItem("dst.settings")!)).toEqual(want);
  });
});
