import { Store } from "../../types";
import { CURRENCY } from "../../constants";
import { storeCpo } from "../../lib/cpo";
import { contractTermValue } from "../../lib/rent";
import { monthsText } from "../../lib/contract";
import { useSettings } from "../../hooks/useSettings";
import { rentFactor, shownRent, vatLabel } from "../../lib/settings";
import { MIN_BENCHMARK_STORES, RentBenchmark, RentComparison } from "../../lib/rentStats";
import { isPaid } from "../../lib/status";
import { TONE, sar, Row, SectionLabel } from "./parts";

const ordinal = (n: number) => {
  const suffix =
    n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10];
  return `${n}${suffix || "th"}`;
};

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// This store's rent per m² against its city's median, or why it isn't compared
function MedianRow({ store, benchmark }: { store: Store; benchmark: RentBenchmark | null }) {
  const settings = useSettings();
  const city = store.city || "city";
  if (!benchmark || benchmark.median === null) {
    return (
      <Row
        label={`vs ${city} median`}
        value={`Needs ${MIN_BENCHMARK_STORES} ${city} stores with rent and area`}
        valueClass="!text-gray-400 !text-[11px]"
      />
    );
  }
  const median = `median ${CURRENCY} ${Math.round(shownRent(benchmark.median, settings)!).toLocaleString()}`;
  if (benchmark.diff === null) return <Row label={`vs ${city} median`} value={`— (${median})`} />;
  const tone = benchmark.level === "high" ? TONE.bad.row : benchmark.level === "above" ? TONE.warn.row : TONE.good.row;
  const diff = benchmark.diff === 0 ? "Same" : `${benchmark.diff > 0 ? "+" : ""}${benchmark.diff}%`;
  return <Row label={`vs ${city} median`} value={`${diff} (${median})`} valueClass={tone} />;
}

function rentSentences(store: Store, rent: RentComparison): string {
  const city = store.city || "this city";
  const compare = (diff: number, what: string) =>
    diff === 0 ? `the same as ${what}` : `${Math.abs(diff)}% ${diff > 0 ? "above" : "below"} ${what}`;
  const vs = [
    rent.vsCity !== null && rent.cityRateCount >= 2 ? compare(rent.vsCity, `the ${city} average`) : "",
    rent.vsPortfolio !== null ? compare(rent.vsPortfolio, "all stores") : "",
  ].filter(Boolean);

  let rank = "";
  if (rent.cityRentRank !== null && rent.cityRentCount >= 2) {
    const n = rent.cityRentCount;
    const position =
      rent.cityRentRank === 1
        ? "highest"
        : rent.cityRentRank === n
          ? "lowest"
          : `${ordinal(rent.cityRentRank)} highest`;
    rank = `the ${position} rent of the ${n} ${city} stores`;
  }
  const share = rent.shareOfTotalRent !== null ? `${rent.shareOfTotalRent}% of total annual rent` : "";

  const first = vs.length ? `${capitalise(vs.join(" and "))}.` : "";
  const second =
    rank && share ? `${capitalise(rank)}, and ${share}.` : rank || share ? `${capitalise(rank || share)}.` : "";
  return [first, second].filter(Boolean).join(" ");
}

/** The rent, what the contract is worth, and rent per m² against the city and all stores. */
export default function RentTab({
  store,
  rent,
  benchmark,
}: {
  store: Store;
  rent: RentComparison;
  benchmark: RentBenchmark | null;
}) {
  const settings = useSettings();
  const vat = vatLabel(settings);
  const factor = rentFactor(settings.includeVat);
  const bars = [
    { label: "This store", value: rent.storeRate, mine: true },
    ...(rent.cityRateCount >= 2 ? [{ label: `${store.city} avg`, value: rent.cityRate, mine: false }] : []),
    ...(benchmark?.median ? [{ label: `${store.city} median`, value: benchmark.median, mine: false }] : []),
    { label: "All stores", value: rent.portfolioRate, mine: false },
  ]
    .filter((b): b is { label: string; value: number; mine: boolean } => b.value !== null)
    .map((b) => ({ ...b, value: b.value * factor }));
  const max = Math.max(...bars.map((b) => b.value), 1);
  const paid = isPaid(store);

  return (
    <>
      <div className="flex justify-between items-end gap-3 bg-white/[0.03] border border-white/10 rounded-lg store-card-box">
        <div className="min-w-0">
          <div className="detail-panel-row-label text-[11px]">
            {store.contractValue != null ? "Annualised rent" : "Annual rent"} {vat}
          </div>
          <div className="detail-panel-figure text-[25px] leading-tight text-[#f3e008]">
            {sar(shownRent(store.rentSARAnnual, settings))}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="detail-panel-row-label text-[11px]">Monthly</div>
          <div className="detail-panel-figure text-[15px] store-card-gap-top">
            {sar(shownRent(store.rentSARMonthly, settings))}
          </div>
        </div>
      </div>

      <ContractValueRows store={store} />

      <div>
        <Row label={`Rent per m² ${vat}`} value={sar(shownRent(store.rentSARsqm, settings))} />
        <Row
          label={`Cost per order ${vat}`.trim()}
          value={
            storeCpo(store) === null
              ? "—"
              : `${CURRENCY} ${shownRent(storeCpo(store), settings)!.toFixed(2)} at ${store.opd!.toLocaleString()} OPD`
          }
        />
        <MedianRow store={store} benchmark={benchmark} />
        <Row label="Area" value={store.size ? `${store.size} m²` : "—"} />
        <Row
          label="Payment"
          value={paid ? "Paid" : "Unpaid"}
          valueClass={paid ? "!text-green-400" : "!text-orange-400"}
        />
      </div>

      <SectionLabel>Rent per m² compared {vat}</SectionLabel>
      {rent.storeRate === null ? (
        <div className="text-[11.5px] text-gray-400">Rent per m² needs both the annual rent and the area.</div>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            {bars.map((bar) => (
              <div key={bar.label} className="grid grid-cols-[92px_1fr_62px] gap-2 items-center text-[11.5px]">
                <span className={`truncate ${bar.mine ? "font-bold text-white" : "text-gray-300"}`}>{bar.label}</span>
                <div className="h-[9px] bg-white/[0.06] rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${bar.mine ? "bg-[#f3e008]" : "bg-[#555]"}`}
                    style={{ width: `${(bar.value / max) * 100}%` }}
                  />
                </div>
                <span className={`text-right ${bar.mine ? "font-bold text-[#f3e008]" : "text-gray-400"}`}>
                  {CURRENCY} {Math.round(bar.value).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
          <div className="text-[11.5px] text-gray-400 leading-relaxed">{rentSentences(store, rent)}</div>
        </>
      )}
    </>
  );
}

// The service fees, and what the contract is worth over its whole term: (rent + service fees) × term. For a contract
// under 12 months, the rent per year worked out from the sheet's total for the term too
function ContractValueRows({ store }: { store: Store }) {
  const settings = useSettings();
  const vat = vatLabel(settings);
  const service = store.serviceFeesAnnual ?? null;
  const value = contractTermValue(store);
  const short = store.contractValue != null && !!store.termMonths;
  if (service === null && value === null) return null;
  const notes = [
    value !== null &&
      (service !== null
        ? "Contract value = (rent + service fees) × term."
        : "Contract value = rent × term (no service fees in the data)."),
    short &&
      `For contracts under 12 months the sheet's rent${service !== null ? " and service fees are" : " is"} the total for the term. The annualised rent is used for the totals, benchmarks and pins.`,
    service !== null && !short && "Service fees aren't counted in the rent figures, benchmarks or CPO.",
  ].filter(Boolean);
  return (
    <div className="rent-short" data-contract-value {...(short ? { "data-short-contract": "" } : {})}>
      {service !== null && (
        <Row label={`Service fees ${vat}`.trim()} value={`${sar(shownRent(service, settings))} / yr`} />
      )}
      {service !== null && store.rentSARAnnual !== null && (
        <Row
          label={`Rent + service fees ${vat}`.trim()}
          value={`${sar(shownRent(store.rentSARAnnual + service, settings))} / yr`}
        />
      )}
      {value !== null && (
        <Row
          label={`Contract value ${vat}`.trim()}
          value={`${sar(shownRent(value, settings))} for ${monthsText(store.termMonths!)}`}
        />
      )}
      {short && (
        <Row label={`Annualised ${vat}`.trim()} value={`${sar(shownRent(store.rentSARAnnual, settings))} / yr`} />
      )}
      <p className="text-[11px] text-gray-400 leading-snug store-card-gap-top">{notes.join(" ")}</p>
    </div>
  );
}
