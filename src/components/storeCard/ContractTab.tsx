import { Store } from "../../types";
import { PaymentInfo, paymentInfo } from "../../lib/payments";
import { contractTermValue } from "../../lib/rent";
import { contractDateIssues } from "../../lib/checks";
import {
  daysBetween,
  durationOptionMonths,
  formatDate,
  formatDuration,
  parseDate,
  pluralDays,
  RenewalInfo,
  today,
} from "../../lib/contract";
import { useSettings } from "../../hooks/useSettings";
import { RENEWAL_STATUS_LABEL } from "../../lib/renewal";
import { VAT_RATE } from "../../lib/settings";
import { TONE, renewalTone, sar, endsIn, termPhrase, Tile, Row, SectionLabel, DaysLeftTile } from "./parts";

function Timeline({ start, renewal }: { start: Date; renewal: RenewalInfo }) {
  const { leadDays } = useSettings();
  const end = renewal.endDate!;
  const termDays = daysBetween(start, end) + 1;
  const at = (d: Date) => Math.min(100, Math.max(0, (daysBetween(start, d) / termDays) * 100));
  const now = today();
  const todayPct = at(now);
  const windowPct = at(renewal.renewalStart!);
  const label =
    daysBetween(start, now) < 0
      ? "TODAY · not started"
      : todayPct >= 100
        ? "TODAY · ended"
        : `TODAY · ${Math.round(todayPct)}% through`;
  const labelOnLeft = todayPct > 55;

  return (
    <div>
      <div className="relative store-card-timeline">
        <div
          className={`absolute -top-6 text-[11px] font-extrabold text-[#38BDF8] whitespace-nowrap ${labelOnLeft ? "-translate-x-full store-card-label-left" : "store-card-label-right"}`}
          style={{ left: `${todayPct}%` }}
        >
          {label}
        </div>
        <div
          className="absolute -top-2 w-0.5 h-[26px] bg-[#38BDF8] -translate-x-1/2 z-10"
          style={{ left: `${todayPct}%` }}
        />
        <div className="relative h-2.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#3a3a3a] to-[#6b6b6b]"
            style={{ width: `${todayPct}%` }}
          />
          <div className="absolute inset-y-0 right-0 bg-[#fbbf24]/60" style={{ left: `${windowPct}%` }} />
        </div>
        <div className="flex justify-between text-[11px] text-gray-400 store-card-gap-top">
          <span>{formatDate(start)}</span>
          <span>{formatDate(end)}</span>
        </div>
      </div>
      <div className="flex gap-3 text-[11px] text-gray-400 store-card-legend">
        <span className="flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-sm bg-[#6b6b6b]" /> Time passed
        </span>
        <span className="flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-sm bg-[#fbbf24]/70" /> Renewal window (last {pluralDays(leadDays)})
        </span>
      </div>
    </div>
  );
}

/** The term and where it stands, the renewal, and the contract register's fields. */
export default function ContractTab({ store, renewal }: { store: Store; renewal: RenewalInfo }) {
  const start = parseDate(store.startDate);
  const { status, renewalStart, daysToRenewal } = renewal;
  const toneRow = TONE[renewalTone(renewal)].row;
  const renewalValue =
    renewalStart && daysToRenewal !== null
      ? `${formatDate(renewalStart)} · ${daysToRenewal < 0 ? `${pluralDays(-daysToRenewal)} ago` : endsIn(daysToRenewal)}`
      : "—";

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Tile
          label="Term"
          value={formatDuration(store.contractDuration) || "—"}
          note={
            durationOptionMonths(store.contractDuration).length
              ? `Renewal is due at the end of the ${termPhrase(store.contractDuration)} term, unless the option is taken`
              : undefined
          }
        />
        <DaysLeftTile renewal={renewal} term="" />
      </div>

      {start && renewal.endDate && renewal.endDate > start ? (
        <Timeline start={start} renewal={renewal} />
      ) : (
        <div
          className={`rounded-lg border store-card-box text-[11.5px] leading-relaxed ${TONE.warn.box} ${TONE.warn.text}`}
        >
          {(contractDateIssues(store).length ? contractDateIssues(store) : ["No contract end date."]).map((line, i) => (
            <div key={i}>{line}</div>
          ))}
        </div>
      )}

      <div>
        <Row label="Start" value={store.startDate || "—"} />
        <Row label="End" value={store.endDate || "—"} />
        <Row label="Renewal starts" value={renewalValue} valueClass={status === "ok" ? "" : toneRow} />
        <Row label="Status" value={RENEWAL_STATUS_LABEL[status]} valueClass={toneRow} />
      </div>

      <RegisterRows store={store} />
    </>
  );
}

// The contract register's fields (lookup formulas in the store sheet), when the sheet has them
function RegisterRows({ store }: { store: Store }) {
  const settings = useSettings();
  const payment = paymentInfo(store);
  const has = store.contractNo || store.contractStatus || store.nextPayment || store.contractTotal || store.region;
  // The total the rent and service fees come to over the term, to set beside the register's
  const worked = contractTermValue(store);
  if (!has) return null;
  return (
    <>
      <SectionLabel>Contract register</SectionLabel>
      <div data-register>
        <Row label="Contract No" value={store.contractNo || "—"} />
        <Row label="Contract status" value={store.contractStatus || "—"} />
        <Row
          label="Next payment"
          value={paymentText(store.nextPayment ?? "", payment)}
          valueClass={payment.status === "overdue" ? TONE.bad.row : payment.status === "due" ? TONE.warn.row : ""}
        />
        <Row label="Contract total (incl. VAT)" value={store.contractTotal ? sar(store.contractTotal) : "—"} />
        {store.contractTotal && worked !== null ? (
          <Row label="Worked out (incl. VAT)" value={sar(worked * (1 + VAT_RATE))} />
        ) : null}
        {settings.includeVat ? null : (
          <p className="text-[11px] text-gray-400 store-card-gap-top">
            The register&apos;s total includes 15% VAT; the rent figures here don&apos;t.
          </p>
        )}
        <Row label="Region" value={store.region || "—"} />
      </div>
    </>
  );
}

function paymentText(date: string, p: PaymentInfo): string {
  if (!date) return "—";
  if (p.days === null) return date;
  if (p.days < 0) return `${date} · ${pluralDays(-p.days)} overdue`;
  return `${date} · ${endsIn(p.days)}`;
}
