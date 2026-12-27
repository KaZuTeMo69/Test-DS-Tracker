import { useCallback, useMemo, useState } from "react";
import { ZoneRef } from "../components/map/ZoneLayers";

type Selection = { store: number } | { zone: ZoneRef } | { potential: string } | null;

/** What's selected on the map: one store, zone or Potential at a time, so only one card shows. */
export function useSelection() {
  const [selection, setSelection] = useState<Selection>(null);

  const selectStore = useCallback((id: number) => setSelection({ store: id }), []);
  const selectZone = useCallback((layerId: string, zoneId: string) => setSelection({ zone: { layerId, zoneId } }), []);
  const selectPotential = useCallback((id: string) => setSelection({ potential: id }), []);
  const clearSelection = useCallback(() => setSelection(null), []);
  /** Clears it only if it's a store: a zone or Potential just selected by the same click stays. */
  const clearStore = useCallback(() => setSelection((current) => (current && "store" in current ? null : current)), []);

  return useMemo(
    () => ({
      selectedId: selection && "store" in selection ? selection.store : null,
      selectedZone: selection && "zone" in selection ? selection.zone : null,
      selectedPotentialId: selection && "potential" in selection ? selection.potential : null,
      selectStore,
      selectZone,
      selectPotential,
      clearSelection,
      clearStore,
    }),
    [selection, selectStore, selectZone, selectPotential, clearSelection, clearStore],
  );
}
