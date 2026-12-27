import { ReactNode } from "react";
import { Store } from "../../types";
import { CURRENCY } from "../../constants";
import { paymentInfo } from "../../lib/payments";
import { storeCpo } from "../../lib/cpo";
import { dataIssues, hasCoords } from "../../lib/checks";
import { Coverage, coverageFlags, ZoneHit } from "../../lib/coverage";
import { formatDate, pluralDays, RenewalInfo, termAdjective } from "../../lib/contract";
import { useSettings } from "../../hooks/useSettings";
import { fmtN } from "../../lib/format";
import { shownRent, vatLabel } from "../../lib/settings";
import { RentBenchmark, RentComparison } from "../../lib/rentStats";
import { isLive, isPaid, liveStatus, paidStatus } from "../../lib/status";
import { Tone, TONE, worst, renewalTone, endsIn, Tile, SectionLabel, Problem, DaysLeftTile } from "./parts";

function situation(store: Store, r: RenewalInfo): { tone: Tone; text: ReactNode } {
  const live = isLive(store);
  const paid = isPaid(store);
  const trading =
    live && paid
      ? "Live and paid."
      : live
        ? "Live, but the rent is unpaid."
        : paid
          ? "Not live, rent paid."
          : "Not live and unpaid.";
  const end = r.endDate ? formatDate(r.endDate) : "";
  const start = r.renewalStart ? formatDate(r.renewalStart) : "";

  let contract: ReactNode = "The contract end date is unknown.";
  if (r.status === "expired") {
    contract = (
      <>
        The contract <b>ended on {end}</b>, {pluralDays(-r.daysToEnd!)} ago.
      </>
    );
  } else if (r.status === "now") {
    contract = (
      <>
        The contract ends <b>{endsIn(r.daysToEnd!)}</b> ({end}).{" "}
        {r.daysToRenewal === 0 ? (
          <b>Renewal starts today.</b>
        ) : (
          <>
            <b>Renewal is {pluralDays(-r.daysToRenewal!)} overdue</b> (it should have started on {start}).
          </>
        )}
      </>
    );
  } else if (r.status === "soon") {
    contract = (
      <>
        The contract ends <b>{endsIn(r.daysToEnd!)}</b> ({end}). <b>Start renewal by {start}</b>,{" "}
        {endsIn(r.daysToRenewal!)}.
      </>
    );
  } else if (r.status === "ok") {
    contract = `The contract ends on ${end}, ${endsIn(r.daysToEnd!)}. Renewal starts on ${start}.`;
  }
  return {
    tone: worst(renewalTone(r), live && paid ? "good" : "warn"),
    text: (
      <>
        {trading} {contract}
      </>
    ),
  };
}

// One checklist line for the Live or Paid status, including why a blank or unknown value counts as "no"
function statusCheck(value: boolean | null, raw: string | undefined, yes: string, no: string, what: string) {
  const text = raw?.trim();
  if (value) return { tone: "good" as Tone, text: yes };
  if (value === false) return { tone: "warn" as Tone, text: `${no} (status: ${text})` };
  return {
    tone: "warn" as Tone,
    text: text ? `${no}: ${what} "${text}" isn't recognised` : `${no}: the ${what} is blank`,
  };
}

/** The store at a glance: its situation in words, the main figures, what needs attention, and its coverage zones. */
export default function SummaryTab({
  store,
  renewal,
  rent,
  benchmark,
  cpoBenchmark,
  coverage,
  onSelectZone,
}: {
  store: Store;
  renewal: RenewalInfo;
  rent: RentComparison;
  benchmark: RentBenchmark | null;
  cpoBenchmark: RentBenchmark | null;
  coverage: Coverage;
  onSelectZone: (layerId: string, zoneId: string) => void;
}) {
  const settings = useSettings();
  const { tone, text } = situation(store, renewal);
  const cityName = store.city || "city";
  const annualRent = shownRent(store.rentSARAnnual, settings);
  const storeRate = shownRent(rent.storeRate, settings);

  let rateNote: string | undefined;
  let rateNoteClass = "text-gray-400";
  if (rent.vsCity !== null && rent.cityRateCount >= 2) {
    rateNote =
      rent.vsCity === 0
        ? `Same as ${cityName} avg`
        : `${Math.abs(rent.vsCity)}% ${rent.vsCity > 0 ? "above" : "below"} ${cityName} avg`;
    rateNoteClass = rent.vsCity > 0 ? "text-[#fbbf24]" : "text-green-400";
  }

  const checks: Array<{ tone: Tone; text: string }> = [
    statusCheck(liveStatus(store), store.live, "Live", "Not live", "live status"),
    statusCheck(paidStatus(store), store.paid, "Rent paid", "Unpaid", "payment status"),
  ];
  const { status, daysToRenewal, daysToEnd } = renewal;
  if (status === "ok" || status === "soon") {
    checks.push({ tone: renewalTone(renewal), text: `Renewal ${endsIn(daysToRenewal!)}` });
  } else if (status === "now") {
    checks.push({
      tone: "bad",
      text: daysToRenewal === 0 ? "Renewal starts today" : `Renewal is ${pluralDays(-daysToRenewal!)} overdue`,
    });
  } else if (status === "expired") {
    checks.push({ tone: "bad", text: `Contract expired ${pluralDays(-daysToEnd!)} ago` });
  } else {
    checks.push({ tone: "warn", text: "No contract end date" });
  }
  const payment = paymentInfo(store);
  if (payment.status === "overdue")
    checks.push({ tone: "bad", text: `Payment overdue by ${pluralDays(-payment.days!)} (due ${store.nextPayment})` });
  else if (payment.status === "due")
    checks.push({
      tone: "warn",
      text: payment.days === 0 ? "Payment due today" : `Payment due ${endsIn(payment.days!)} (${store.nextPayment})`,
    });
  checks.push(
    hasCoords(store)
      ? { tone: "good", text: "On the map" }
      : { tone: "warn", text: `${store.locationIssue || "No coordinates"}. Not on the map.` },
  );
  if (benchmark?.level === "high") {
    checks.push({
      tone: "warn",
      text: `Rent per m² is ${benchmark.diff}% above the ${cityName} median (flagged above ${settings.rentFlagPercent}%)`,
    });
  }
  const issues = dataIssues(store, { location: false, status: false });
  if (issues.length === 0) checks.push({ tone: "good", text: "No missing data" });
  issues.forEach((issue) => checks.push({ tone: "warn", text: issue }));

  return (
    <>
      <div className={`rounded-lg border store-card-box text-[12px] leading-relaxed text-gray-100 ${TONE[tone].box}`}>
        <span className={`[&_b]:font-bold ${TONE[tone].bold}`}>{text}</span>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Tile
          label={`${store.contractValue != null ? "Annualised rent" : "Annual rent"} ${vatLabel(settings)}`}
          value={annualRent === null ? "—" : fmtN(annualRent)}
          unit={annualRent === null ? undefined : CURRENCY}
          note={
            store.contractValue != null && store.termMonths ? `${termAdjective(store.termMonths)} contract` : undefined
          }
        />
        <Tile label="Area" value={store.size || "—"} unit={store.size ? "m²" : undefined} />
        <Tile
          label={`Rent / m² ${vatLabel(settings)}`}
          value={storeRate === null ? "—" : Math.round(storeRate).toLocaleString()}
          unit={storeRate === null ? undefined : CURRENCY}
          note={rateNote}
          noteClass={rateNoteClass}
        />
        <DaysLeftTile renewal={renewal} term={store.contractDuration} />
        <OrderTiles store={store} cpoBenchmark={cpoBenchmark} />
      </div>

      <SectionLabel>Status check</SectionLabel>
      {/* Problems get a line each; checks that pass are a compact row of pills */}
      <div className="flex flex-col gap-1">
        {checks
          .filter((check) => check.tone !== "good")
          .map((check, i) => (
            <Problem key={i} tone={check.tone}>
              {check.text}
            </Problem>
          ))}
        <div className="flex flex-wrap gap-1">
          {checks
            .filter((check) => check.tone === "good")
            .map((check, i) => (
              <span
                key={i}
                className="store-card-chip rounded-full border border-green-500/25 bg-green-500/10 text-green-400 text-[11px] font-semibold"
              >
                ✓ {check.text}
              </span>
            ))}
        </div>
      </div>

      <CoverageSection store={store} coverage={coverage} onSelectZone={onSelectZone} />
    </>
  );
}

// OPD (as measured, with its "as of") and CPO (rent cost per order, against the city median)
function OrderTiles({ store, cpoBenchmark }: { store: Store; cpoBenchmark: RentBenchmark | null }) {
  const settings = useSettings();
  const cpo = shownRent(storeCpo(store), settings);
  const vs = cpoBenchmark?.diff ?? null;
  return (
    <>
      <Tile
        label="OPD"
        value={store.opd ? store.opd.toLocaleString() : "—"}
        unit={store.opd ? "orders/day" : undefined}
        note={store.opd ? (store.opdAsOf ? `as of ${store.opdAsOf}` : undefined) : "No OPD in the data"}
      />
      <Tile
        label={`CPO ${vatLabel(settings)}`}
        value={cpo === null ? "—" : cpo.toFixed(2)}
        unit={cpo === null ? undefined : CURRENCY}
        note={
          cpo === null
            ? store.opd
              ? "Needs the annual rent"
              : "Needs an OPD"
            : vs === null
              ? "rent per order"
              : vs === 0
                ? `Same as ${store.city} median`
                : `${Math.abs(vs)}% ${vs > 0 ? "above" : "below"} ${store.city} median`
        }
        noteClass={
          cpoBenchmark?.level === "high"
            ? "text-red-400"
            : cpoBenchmark?.level === "above"
              ? "text-[#fbbf24]"
              : cpoBenchmark?.level === "below"
                ? "text-green-400"
                : "text-gray-400"
        }
      />
    </>
  );
}

// The coverage and white-space zones the store is in; each opens that zone's card
function ZoneLink({ hit, onSelect }: { hit: ZoneHit; onSelect: (layerId: string, zoneId: string) => void }) {
  return (
    <button
      onClick={() => onSelect(hit.layerId, hit.zoneId)}
      className="store-card-zone flex items-center gap-2 w-full text-left rounded-md"
      title="Open this zone"
    >
      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: hit.color }} />
      <span className="text-[12px] font-bold text-white truncate">{hit.zoneName}</span>
      <span className="text-[11px] text-gray-400 truncate ml-auto shrink-0 max-w-[45%]">{hit.layerName}</span>
    </button>
  );
}

function CoverageSection({
  store,
  coverage,
  onSelectZone,
}: {
  store: Store;
  coverage: Coverage;
  onSelectZone: (layerId: string, zoneId: string) => void;
}) {
  if (!coverage.hasCoverage && !coverage.hasWhiteSpace) return null;
  const zones = coverage.zonesOf.get(store.id) ?? [];
  const whiteSpace = coverage.whiteSpaceOf.get(store.id) ?? [];
  const { outside } = coverageFlags(coverage, store);
  return (
    <>
      <SectionLabel>Coverage</SectionLabel>
      {!hasCoords(store) ? (
        <div className="text-[11.5px] text-gray-400">Not checked, as the store has no location.</div>
      ) : (
        <div className="flex flex-col gap-1">
          {outside && <Problem tone="warn">Not in any coverage zone on the map</Problem>}
          {whiteSpace.length > 0 && (
            <Problem tone="warn">Inside white space, an area marked as having no coverage</Problem>
          )}
          {[...zones, ...whiteSpace].map((hit) => (
            <ZoneLink key={hit.zoneId} hit={hit} onSelect={onSelectZone} />
          ))}
          {!outside && !zones.length && !whiteSpace.length && (
            <div className="text-[11.5px] text-gray-400">Not in any white-space zone.</div>
          )}
        </div>
      )}
    </>
  );
}
