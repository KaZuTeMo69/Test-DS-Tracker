import { createContext, useCallback, useContext, useState } from "react";
import { DEFAULT_SETTINGS, Settings } from "../lib/settings";
import { loadSettings, saveSettings } from "../lib/storage";

// The settings, for the parts of the page far below App (list rows, the store card, totals, charts)
export const SettingsContext = createContext<Settings>(DEFAULT_SETTINGS);

export const useSettings = () => useContext(SettingsContext);

/** The settings, loaded from this browser, and a way to change them; each change is saved at once. */
export function useSettingsState() {
  const [settings, setSettings] = useState(loadSettings);
  const updateSettings = useCallback(
    (patch: Partial<Settings>) =>
      // From the latest settings, so two changes made together are both kept
      setSettings((current) => {
        const next = { ...current, ...patch };
        saveSettings(next);
        return next;
      }),
    [],
  );
  return { settings, updateSettings };
}
