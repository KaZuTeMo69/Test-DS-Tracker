import { useCallback, useState } from "react";
import { LatLng } from "../lib/coords";
import { copyText } from "../lib/clipboard";
import { download } from "../lib/download";
import {
  Potential,
  PotentialDraft,
  PotentialStatus,
  potentialsFileName,
  potentialsToCsv,
  potentialsToKml,
  withStatus,
} from "../lib/potentials";
import { nearestByAir } from "../lib/roads";
import { potentialSheetRows, potentialsTemplateCsv, TEMPLATE_FILE_NAME } from "../lib/sheetPotentials";
import { Store } from "../types";
import { usePotentials } from "./usePotentials";

interface PotentialActionsSetup {
  potentials: ReturnType<typeof usePotentials>;
  stores: Store[]; // for the city of a new one
  addedBy: string; // your name, from Settings
  showToast: (msg: string) => void;
  select: (id: string) => void;
  clearSelection: () => void;
  zoomToPoint: (point: LatLng) => void;
  onPlacing: () => void; // the map is about to be clicked: make room for it
  onAddedFromSearch: () => void;
}

/**
 * What can be done with the Potentials: adding one (placing it on the map, then its form), editing one in the form,
 * its status, deleting it, and the files and rows they're saved and copied as. Says what happened in a short message.
 */
export function usePotentialActions({
  potentials,
  stores,
  addedBy,
  showToast,
  select,
  clearSelection,
  zoomToPoint,
  onPlacing,
  onAddedFromSearch,
}: PotentialActionsSetup) {
  // Placing it (the next map click), then its form; or editing one in the form
  const [placing, setPlacing] = useState(false);
  // fromSearch: started from the searched point's popup, whose pin goes once the Potential is added
  const [potentialForm, setPotentialForm] = useState<{
    id: string | null;
    draft: PotentialDraft;
    fromSearch?: boolean;
  } | null>(null);

  // A new Potential's form, with the city of the nearest store and your name filled in
  const newDraft = (point: LatLng): PotentialDraft => ({
    name: "",
    city: nearestByAir(point, stores, 1)[0]?.store.city ?? "",
    district: "",
    lat: point.lat,
    lng: point.lng,
    status: "study",
    size: null,
    askingRentAnnual: null,
    expectedOpd: null,
    contact: "",
    notes: "",
    feasibilityLink: "",
    dropReason: "",
    addedBy,
  });
  const startPlacing = () => {
    clearSelection();
    setPlacing(true);
    onPlacing();
  };
  const cancelPlacing = useCallback(() => setPlacing(false), []);
  const openNewPotential = (point: LatLng, fromSearch = false) => {
    setPlacing(false);
    clearSelection();
    setPotentialForm({ id: null, draft: newDraft(point), fromSearch });
  };
  // A click on the map while placing opens the form there; with the form open, it moves the pin
  const formPoint = (lat: number, lng: number) => {
    if (potentialForm) changeForm({ lat, lng });
    else if (placing) openNewPotential({ lat, lng });
  };
  const editPotentialInForm = (p: Potential) => {
    const { id, createdAt: _c, updatedAt: _u, statusChangedAt: _s, ...draft } = p;
    setPotentialForm({ id, draft });
    zoomToPoint(p);
  };
  const changeForm = (patch: Partial<PotentialDraft>) =>
    setPotentialForm((form) => (form ? { ...form, draft: { ...form.draft, ...patch } } : form));
  const cancelForm = useCallback(() => setPotentialForm(null), []);
  const saveForm = () => {
    if (!potentialForm) return;
    if (potentialForm.id) {
      // A draft whose row reached the sheet while its form was open is edited in the sheet now
      if (potentials.update(potentialForm.id, potentialForm.draft)) showToast("Potential saved");
      else showToast("It's in the sheet now, so it's edited there. Nothing was changed");
      select(potentialForm.id);
    } else {
      const p = potentials.add(potentialForm.draft);
      select(p.id);
      if (potentialForm.fromSearch) onAddedFromSearch();
      showToast(`Added the potential "${p.name}"`);
    }
    setPotentialForm(null);
  };
  const setPotentialStatus = (p: Potential, status: PotentialStatus, dropReason = "") => {
    const next = withStatus(p, status, dropReason);
    if (!next) return;
    potentials.replace(next);
    showToast(`"${p.name}" is now ${status === "study" ? "under study" : status}`);
  };
  const deletePotential = (p: Potential) => {
    potentials.remove(p.id);
    clearSelection();
    showToast(`Deleted the potential "${p.name}"`);
  };
  const exportPotentials = (kind: "csv" | "kml") => {
    const name = potentialsFileName(kind);
    if (kind === "csv") download(name, potentialsToCsv(potentials.list, potentials.draftIds), "text/csv;charset=utf-8");
    else download(name, potentialsToKml(potentials.list, potentials.draftIds), "application/vnd.google-earth.kml+xml");
    showToast(`Saved ${name} with ${potentials.list.length} potentials`);
  };
  const importPotentials = async (file: File) => {
    try {
      const r = potentials.importFile(await file.text());
      const parts = [`${r.added} added`, `${r.updated} updated`];
      if (r.skipped) parts.push(`${r.skipped} skipped (no name or location)`);
      showToast(`Potentials from ${file.name}: ${parts.join(", ")}`);
    } catch (e) {
      showToast(`Couldn't read ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  // Drafts as rows for the Potentials tab, in its column order once it's been read
  const copyForSheet = async (list: Potential[]) => {
    const n = list.length;
    if (await copyText(potentialSheetRows(list, potentials.tabHeaders)))
      showToast(
        `Copied ${n === 1 ? "a row" : `${n} rows`} for the Potentials tab. Paste into the first empty row of the tab`,
      );
    else showToast("Couldn't copy. Your browser blocked the clipboard");
  };
  const downloadTemplate = () => {
    download(TEMPLATE_FILE_NAME, potentialsTemplateCsv(), "text/csv;charset=utf-8");
    showToast(`Saved ${TEMPLATE_FILE_NAME}. Import it into your spreadsheet as a new sheet`);
  };

  return {
    placing,
    startPlacing,
    cancelPlacing,
    potentialForm,
    openNewPotential,
    formPoint,
    changeForm,
    editPotentialInForm,
    saveForm,
    cancelForm,
    setPotentialStatus,
    deletePotential,
    exportPotentials,
    importPotentials,
    copyForSheet,
    downloadTemplate,
  };
}
