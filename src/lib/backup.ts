import { ZoneLayer } from "../types";
import { loadLayers, replaceLayers } from "./layerStore";
import { toLayer } from "./layers";
import { KeyValueStore, POTENTIALS_KEY } from "./potentialRepository";
import { toPotential } from "./potentials";
import { toSettings } from "./settings";
import { APP_VERSION } from "./version";

/**
 * Everything the app keeps in this browser, in one file: settings, the base map, Potential drafts, map layers and
 * zones, and (when chosen) the linked sheet and the OpenRouteService key. Restoring it replaces what this browser
 * has, so the app can move to another device or come back after the browser's data is cleared.
 */

export const BACKUP_KIND = "ds-tracker-backup";
const FORMAT = 1;

// The localStorage entries a backup carries, by their name in the file. The sheet and the key are kept only when
// chosen; the others always
const ENTRIES = {
  settings: "dst.settings",
  baseMap: "dst.baseMap",
  potentials: POTENTIALS_KEY,
  columnMaps: "dst.columnMaps",
  sheetId: "dst.sheetId",
  orsKey: "dst.orsKey",
} as const;
type Entry = keyof typeof ENTRIES;
const OPTIONAL: Entry[] = ["sheetId", "orsKey"];

export interface Backup {
  kind: typeof BACKUP_KIND;
  format: number;
  appVersion: string;
  savedAt: string;
  // The entries as saved in the browser (text), and the layers as objects
  entries: Partial<Record<Entry, string>>;
  layers: ZoneLayer[] | null; // null when they couldn't be read: restoring then keeps the browser's own
}

export interface BackupSummary {
  potentials: number;
  layers: number | null;
  zones: number;
  settings: boolean;
  sheet: boolean;
  orsKey: boolean;
  savedAt: string;
  appVersion: string;
}

interface LayerStore {
  load(): Promise<{ layers: ZoneLayer[] }>;
  replace(layers: ZoneLayer[]): Promise<void>;
}

const browserLayers: LayerStore = { load: loadLayers, replace: replaceLayers };

function browserStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** The backup of this browser. Layers that can't be read (the browser's database blocked) are left out as null. */
export async function collectBackup(
  include: { sheet: boolean; orsKey: boolean },
  storage: KeyValueStore | null = browserStorage(),
  layerStore: LayerStore = browserLayers,
  now = new Date(),
): Promise<Backup> {
  const entries: Backup["entries"] = {};
  for (const [name, key] of Object.entries(ENTRIES) as [Entry, string][]) {
    if (name === "sheetId" && !include.sheet) continue;
    if (name === "orsKey" && !include.orsKey) continue;
    const value = storage?.getItem(key);
    if (value) entries[name] = value;
  }
  const layers = await layerStore.load().then(
    (r) => r.layers,
    () => null,
  );
  return { kind: BACKUP_KIND, format: FORMAT, appVersion: APP_VERSION, savedAt: now.toISOString(), entries, layers };
}

export const backupFileName = (now = new Date()) => `ds-tracker-backup-${now.toISOString().slice(0, 10)}.json`;

const parseJson = (text: string | undefined): unknown => {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
};

/** A backup file read back and checked, with what it holds; throws with a plain reason when it isn't one. */
export function readBackup(text: string): { backup: Backup; summary: BackupSummary } {
  const raw = parseJson(text) as Partial<Backup> | null;
  if (!raw || typeof raw !== "object" || raw.kind !== BACKUP_KIND)
    throw new Error("This isn't a DS Tracker backup file.");
  if (typeof raw.format !== "number" || raw.format > FORMAT)
    throw new Error("This backup was made by a newer version of the app. Reload the app and try again.");
  const entries: Backup["entries"] = {};
  const given = raw.entries && typeof raw.entries === "object" ? (raw.entries as Record<string, unknown>) : {};
  for (const name of Object.keys(ENTRIES) as Entry[]) {
    const value = given[name];
    if (typeof value === "string" && value) entries[name] = value;
  }
  // Only what the app can read is restored: settings are cleaned, broken Potentials and layers left out
  if (entries.settings) entries.settings = JSON.stringify(toSettings(parseJson(entries.settings)));
  if (entries.sheetId && !/^[a-zA-Z0-9\-_]+$/.test(entries.sheetId)) delete entries.sheetId;
  const taken = new Set<string>();
  const potentials = parseJson(entries.potentials);
  const kept = [];
  for (const item of Array.isArray(potentials) ? potentials : []) {
    const p = toPotential(item, taken);
    if (!p || taken.has(p.id)) continue;
    taken.add(p.id);
    kept.push(p);
  }
  if (kept.length) entries.potentials = JSON.stringify(kept);
  else delete entries.potentials;
  const layers = Array.isArray(raw.layers) ? raw.layers.map(toLayer).filter((l): l is ZoneLayer => !!l) : null;

  const backup: Backup = {
    kind: BACKUP_KIND,
    format: raw.format,
    appVersion: typeof raw.appVersion === "string" ? raw.appVersion : "",
    savedAt: typeof raw.savedAt === "string" ? raw.savedAt : "",
    entries,
    layers,
  };
  return {
    backup,
    summary: {
      potentials: kept.length,
      layers: layers && layers.length,
      zones: (layers ?? []).reduce((n, l) => n + l.zones.length, 0),
      settings: !!entries.settings,
      sheet: !!entries.sheetId,
      orsKey: !!entries.orsKey,
      savedAt: backup.savedAt,
      appVersion: backup.appVersion,
    },
  };
}

/**
 * Puts a backup in place of this browser's data: settings, base map, Potentials and layers are replaced (removed
 * if the backup has none). The linked sheet and the key are replaced only when the backup has them, so a backup
 * made without them keeps this browser's; so do layers the backup couldn't read. If anything fails, everything is
 * left as it was. The page should be reloaded afterwards to read it all again.
 */
export async function restoreBackup(
  backup: Backup,
  storage: KeyValueStore | null = browserStorage(),
  layerStore: LayerStore = browserLayers,
): Promise<void> {
  if (!storage) throw new Error("This browser doesn't let the app save anything (private browsing?).");
  const put = (key: string, value: string | null) =>
    value === null ? storage.removeItem(key) : storage.setItem(key, value);
  const before = Object.values(ENTRIES).map((key) => [key, storage.getItem(key)] as const);
  try {
    for (const [name, key] of Object.entries(ENTRIES) as [Entry, string][]) {
      const value = backup.entries[name];
      if (value || !OPTIONAL.includes(name)) put(key, value ?? null);
    }
    if (backup.layers) await layerStore.replace(backup.layers);
  } catch (err) {
    // Emptied first, so there's room to put the old values back if the storage was full
    for (const [key] of before) storage.removeItem(key);
    for (const [key, value] of before) put(key, value);
    throw err;
  }
}
