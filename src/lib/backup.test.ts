import { describe, expect, it } from "vitest";
import { ZoneLayer } from "../types";
import { toLayer } from "./layers";
import { BACKUP_KIND, backupFileName, collectBackup, readBackup, restoreBackup } from "./backup";
import { DEFAULT_SETTINGS } from "./settings";

// A stand-in for localStorage, and for the browser's layer database
const memoryStorage = (data: Record<string, string> = {}) => ({
  data,
  getItem: (k: string) => data[k] ?? null,
  setItem: (k: string, v: string) => void (data[k] = v),
  removeItem: (k: string) => void delete data[k],
});
const memoryLayers = (layers: ZoneLayer[] = []) => {
  const store = { layers: [...layers] };
  return {
    store,
    load: async () => ({ layers: [...store.layers] }),
    replace: async (list: ZoneLayer[]) => void (store.layers = [...list]),
  };
};

const LAYER = toLayer({
  id: "L1",
  name: "Riyadh coverage",
  zones: [
    {
      id: "Z1",
      name: "Olaya",
      polygons: [
        [
          [
            [24.7, 46.6],
            [24.7, 46.7],
            [24.8, 46.7],
          ],
        ],
      ],
    },
  ],
})!;
const POTENTIAL = { id: "P1", name: "Malqa site", lat: 24.8, lng: 46.6, status: "study" };

const browser = () =>
  memoryStorage({
    "dst.settings": JSON.stringify({ ...DEFAULT_SETTINGS, leadDays: 120, includeVat: true }),
    "dst.baseMap": JSON.stringify({ base: "positron", day: "positron" }),
    "dst.potentials": JSON.stringify([POTENTIAL]),
    "dst.sheetId": "SHEET_ABC",
    "dst.orsKey": "secret-key",
    "dst.panelOpen": "1",
  });

describe("making a backup", () => {
  it("holds the settings, base map, Potentials and layers; the sheet and key only when chosen", async () => {
    const b = await collectBackup({ sheet: false, orsKey: false }, browser(), memoryLayers([LAYER]));
    expect(b.kind).toBe(BACKUP_KIND);
    expect(Object.keys(b.entries).sort()).toEqual(["baseMap", "potentials", "settings"]);
    expect(b.layers).toEqual([LAYER]);
    const all = await collectBackup({ sheet: true, orsKey: true }, browser(), memoryLayers());
    expect(all.entries.sheetId).toBe("SHEET_ABC");
    expect(all.entries.orsKey).toBe("secret-key");
  });

  it("says so when the layers can't be read, rather than saving none", async () => {
    const blocked = { ...memoryLayers(), load: () => Promise.reject(new Error("blocked")) };
    const b = await collectBackup({ sheet: true, orsKey: false }, browser(), blocked);
    const { backup, summary } = readBackup(JSON.stringify(b));
    expect(summary.layers).toBeNull();
    // Restoring it keeps the layers the browser has
    const mine = memoryLayers([LAYER]);
    await restoreBackup(backup, memoryStorage(), mine);
    expect(mine.store.layers).toEqual([LAYER]);
  });

  it("is named by its day", () => {
    expect(backupFileName(new Date(Date.UTC(2026, 11, 25)))).toBe("ds-tracker-backup-2026-12-25.json");
  });
});

describe("reading a backup", () => {
  it("says what it holds", async () => {
    const b = await collectBackup({ sheet: true, orsKey: false }, browser(), memoryLayers([LAYER]));
    const { summary } = readBackup(JSON.stringify(b));
    expect(summary).toMatchObject({ potentials: 1, layers: 1, zones: 1, settings: true, sheet: true, orsKey: false });
  });

  it("refuses a file that isn't one, or one from a newer app", () => {
    expect(() => readBackup("not json")).toThrow("isn't a DS Tracker backup");
    expect(() => readBackup(JSON.stringify({ stores: [] }))).toThrow("isn't a DS Tracker backup");
    expect(() => readBackup(JSON.stringify({ kind: BACKUP_KIND, format: 99 }))).toThrow("newer version");
  });

  it("keeps only what the app can read: broken Potentials and layers left out, settings cleaned", () => {
    const { backup, summary } = readBackup(
      JSON.stringify({
        kind: BACKUP_KIND,
        format: 1,
        entries: {
          settings: JSON.stringify({ leadDays: -5, includeVat: "yes" }),
          potentials: JSON.stringify([POTENTIAL, { name: "No place" }]),
          sheetId: "bad id/../x",
          unknown: "ignored",
        },
        layers: [LAYER, { name: "no id" }],
      }),
    );
    expect(summary).toMatchObject({ potentials: 1, layers: 1, sheet: false });
    expect(JSON.parse(backup.entries.settings!).leadDays).toBe(DEFAULT_SETTINGS.leadDays);
    expect(Object.keys(backup.entries)).not.toContain("unknown");
  });
});

describe("restoring a backup", () => {
  it("replaces this browser's data with the backup's, round trip", async () => {
    const from = await collectBackup({ sheet: true, orsKey: true }, browser(), memoryLayers([LAYER]));
    const to = memoryStorage({ "dst.potentials": "[]", "dst.settings": "{}", "dst.panelOpen": "0" });
    const layers = memoryLayers([{ ...LAYER, id: "OLD" }]);
    await restoreBackup(readBackup(JSON.stringify(from)).backup, to, layers);
    expect(JSON.parse(to.data["dst.potentials"])[0].name).toBe("Malqa site");
    expect(JSON.parse(to.data["dst.settings"]).leadDays).toBe(120);
    expect(to.data["dst.sheetId"]).toBe("SHEET_ABC");
    expect(to.data["dst.orsKey"]).toBe("secret-key");
    expect(to.data["dst.panelOpen"]).toBe("0"); // not part of a backup
    expect(layers.store.layers.map((l) => l.id)).toEqual(["L1"]);
  });

  it("a backup without the sheet or key keeps this browser's; one without Potentials clears them", async () => {
    const from = await collectBackup({ sheet: false, orsKey: false }, memoryStorage(), memoryLayers());
    const to = memoryStorage({ "dst.sheetId": "MINE", "dst.orsKey": "my-key", "dst.potentials": "[{}]" });
    await restoreBackup(readBackup(JSON.stringify(from)).backup, to, memoryLayers());
    expect(to.data["dst.sheetId"]).toBe("MINE");
    expect(to.data["dst.orsKey"]).toBe("my-key");
    expect(to.data["dst.potentials"]).toBeUndefined();
  });

  it("leaves everything as it was when it fails part way", async () => {
    const from = await collectBackup({ sheet: true, orsKey: true }, browser(), memoryLayers([LAYER]));
    const mine = { "dst.settings": '{"leadDays":30}', "dst.sheetId": "MINE" };
    const to = memoryStorage({ ...mine });
    const full = { ...memoryLayers(), replace: () => Promise.reject(new Error("storage full")) };
    await expect(restoreBackup(from, to, full)).rejects.toThrow("storage full");
    expect(to.data).toEqual(mine);
  });

  it("says so when the browser can't save", async () => {
    const { backup } = readBackup(JSON.stringify({ kind: BACKUP_KIND, format: 1 }));
    await expect(restoreBackup(backup, null, memoryLayers())).rejects.toThrow("doesn't let the app save");
  });
});
