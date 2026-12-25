import { useMemo, useState } from "react";
import { ChevronDown, Columns3, Loader2, RefreshCw } from "lucide-react";
import { ColumnChoices, mapColumns, missingChoices, STORE_FIELDS, StoreField } from "../lib/importer";

interface ColumnsEditorProps {
  headers: string[];
  rows: string[][];
  saved: ColumnChoices; // the choices saved for this sheet
  busy: boolean;
  onApply: (choices: ColumnChoices) => void;
}

// A column's letter as the spreadsheet shows it: A…Z, AA…
export function columnLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

const sameHeader = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The first filled cell of a column, to check the right one is chosen
function sample(rows: string[][], i: number): string {
  if (i < 0) return "";
  const v = rows.map((r) => (r[i] ?? "").trim()).find(Boolean) ?? "";
  return v.length > 28 ? `${v.slice(0, 27)}…` : v;
}

/**
 * Import → Google Sheet → Columns: which column each field is read from. Each starts on the one found by its
 * header text ("Automatic"); a header the app doesn't recognise (another wording, another language) can be chosen
 * instead, or a field marked as not in this sheet. Saved for this sheet only.
 */
export default function ColumnsEditor({ headers, rows, saved, busy, onApply }: ColumnsEditorProps) {
  const [draft, setDraft] = useState<ColumnChoices>(saved);
  const resolved = useMemo(() => mapColumns(headers, rows, draft), [headers, rows, draft]);
  const missing = useMemo(() => missingChoices(headers, saved), [headers, saved]);
  const found = STORE_FIELDS.filter(({ field }) => resolved[field] !== -1).length;
  const noName = resolved.name === -1;
  const [open, setOpen] = useState(noName || missing.length > 0);

  const valueOf = (field: StoreField): string => {
    if (!(field in draft)) return "auto";
    const header = draft[field];
    if (header === null || header === undefined) return "none";
    const i = headers.findIndex((h) => sameHeader(h, header));
    return i === -1 ? "auto" : `col:${i}`;
  };
  const choose = (field: StoreField, value: string) => {
    const next = { ...draft };
    if (value === "auto") delete next[field];
    else if (value === "none") next[field] = null;
    else next[field] = headers[Number(value.slice(4))];
    setDraft(next);
  };
  const labelOf = (field: StoreField) => STORE_FIELDS.find((f) => f.field === field)?.label ?? field;

  return (
    <div className={`columns-editor ${open ? "open" : ""}`} data-columns>
      <button className="columns-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Columns3 size={15} />
        <span className="flex-1 text-left">
          Columns · {found} of {STORE_FIELDS.length} found{noName ? " · Store Name missing" : ""}
        </span>
        <ChevronDown size={15} className="columns-chevron" />
      </button>
      {open && (
        <div className="columns-body">
          <p className="settings-note">
            Each field is found by its header. If your sheet names a column differently (or in another language), choose
            it here; it's kept for this sheet only, and the column can move without choosing it again.
          </p>
          {missing.length > 0 && (
            <p className="columns-warning" role="alert">
              {missing.map(labelOf).join(", ")}: the column chosen before isn't in the sheet any more (renamed or
              deleted), so {missing.length === 1 ? "it's" : "they're"} found automatically. Choose again if needed.
            </p>
          )}
          <div className="columns-list">
            {STORE_FIELDS.map(({ field, label }) => {
              const i = resolved[field];
              const auto = !(field in draft);
              const autoIndex = auto ? i : -1;
              return (
                <div key={field} className={`columns-row ${i === -1 ? "not-found" : ""}`} data-field={field}>
                  <label className="columns-label" htmlFor={`col-${field}`}>
                    {label}
                    {field === "name" ? " *" : ""}
                  </label>
                  <select
                    id={`col-${field}`}
                    className="columns-select"
                    value={valueOf(field)}
                    onChange={(e) => choose(field, e.target.value)}
                  >
                    <option value="auto">
                      {auto && autoIndex !== -1
                        ? `Automatic: ${headers[autoIndex] || "(no header)"} · ${columnLetter(autoIndex)}`
                        : "Automatic: not found"}
                    </option>
                    {headers.map((h, k) => (
                      <option key={k} value={`col:${k}`}>
                        {h.trim() || "(no header)"} · {columnLetter(k)}
                      </option>
                    ))}
                    <option value="none">Not in this sheet</option>
                  </select>
                  <span className="columns-sample" title="The first value in this column">
                    {i === -1 ? (field === "name" ? "Needed" : "—") : sample(rows, i) || "(empty)"}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="backup-actions">
            <button className="btn-primary columns-apply" disabled={busy || noName} onClick={() => onApply(draft)}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              <span>Use these columns</span>
            </button>
            <button className="layer-action" disabled={!Object.keys(draft).length} onClick={() => setDraft({})}>
              All automatic
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
