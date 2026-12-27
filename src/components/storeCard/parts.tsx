import { ReactNode } from "react";
import { CURRENCY } from "../../constants";
import { parseDurationMonths, pluralDays, RenewalInfo, termAdjective } from "../../lib/contract";

// What the store card's tabs share: the good / warning / bad colours, wording, and small building blocks

export type Tone = "good" | "warn" | "bad";

// Class names are written out in full so Tailwind generates them
export const TONE: Record<Tone, { box: string; text: string; bold: string; row: string; dot: string; mark: string }> = {
  good: {
    box: "border-green-500/30 bg-green-500/10",
    text: "text-green-400",
    bold: "[&_b]:text-green-400",
    row: "!text-green-400",
    dot: "bg-green-500/15 text-green-400",
    mark: "✓",
  },
  warn: {
    box: "border-[#fbbf24]/35 bg-[#fbbf24]/10",
    text: "text-[#fbbf24]",
    bold: "[&_b]:text-[#fbbf24]",
    row: "!text-[#fbbf24]",
    dot: "bg-[#fbbf24]/15 text-[#fbbf24]",
    mark: "!",
  },
  bad: {
    box: "border-red-500/40 bg-red-500/10",
    text: "text-red-400",
    bold: "[&_b]:text-red-400",
    row: "!text-red-400",
    dot: "bg-red-500/15 text-red-400",
    mark: "!",
  },
};

export const worst = (...tones: Tone[]): Tone =>
  tones.includes("bad") ? "bad" : tones.includes("warn") ? "warn" : "good";

export const renewalTone = ({ status }: RenewalInfo): Tone =>
  status === "expired" || status === "now" ? "bad" : status === "ok" ? "good" : "warn";

// Exact figures in the card; the rounded 274K style is for the tiles and totals
export const sar = (n: number | null) =>
  n === null ? "—" : `${CURRENCY} ${n.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export const endsIn = (days: number) => (days === 0 ? "today" : `in ${pluralDays(days)}`);

// "3" or "3 Years" → "3-year", "0.6" or "6 Months" → "6-month", "1.6" → "18-month", "2+1 years" → "2-year" (the
// term, not its option); anything unreadable as written
export function termPhrase(term: string): string {
  const months = parseDurationMonths(term);
  return months ? termAdjective(months) : term.trim().toLowerCase();
}

export function Tile({
  label,
  value,
  unit,
  note,
  noteClass = "text-gray-400",
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  note?: string;
  noteClass?: string;
}) {
  return (
    <div className="bg-white/[0.03] border border-white/10 rounded-lg store-card-box min-w-0">
      <div className="detail-panel-row-label text-[11px]">{label}</div>
      <div className="detail-panel-figure text-[20px] leading-tight store-card-gap-top">
        {value}
        {unit && <span className="text-[11px] text-gray-400 font-semibold store-card-unit">{unit}</span>}
      </div>
      {note && <div className={`text-[11px] store-card-gap-top ${noteClass}`}>{note}</div>}
    </div>
  );
}

export function Row({ label, value, valueClass = "" }: { label: string; value: ReactNode; valueClass?: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-white/5 store-card-row items-baseline">
      <span className="detail-panel-row-label text-[11px] shrink-0">{label}</span>
      <span className={`detail-panel-row-value text-[12.5px] text-right ${valueClass}`}>{value}</span>
    </div>
  );
}

export const SectionLabel = ({ children }: { children: ReactNode }) => (
  <div className="detail-panel-row-label text-[11px] text-gray-400 store-card-section">{children}</div>
);

// A check that didn't pass: a coloured mark and a line of text
export function Problem({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div className="flex gap-2 items-start text-[11.5px] text-gray-200 leading-snug">
      <span
        className={`w-4 h-4 shrink-0 rounded-full grid place-items-center text-[11px] font-black ${TONE[tone].dot}`}
      >
        {TONE[tone].mark}
      </span>
      <span className="min-w-0">{children}</span>
    </div>
  );
}

export function DaysLeftTile({ renewal, term }: { renewal: RenewalInfo; term: string }) {
  const { daysToEnd } = renewal;
  if (daysToEnd === null) return <Tile label="Days left" value="—" note="No contract end date" />;
  if (daysToEnd < 0)
    return <Tile label="Days left" value="Ended" note={`${pluralDays(-daysToEnd)} ago`} noteClass="text-red-400" />;
  return <Tile label="Days left" value={daysToEnd} note={term.trim() ? `of a ${termPhrase(term)} term` : undefined} />;
}
