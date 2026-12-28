// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import BackupSection from "./BackupSection";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const pick = async (entries: Record<string, string>) => {
  render(<BackupSection />);
  const text = JSON.stringify({ kind: "ds-tracker-backup", format: 1, entries, layers: [] });
  const file = Object.assign(new File([text], "b.json"), { text: async () => text });
  fireEvent.change(screen.getByLabelText("Backup file to restore"), { target: { files: [file] } });
  await screen.findByText("Replace this browser's data");
};

describe("a backup that links a sheet", () => {
  it("is warned about when it isn't the sheet linked now", async () => {
    localStorage.setItem("dst.sheetId", "MY-OWN-SHEET-111111");
    await pick({ sheetId: "ANOTHER-SHEET-222222" });
    const alert = screen.getByRole("alert").textContent;
    expect(alert).toContain("different Google Sheet");
    expect(alert).toContain("222222");
  });

  it("isn't when it's the same one, there's none in the file, or none is linked", async () => {
    localStorage.setItem("dst.sheetId", "SAME");
    await pick({ sheetId: "SAME" });
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    await pick({});
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    localStorage.clear();
    await pick({ sheetId: "SAME" });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
