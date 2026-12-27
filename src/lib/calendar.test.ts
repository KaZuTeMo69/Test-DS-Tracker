import { describe, expect, it } from "vitest";
import { parseCSVData } from "./importer";
import { foldLine, icsText, renewalCalendar, renewalEvents } from "./calendar";

const days = { leadDays: 90, warningDays: 30 };
const on = new Date(Date.UTC(2026, 0, 1));
const stamp = new Date(Date.UTC(2026, 0, 1, 8, 30, 0));
const stores = parseCSVData(
  [
    "Store Name,City,DS Code,Contract Duration,Contract Start Date,Annual Rent W/O VAT,Contract No",
    'Olaya; North,Riyadh,DS-1,2,2025-03-01,"180,000",C-77', // ends 28 Feb 2027
    "Corniche,Jeddah,,1,2025-03-01,90000,", // ends 28 Feb 2026: renewal started 30 Nov 2025, before `on`
    "Old,Dammam,DS-3,1,2023-01-01,50000,", // ended in 2023
    "No dates,Riyadh,DS-4,,,40000,",
  ].join("\n"),
);

describe("renewal events", () => {
  it("a store gets Start renewal (lead days before the end) and Contract ends; past dates are left out", () => {
    const events = renewalEvents(stores, days, on);
    expect(events.map((e) => [e.summary, e.date.toISOString().slice(0, 10)])).toEqual([
      ["Contract ends: Corniche", "2026-02-28"],
      ["Start renewal: Olaya; North (DS-1)", "2026-11-30"],
      ["Contract ends: Olaya; North (DS-1)", "2027-02-28"],
    ]);
  });

  it("reminders when Renew soon starts and on the day; ids stay the same from one export to the next", () => {
    const [, start] = renewalEvents(stores, days, on);
    expect(start.alarmsDaysBefore).toEqual([30, 0]);
    expect(start.uid).toBe("ds-1-renewal@ds-tracker");
    expect(renewalEvents(stores, days, on)[0].uid).toBe("corniche-end@ds-tracker");
    expect(renewalEvents(stores, { leadDays: 90, warningDays: 0 }, on)[1].alarmsDaysBefore).toEqual([0]);
  });
});

describe("event ids", () => {
  const list = (rows: string[]) =>
    parseCSVData(["Store Name,City,DS Code,Contract Duration,Contract Start Date", ...rows].join("\n"));
  const uids = (rows: string[]) => renewalEvents(list(rows), days, on).map((e) => e.uid);

  it("differ for Arabic names, repeated names and repeated codes", () => {
    const ids = uids([
      "العليا,Riyadh,,2,2026-06-01",
      "الملقا,Riyadh,,2,2026-06-01",
      "Shop,Riyadh,,2,2026-06-01",
      "Shop,Jeddah,,2,2026-06-01",
      "Shop,Jeddah,,2,2026-06-01",
      "A,Riyadh,DS-9,2,2026-06-01",
      "B,Riyadh,DS-9,2,2026-06-01",
    ]);
    expect(ids).toHaveLength(14);
    expect(new Set(ids).size).toBe(14);
  });

  it("don't depend on the order of the stores", () => {
    const rows = ["العليا,Riyadh,,2,2026-06-01", "Shop,Riyadh,,2,2026-06-01", "Shop,Jeddah,,2,2026-06-01"];
    expect(uids(rows).sort()).toEqual(uids([...rows].reverse()).sort());
  });
});

describe("the calendar file", () => {
  const { text, count } = renewalCalendar(stores, days, on, stamp);

  it("is a VCALENDAR of all-day events with CRLF line ends", () => {
    expect(count).toBe(3);
    expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(text).toContain("DTSTART;VALUE=DATE:20261130\r\nDTEND;VALUE=DATE:20261201");
    expect(text).toContain("DTSTAMP:20260101T083000Z");
    expect(text).toContain("TRIGGER:-P30D");
    expect(text).toContain("TRIGGER:PT9H");
    expect(text.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it("escapes the store's text and gives its details", () => {
    expect(text).toContain("SUMMARY:Start renewal: Olaya\\; North (DS-1)");
    const unfolded = text.replace(/\r\n /g, "");
    expect(unfolded).toContain(
      "Contract C-77\\nContract ends 28 Feb 2027\\nTerm: 2\\nAnnual rent: SAR 180K (without VAT)",
    );
  });

  it("with no dates ahead it still is a valid, empty calendar", () => {
    const empty = renewalCalendar(stores.slice(2), days, on, stamp);
    expect(empty.count).toBe(0);
    expect(empty.text).toContain("BEGIN:VCALENDAR");
    expect(empty.text).not.toContain("VEVENT");
  });
});

describe("calendar text", () => {
  it("escapes backslashes, semicolons, commas and line breaks", () => {
    expect(icsText("a\\b;c,d\ne")).toBe("a\\\\b\\;c\\,d\\ne");
  });

  it("folds long lines at 75 bytes, Arabic included, without splitting a character", () => {
    const line = "DESCRIPTION:" + "متجر العليا ".repeat(12);
    const folded = foldLine(line);
    const parts = folded.split("\r\n");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.every((p) => new TextEncoder().encode(p).length <= 75)).toBe(true);
    expect(parts.map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(line);
  });
});
