import { memo, useState } from "react";
import { X } from "lucide-react";
import CardFrame from "./CardFrame";
import MapsButtons from "./MapsButtons";
import NearbyStores from "./NearbyStores";
import { LatLng } from "../lib/coords";
import { formatDrive, formatKm, googleMapsDirections, SERVICE_NAME } from "../lib/roads";
import { RouteInfo } from "../lib/routing";
import { Store } from "../types";
import { COVERAGE_TAG, HIGH_RENT_TAG, PAYMENT_TAG, RENEWAL_STYLE } from "../constants";
import { paymentInfo } from "../lib/payments";
import { hasCoords } from "../lib/checks";
import { Coverage, coverageFlags } from "../lib/coverage";
import { useSettings } from "../hooks/useSettings";
import { storeRenewal } from "../lib/renewal";
import { RentBenchmark, rentComparison } from "../lib/rentStats";
import { isLive, isPaid } from "../lib/status";
import ContractTab from "./storeCard/ContractTab";
import RentTab from "./storeCard/RentTab";
import SummaryTab from "./storeCard/SummaryTab";

interface DetailPanelProps {
  store: Store | null;
  stores: Store[]; // all stores, for the rent comparisons
  coverage: Coverage;
  benchmark: RentBenchmark | null; // rent per m² against the city median
  cpoBenchmark: RentBenchmark | null; // CPO against the city median
  onSelectZone: (layerId: string, zoneId: string) => void;
  onSelectStore: (id: number) => void; // one of the nearby stores
  searchPin: LatLng | null; // the searched point: directions start there when there is one
  route: RouteInfo | null; // the road route drawn from the searched point to this store
  onClose: () => void;
  onInset?: (px: number) => void; // on a phone: how much of the map the card covers
}

type Tab = "summary" | "rent" | "contract" | "nearby";
const TABS: Array<[Tab, string]> = [
  ["summary", "Summary"],
  ["rent", "Rent"],
  ["contract", "Contract"],
  ["nearby", "Nearby"],
];

// z-[600]: above the map legend (500), below the sidebar (2000) and toasts (999)
function StoreCard({
  store,
  stores,
  coverage,
  benchmark,
  cpoBenchmark,
  onSelectZone,
  onSelectStore,
  searchPin,
  route,
  onClose,
  onInset,
}: DetailPanelProps & { store: Store; key?: number }) {
  const [tab, setTab] = useState<Tab>("summary");
  const settings = useSettings();
  const renewal = storeRenewal(store, settings);
  const rent = rentComparison(store, stores);
  const renewalTag = renewal.status === "soon" || renewal.status === "now" || renewal.status === "expired";
  const payment = paymentInfo(store);
  const flags = coverageFlags(coverage, store);

  return (
    <CardFrame width={360} label={`Store: ${store.name}`} onClose={onClose} onInset={onInset}>
      <div className="store-card-header border-b border-[#262626]" data-sheet-header data-sheet-drag>
        <div className="flex justify-between items-start gap-2">
          <div className="flex-1 min-w-0">
            <h3 className="detail-panel-title text-[18px] text-white leading-tight truncate">{store.name}</h3>
            <p className="detail-panel-subtext text-[11px] store-card-gap-top">
              {store.dsCode || "No DS code"} · {store.city || "No city"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-6 h-6 flex items-center justify-center rounded-full bg-white/5 text-gray-400 hover:text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X size={14} />
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 store-card-chips">
          <span
            className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${isLive(store) ? "bg-green-500/10 text-green-400 border-green-500/30" : "bg-red-500/10 text-red-400 border-red-500/30"}`}
          >
            {isLive(store) ? "LIVE" : "NOT LIVE"}
          </span>
          <span
            className={`detail-panel-tag-paid text-[11px] store-card-chip rounded-full border ${isPaid(store) ? "bg-yellow-500/10 text-yellow-400 border-yellow-500/30" : "bg-orange-500/10 text-orange-400 border-orange-500/30"}`}
          >
            {isPaid(store) ? "PAID" : "UNPAID"}
          </span>
          {renewalTag && (
            <span
              className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${RENEWAL_STYLE[renewal.status as "soon" | "now" | "expired"].className}`}
            >
              {RENEWAL_STYLE[renewal.status as "soon" | "now" | "expired"].tag}
            </span>
          )}
          {(payment.status === "due" || payment.status === "overdue") && (
            <span
              className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${PAYMENT_TAG[payment.status].className}`}
              title={`Next payment ${store.nextPayment}`}
            >
              {PAYMENT_TAG[payment.status].tag}
            </span>
          )}
          {benchmark?.level === "high" && (
            <span
              className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${HIGH_RENT_TAG.className}`}
              title={`Rent per m² ${benchmark.diff}% above the ${store.city} median`}
            >
              {HIGH_RENT_TAG.tag}
            </span>
          )}
          {flags.outside && (
            <span
              className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${COVERAGE_TAG.outside.className}`}
            >
              {COVERAGE_TAG.outside.tag}
            </span>
          )}
          {flags.inWhiteSpace && (
            <span
              className={`detail-panel-tag-live text-[11px] store-card-chip rounded-full border ${COVERAGE_TAG.whitespace.className}`}
            >
              {COVERAGE_TAG.whitespace.tag}
            </span>
          )}
        </div>
      </div>

      <div className="tab-container store-card-tabs">
        {TABS.map(([id, text]) => (
          <button key={id} className={`tab-btn ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>
            {text}
          </button>
        ))}
      </div>

      <div className="store-card-body flex flex-col gap-2.5 overflow-y-auto flex-1 min-h-0">
        {tab === "summary" && (
          <SummaryTab
            store={store}
            renewal={renewal}
            rent={rent}
            benchmark={benchmark}
            cpoBenchmark={cpoBenchmark}
            coverage={coverage}
            onSelectZone={onSelectZone}
          />
        )}
        {tab === "rent" && <RentTab store={store} rent={rent} benchmark={benchmark} />}
        {tab === "contract" && <ContractTab store={store} renewal={renewal} />}
        {tab === "nearby" &&
          (hasCoords(store) ? (
            <>
              <div className="detail-panel-row-label text-[11px]">Nearest live stores by drive time</div>
              <NearbyStores
                point={{ lat: store.lat!, lng: store.lng! }}
                stores={stores}
                excludeId={store.id}
                onSelect={onSelectStore}
                pointName={store.name}
              />
            </>
          ) : (
            <p className="nearby-empty">This store has no location, so there's nothing to measure from.</p>
          ))}
      </div>

      <div className="store-card-footer">
        {searchPin && hasCoords(store) && (
          <div className="card-route" role="status" aria-live="polite">
            <span className="card-route-label">From the searched point</span>
            {route ? (
              <>
                <span className="card-route-figures">
                  <b>{formatKm(route.distance)}</b> · <b>{formatDrive(route.duration)}</b> by road
                </span>
                <span className="card-route-via">via {SERVICE_NAME[route.service].replace(/^the /, "")}</span>
                <a
                  className="card-route-maps"
                  href={googleMapsDirections(searchPin, { lat: store.lat!, lng: store.lng! })}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Driving directions from the searched point in Google Maps"
                >
                  Directions ↗
                </a>
              </>
            ) : (
              <span className="card-route-via">Working out the road route…</span>
            )}
          </div>
        )}
        {hasCoords(store) ? (
          <MapsButtons point={{ lat: store.lat!, lng: store.lng! }} label={store.name} />
        ) : (
          <button
            disabled
            className="detail-panel-maps-btn text-[12px] block w-full store-card-button bg-[#1a1a1a] text-gray-400 font-extrabold text-center rounded-lg cursor-not-allowed border border-[#333]"
          >
            No Maps link
          </button>
        )}
      </div>
    </CardFrame>
  );
}

// A fresh card per store, so it always opens on the Summary tab
const DetailPanel = memo(function DetailPanel({ store, ...props }: DetailPanelProps) {
  if (!store) return null;
  return <StoreCard key={store.id} store={store} {...props} />;
});

export default DetailPanel;
