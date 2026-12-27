import { useCallback, useEffect, useRef, useState } from "react";
import { Store } from "../types";
import { SAMPLE_STORES } from "../data/sampleStores";
import { ColumnChoices, rowsToStores } from "../lib/importer";
import { loadColumnChoices, saveColumnChoices } from "../lib/columnChoices";
import { fetchSheetTable } from "../lib/sheets";
import { loadSheetId, saveSheetId } from "../lib/storage";

// The sheet tab that holds the store list
const SHEET_TAB = "All Countries";

// How a sheet load started: a link entered in the upload window, the sheet saved on an earlier visit,
// the Sync Sheet button, or the 5-minute auto-refresh
type SheetLoad = "import" | "restore" | "manual" | "auto";

interface SheetTable {
  id: string;
  headers: string[];
  rows: string[][];
}

const syncTime = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * Gives each store the same id on every load (keyed by DS code, else name + city), so a
 * sheet refresh doesn't make the open store or the map pins jump to a different store
 * when rows are inserted or removed in the sheet.
 */
function assignStableIds(list: Store[], idsByKey: Map<string, number>): Store[] {
  const seen = new Map<string, number>();
  return list.map((s) => {
    const base = s.dsCode.trim()
      ? `code:${s.dsCode.trim().toLowerCase()}`
      : `name:${s.name.trim().toLowerCase()}|${s.city.trim().toLowerCase()}`;
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    const key = `${base}#${n}`;
    let id = idsByKey.get(key);
    if (id === undefined) {
      id = idsByKey.size + 1;
      idsByKey.set(key, id);
    }
    return { ...s, id };
  });
}

/**
 * The store data and where it comes from: the sample stores, a Google Sheet (kept in sync every 5 minutes)
 * or an imported file. The sheet link is saved in this browser. `notify` shows a short message to the user.
 */
export function useStores(notify: (msg: string) => void) {
  // Data source: the sample stores, a Google Sheet (sheetId set) or an imported file (fileName set)
  const storeIdsRef = useRef(new Map<string, number>());
  // Bumped by every load or import; a sheet request that finishes after a newer one started is ignored
  const loadSeqRef = useRef(0);
  const [sheetId, setSheetId] = useState(loadSheetId);
  const [fileName, setFileName] = useState<string | null>(null);
  // Stores from the sample data, sheet or imported file. While a saved sheet is loading there are none,
  // so the sample stores never show as if they were yours
  const [baseStores, setBaseStores] = useState<Store[]>(() =>
    sheetId ? [] : assignStableIds(SAMPLE_STORES, storeIdsRef.current),
  );
  // The header row of the sheet or CSV file loaded, in its order (null for the sample data or JSON), so a row can
  // be copied in the same column order
  const [storeHeaders, setStoreHeaders] = useState<string[] | null>(null);

  // Loading and sync status
  const [isLoading, setIsLoading] = useState(false); // a sheet link from the upload window is loading
  const [loadingMsg, setLoadingMsg] = useState("");
  const [error, setError] = useState<string | null>(null); // shown in the upload window
  const [isSyncing, setIsSyncing] = useState(false); // any sheet request in flight
  const sheetBusyRef = useRef(false); // the same, for the auto-refresh timer
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<string>(""); // time of the last successful sheet load
  const syncFailedRef = useRef(false);
  // The sheet each successful load came from, and how many there have been: the Potentials tab is read after each
  const [sheetSync, setSheetSync] = useState<{ id: string; count: number }>({ id: "", count: 0 });
  // For the Columns menu: the linked sheet as last read, and a new sheet that isn't linked yet (its columns couldn't
  // be matched). They're kept apart, so a refresh of the linked one doesn't take the new one's place in the menu
  const [linkedTable, setLinkedTable] = useState<SheetTable | null>(null);
  const [newTable, setNewTable] = useState<SheetTable | null>(null);
  const sheetTable = newTable ?? linkedTable;
  // The linked sheet's chosen columns, for copying a row in its order
  const [columnChoices, setColumnChoices] = useState<ColumnChoices>(() => loadColumnChoices(sheetId));
  useEffect(() => setColumnChoices(loadColumnChoices(sheetId)), [sheetId]);

  const loadDataFromSheet = useCallback(
    async (id: string, mode: SheetLoad): Promise<boolean> => {
      // The auto-refresh waits for its next turn rather than cutting off a load in progress (such as a new sheet link)
      if (mode === "auto" && sheetBusyRef.current) return false;
      const seq = ++loadSeqRef.current;
      sheetBusyRef.current = true;
      setIsSyncing(true);
      if (mode === "import") {
        setIsLoading(true);
        setLoadingMsg("Connecting to Google Sheets...");
      }

      try {
        const table = await fetchSheetTable(id, SHEET_TAB);
        if (seq !== loadSeqRef.current) return false;
        // Before its columns are matched, so the menu has it when they can't be
        (mode === "import" ? setNewTable : setLinkedTable)({ id, ...table });
        const data = rowsToStores(table.headers, table.rows, loadColumnChoices(id));

        if (data.length === 0) {
          throw new Error("No store data found in this sheet. Please ensure it follows the required column schema.");
        }

        setBaseStores(assignStableIds(data, storeIdsRef.current));
        setStoreHeaders(table.headers);
        setLinkedTable({ id, ...table });
        if (mode === "import") setNewTable(null);
        setSheetSync((s) => ({ id, count: s.count + 1 }));
        setFileName(null);
        setLastSync(syncTime());
        setError(null);
        setSyncError(null);
        syncFailedRef.current = false;

        if (mode === "import" || mode === "restore") notify(`Loaded ${data.length} stores from Google Sheet`);
        if (mode === "manual") notify("Google Sheet synced");
        return true;
      } catch (err: unknown) {
        if (seq !== loadSeqRef.current) return false;
        const errMsg = err instanceof Error ? err.message : String(err);
        if (mode === "import") {
          setError(errMsg || "Failed to load data. Please check Sheet URL and permissions.");
        } else {
          // Keep showing the last good data (if any); the header badge says it's stale. The auto-refresh
          // only announces its first failure, not one every 5 minutes
          if (mode !== "auto" || !syncFailedRef.current) notify(`Sheet sync failed: ${errMsg}`);
          setSyncError(errMsg || "Sheet sync failed");
          syncFailedRef.current = true;
        }
        return false;
      } finally {
        if (seq === loadSeqRef.current) {
          sheetBusyRef.current = false;
          setIsSyncing(false);
          setIsLoading(false);
        }
      }
    },
    [notify],
  );

  // Load the sheet saved on an earlier visit, once at start (a sheet linked later is loaded by its import)
  const savedSheetIdRef = useRef(sheetId);
  useEffect(() => {
    if (savedSheetIdRef.current) loadDataFromSheet(savedSheetIdRef.current, "restore");
  }, [loadDataFromSheet]);

  // Auto-refresh every 5 minutes while a sheet is linked
  useEffect(() => {
    if (!sheetId) return;
    const timer = setInterval(() => loadDataFromSheet(sheetId, "auto"), 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [sheetId, loadDataFromSheet]);

  // Stops any sheet request in progress and forgets the sheet
  const stopSheet = () => {
    loadSeqRef.current++;
    sheetBusyRef.current = false;
    setIsLoading(false);
    setIsSyncing(false);
    setSheetId("");
    saveSheetId("");
    setSyncError(null);
    syncFailedRef.current = false;
    setLastSync("");
    setSheetSync((s) => ({ id: "", count: s.count }));
    setLinkedTable(null);
    setNewTable(null);
  };

  // Loads a sheet from the Import window. Only remembered (and auto-refreshed) once it has loaded successfully
  const linkSheet = async (id: string): Promise<boolean> => {
    setError(null);
    if (!(await loadDataFromSheet(id, "import"))) return false;
    setSheetId(id);
    saveSheetId(id);
    return true;
  };

  /** Loads a Google Sheet from its link; true once it has loaded (and is then remembered and kept in sync). */
  const importSheet = async (url: string): Promise<boolean> => {
    const m = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9\-_]+)/);
    if (!m) {
      setError("Invalid Google Sheets URL. Please copy the full URL from your browser address bar.");
      return false;
    }
    setNewTable(null);
    return linkSheet(m[1]);
  };

  const syncSheet = () => {
    if (sheetId) loadDataFromSheet(sheetId, "manual");
  };

  /**
   * Saves the columns chosen for the sheet in the menu and reads it again with them; a new sheet whose columns
   * weren't found is linked once it loads. True once it has loaded.
   */
  const applyColumnChoices = async (choices: ColumnChoices): Promise<boolean> => {
    if (!sheetTable) return false;
    const id = sheetTable.id;
    saveColumnChoices(id, choices);
    if (id === sheetId) setColumnChoices(loadColumnChoices(id));
    return linkSheet(id);
  };

  const importStores = (importedStores: Store[], sourceName: string, headers: string[] | null = null) => {
    // The file replaces the sheet as the data source, so stop syncing the sheet;
    // otherwise the next auto-refresh would overwrite the imported stores
    const wasSyncing = !!sheetId;
    stopSheet();
    setFileName(sourceName);
    setStoreHeaders(headers);
    setBaseStores(assignStableIds(importedStores, storeIdsRef.current));
    notify(
      `Successfully imported ${importedStores.length} stores from ${sourceName}${wasSyncing ? ". Google Sheet sync is off" : ""}`,
    );
  };

  const resetSample = () => {
    stopSheet();
    setBaseStores(assignStableIds(SAMPLE_STORES, storeIdsRef.current));
    setStoreHeaders(null);
    setFileName(null);
    notify("Reset to sample data. The saved sheet link is cleared");
  };

  // The Import window opening: nothing left over from the last time
  const startImport = useCallback(() => {
    setError(null);
    setNewTable(null);
  }, []);

  return {
    stores: baseStores,
    // Where the data comes from and whether it's current
    sheetId,
    fileName,
    lastSync,
    syncError,
    isSyncing,
    // A saved sheet that hasn't loaded yet (still connecting, or failed)
    awaitingSheet: !!sheetId && !lastSync,
    // Upload window state for a sheet link
    isLoading,
    loadingMsg,
    error,
    startImport,
    // Actions
    importSheet,
    syncSheet,
    importStores,
    resetSample,
    // The loaded sheet's (or CSV file's) header row, for copying a row in its column order
    storeHeaders,
    // The sheet of the last successful load ("" once none is linked) and a count of loads, for the Potentials tab
    sheetSync,
    // The Columns menu: the sheet shown in it (headers and rows), its saved choices, and choosing them
    sheetTable,
    sheetTableChoices: sheetTable ? loadColumnChoices(sheetTable.id) : {},
    applyColumnChoices,
    columnChoices,
  };
}
