import { Store } from "../types";
import { formatDate, RenewalDays, today } from "./contract";
import { fmtN } from "./format";
import { storeRenewal } from "./renewal";

/**
 * The renewals as a calendar file (iCalendar, .ics) to import into Google Calendar, Outlook or Apple Calendar: per
 * store with an end date, an all-day "Start renewal" on the day its renewal window opens (with reminders when
 * "Renew soon" starts and on the day) and a "Contract ends" on its end date. Dates already past are left out.
 * Each event's UID stays the same from one export to the next, so importing a newer file updates the events
 * instead of adding them twice.
 */

const pad = (n: number) => String(n).padStart(2, "0");
const icsDate = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}`;
const nextDay = (d: Date) => new Date(d.getTime() + 86_400_000);

/** Text in a calendar field: backslashes, semicolons, commas and line breaks escaped. */
export const icsText = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// The bytes a character takes in UTF-8
const byteLength = (ch: string) => {
  const c = ch.codePointAt(0)!;
  return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
};

/** A line folded at 75 bytes, as the format asks (continuation lines start with a space). */
export function foldLine(line: string): string {
  let out = "";
  let used = 0;
  for (const ch of line) {
    const size = byteLength(ch);
    if (used + size > 75) {
      out += "\r\n ";
      used = 1; // the leading space counts
    }
    out += ch;
    used += size;
  }
  return out;
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "store";

// A short fingerprint of a text (FNV-1a), the same every time
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/**
 * An id per store that no other store in the list has: its DS code, else its name. A fingerprint is added when that
 * isn't enough: other letters than Latin (which an id can't hold), or a code or name used by several stores.
 */
function storeIds(stores: Store[]): Map<Store, string> {
  const baseOf = (s: Store) => {
    const label = s.dsCode || s.name;
    return /[^\p{ASCII}]/u.test(label) ? `${slug(label)}-${fingerprint(label)}` : slug(label);
  };
  const uses = new Map<string, number>();
  for (const s of stores) uses.set(baseOf(s), (uses.get(baseOf(s)) ?? 0) + 1);
  const taken = new Map<string, number>();
  const ids = new Map<Store, string>();
  for (const s of stores) {
    const base = baseOf(s);
    const id = uses.get(base)! > 1 ? `${base}-${fingerprint(`${s.name}|${s.city}|${s.contractNo ?? ""}`)}` : base;
    // Alike in all of that: numbered
    const n = (taken.get(id) ?? 0) + 1;
    taken.set(id, n);
    ids.set(s, n > 1 ? `${id}-${n}` : id);
  }
  return ids;
}

interface CalendarEvent {
  uid: string;
  date: Date;
  summary: string;
  description: string;
  alarmsDaysBefore: number[]; // 0 = on the day
}

function storeDetails(s: Store, end: Date): string {
  return [
    `${s.name}${s.dsCode ? ` (${s.dsCode})` : ""} · ${s.city || "No city"}`,
    s.contractNo ? `Contract ${s.contractNo}` : "",
    `Contract ends ${formatDate(end)}`,
    s.contractDuration ? `Term: ${s.contractDuration}` : "",
    s.rentSARAnnual !== null ? `Annual rent: SAR ${fmtN(s.rentSARAnnual)} (without VAT)` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function renewalEvents(stores: Store[], days: RenewalDays, on: Date = today()): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const ids = storeIds(stores);
  for (const s of stores) {
    const r = storeRenewal(s, days);
    if (!r.endDate || !r.renewalStart) continue;
    const id = ids.get(s)!;
    const details = storeDetails(s, r.endDate);
    if (r.renewalStart >= on)
      events.push({
        uid: `${id}-renewal@ds-tracker`,
        date: r.renewalStart,
        summary: `Start renewal: ${s.name}${s.dsCode ? ` (${s.dsCode})` : ""}`,
        description: `${details}\nRenewal starts ${days.leadDays} days before the contract ends.`,
        alarmsDaysBefore: days.warningDays > 0 ? [days.warningDays, 0] : [0],
      });
    if (r.endDate >= on)
      events.push({
        uid: `${id}-end@ds-tracker`,
        date: r.endDate,
        summary: `Contract ends: ${s.name}${s.dsCode ? ` (${s.dsCode})` : ""}`,
        description: details,
        alarmsDaysBefore: [0],
      });
  }
  return events.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** The calendar file's text (CRLF line ends), and how many events it holds. */
export function renewalCalendar(
  stores: Store[],
  days: RenewalDays,
  on: Date = today(),
  stamp: Date = new Date(),
): { text: string; count: number } {
  const events = renewalEvents(stores, days, on);
  const dtstamp = stamp
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//DS Tracker//Renewals//EN", "CALSCALE:GREGORIAN"];
  lines.push("METHOD:PUBLISH", "X-WR-CALNAME:Store renewals");
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${icsDate(e.date)}`,
      `DTEND;VALUE=DATE:${icsDate(nextDay(e.date))}`,
      `SUMMARY:${icsText(e.summary)}`,
      `DESCRIPTION:${icsText(e.description)}`,
      "TRANSP:TRANSPARENT",
    );
    for (const d of e.alarmsDaysBefore)
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${icsText(e.summary)}`,
        // All-day events start at midnight: 9 in the morning on the day, or that many days before
        `TRIGGER:${d === 0 ? "PT9H" : `-P${d}D`}`,
        "END:VALARM",
      );
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return { text: lines.map(foldLine).join("\r\n") + "\r\n", count: events.length };
}
