import { ChangeEvent, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Backup, BackupSummary, backupFileName, collectBackup, readBackup, restoreBackup } from "../lib/backup";
import { formatDate } from "../lib/contract";
import { plural } from "../lib/format";
import { download } from "../lib/download";
import { loadSheetId } from "../lib/storage";
import ConfirmButton from "./ConfirmButton";

function describe(s: BackupSummary): string {
  const parts = [
    s.settings ? "settings" : "",
    plural(s.potentials, "Potential"),
    s.layers === null ? "" : `${plural(s.layers, "map layer")} (${plural(s.zones, "zone")})`,
    s.sheet ? "the linked sheet" : "",
    s.orsKey ? "the OpenRouteService key" : "",
  ].filter(Boolean);
  const when = s.savedAt && !Number.isNaN(Date.parse(s.savedAt)) ? ` from ${formatDate(new Date(s.savedAt))}` : "";
  const left = s.layers === null ? " It has no map layers: this browser's are kept." : "";
  return `Backup${when}: ${parts.join(", ")}.${left}`;
}

/**
 * Settings → Backup: everything the app keeps in this browser in one file, and that file put back (on another
 * device, or after the browser's data was cleared). Restoring replaces this browser's data and reloads the page.
 */
export default function BackupSection() {
  const [withSheet, setWithSheet] = useState(true);
  const [withKey, setWithKey] = useState(false);
  const [pending, setPending] = useState<{ backup: Backup; summary: BackupSummary } | null>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // A backup from someone else could quietly point the app at another sheet
  const newSheet = pending?.backup.entries.sheetId;
  const linked = loadSheetId();
  const otherSheet = newSheet && linked && newSheet !== linked;

  const save = async () => {
    const backup = await collectBackup({ sheet: withSheet, orsKey: withKey });
    download(backupFileName(), JSON.stringify(backup, null, 2), "application/json");
    if (backup.layers) setMessage({ text: `Saved ${backupFileName()}.`, error: false });
    else
      setMessage({
        text: `Saved ${backupFileName()} without the map layers: this browser couldn't read them. Export each layer as KML to keep it.`,
        error: true,
      });
  };

  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setPending(readBackup(await file.text()));
      setMessage(null);
    } catch (err) {
      setPending(null);
      setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
    }
  };

  const restore = async () => {
    if (!pending) return;
    try {
      await restoreBackup(pending.backup);
      window.location.reload();
    } catch (err) {
      setMessage({ text: `Couldn't restore: ${err instanceof Error ? err.message : String(err)}`, error: true });
    }
  };

  return (
    <section className="settings-section" data-backup>
      <h3 className="detail-panel-row-label text-[11px]">Backup</h3>
      <p className="settings-note">
        Your settings, Potential drafts and map layers are kept in this browser only. Save them to a file to move them
        to another device, or to bring them back if the browser's data is cleared.
      </p>
      <label className="settings-row settings-toggle-row">
        <input type="checkbox" checked={withSheet} onChange={(e) => setWithSheet(e.target.checked)} />
        <span>Include the linked Google Sheet</span>
      </label>
      <label className="settings-row settings-toggle-row">
        <input type="checkbox" checked={withKey} onChange={(e) => setWithKey(e.target.checked)} />
        <span>Include the OpenRouteService key</span>
      </label>
      <p className="settings-note">The file holds these as plain text: keep it private.</p>
      <div className="backup-actions">
        <button className="layer-action" onClick={save}>
          <Download size={13} />
          Download backup
        </button>
        <button className="layer-action" onClick={() => fileRef.current?.click()}>
          <Upload size={13} />
          Restore from a backup…
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Backup file to restore"
          onChange={pick}
        />
      </div>
      {pending && (
        <div className="backup-pending">
          <p className="settings-note">
            {describe(pending.summary)} Restoring replaces the settings, Potentials
            {pending.summary.layers === null ? "" : ", map layers"} and chosen columns in this browser
            {pending.summary.sheet || pending.summary.orsKey ? ", and the linked sheet or key it holds" : ""}, then
            reloads the page.
          </p>
          {otherSheet && (
            <p className="settings-note backup-warning" role="alert">
              <b>This switches the app to a different Google Sheet</b> (its ID ends in {newSheet.slice(-6)}; the one
              linked now ends in {linked.slice(-6)}). Only continue if you know where this file came from.
            </p>
          )}
          <div className="backup-actions">
            <ConfirmButton
              className="layer-action"
              label="Replace this browser's data"
              confirmLabel="Click again to replace"
              onConfirm={restore}
            />
            <button className="layer-action" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {message && (
        <p className={`settings-note ${message.error ? "backup-error" : ""}`} role={message.error ? "alert" : "status"}>
          {message.text}
        </p>
      )}
    </section>
  );
}
