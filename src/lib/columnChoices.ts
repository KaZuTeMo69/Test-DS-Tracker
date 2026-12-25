import { ColumnChoices, STORE_FIELDS, StoreField } from "./importer";
import { KeyValueStore } from "./potentialRepository";

/**
 * The columns chosen by hand, per Google Sheet (by its ID), kept in this browser: a sheet without any is read by
 * its header text as before. Part of a backup (backup.ts).
 */
export const COLUMN_CHOICES_KEY = "dst.columnMaps";

const FIELDS = new Set<string>(STORE_FIELDS.map((f) => f.field));

function browserStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Choices as saved, checked: known fields only, each a header's text or null. */
export function toColumnChoices(v: unknown): ColumnChoices {
  const out: ColumnChoices = {};
  if (!v || typeof v !== "object") return out;
  for (const [field, header] of Object.entries(v as Record<string, unknown>)) {
    if (!FIELDS.has(field)) continue;
    if (header === null) out[field as StoreField] = null;
    else if (typeof header === "string" && header.trim()) out[field as StoreField] = header;
  }
  return out;
}

function readAll(storage: KeyValueStore | null): Record<string, unknown> {
  try {
    const saved = JSON.parse(storage?.getItem(COLUMN_CHOICES_KEY) || "{}");
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  } catch {
    return {};
  }
}

export function loadColumnChoices(sheetId: string, storage = browserStorage()): ColumnChoices {
  return sheetId ? toColumnChoices(readAll(storage)[sheetId]) : {};
}

/** Saves a sheet's choices; none left forgets the sheet. */
export function saveColumnChoices(sheetId: string, choices: ColumnChoices, storage = browserStorage()) {
  if (!sheetId) return;
  const all = readAll(storage);
  const clean = toColumnChoices(choices);
  if (Object.keys(clean).length) all[sheetId] = clean;
  else delete all[sheetId];
  try {
    if (Object.keys(all).length) storage?.setItem(COLUMN_CHOICES_KEY, JSON.stringify(all));
    else storage?.removeItem(COLUMN_CHOICES_KEY);
  } catch {
    // Not saved; the choices still apply until the page is closed
  }
}
