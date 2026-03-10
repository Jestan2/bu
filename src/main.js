import "./style.css";

const API_BASE = "https://insights-service-1097208953477.us-central1.run.app";
const INSIGHT_HYDRATE_CONCURRENCY = 6;
const URL_PARAMS = new URLSearchParams(window.location.search);
const VIEW_MODE = URL_PARAMS.get("view") === "heatmap" ? "heatmap" : "dashboard";
const DASHBOARD_URL = window.location.pathname;
const HEATMAP_URL = `${window.location.pathname}?view=heatmap`;

const STATE_CENTROIDS = {
  AL: { lat: 32.806671, lon: -86.79113 },
  AK: { lat: 61.370716, lon: -152.404419 },
  AZ: { lat: 33.729759, lon: -111.431221 },
  AR: { lat: 34.969704, lon: -92.373123 },
  CA: { lat: 36.116203, lon: -119.681564 },
  CO: { lat: 39.059811, lon: -105.311104 },
  CT: { lat: 41.597782, lon: -72.755371 },
  DE: { lat: 39.318523, lon: -75.507141 },
  FL: { lat: 27.766279, lon: -81.686783 },
  GA: { lat: 33.040619, lon: -83.643074 },
  HI: { lat: 21.094318, lon: -157.498337 },
  ID: { lat: 44.240459, lon: -114.478828 },
  IL: { lat: 40.349457, lon: -88.986137 },
  IN: { lat: 39.849426, lon: -86.258278 },
  IA: { lat: 42.011539, lon: -93.210526 },
  KS: { lat: 38.5266, lon: -96.726486 },
  KY: { lat: 37.66814, lon: -84.670067 },
  LA: { lat: 31.169546, lon: -91.867805 },
  ME: { lat: 44.693947, lon: -69.381927 },
  MD: { lat: 39.063946, lon: -76.802101 },
  MA: { lat: 42.230171, lon: -71.530106 },
  MI: { lat: 43.326618, lon: -84.536095 },
  MN: { lat: 45.694454, lon: -93.900192 },
  MS: { lat: 32.741646, lon: -89.678696 },
  MO: { lat: 38.456085, lon: -92.288368 },
  MT: { lat: 46.921925, lon: -110.454353 },
  NE: { lat: 41.12537, lon: -98.268082 },
  NV: { lat: 38.313515, lon: -117.055374 },
  NH: { lat: 43.452492, lon: -71.563896 },
  NJ: { lat: 40.298904, lon: -74.521011 },
  NM: { lat: 34.840515, lon: -106.248482 },
  NY: { lat: 42.165726, lon: -74.948051 },
  NC: { lat: 35.630066, lon: -79.806419 },
  ND: { lat: 47.528912, lon: -99.784012 },
  OH: { lat: 40.388783, lon: -82.764915 },
  OK: { lat: 35.565342, lon: -96.928917 },
  OR: { lat: 44.572021, lon: -122.070938 },
  PA: { lat: 40.590752, lon: -77.209755 },
  RI: { lat: 41.680893, lon: -71.51178 },
  SC: { lat: 33.856892, lon: -80.945007 },
  SD: { lat: 44.299782, lon: -99.438828 },
  TN: { lat: 35.747845, lon: -86.692345 },
  TX: { lat: 31.054487, lon: -97.563461 },
  UT: { lat: 40.150032, lon: -111.862434 },
  VT: { lat: 44.045876, lon: -72.710686 },
  VA: { lat: 37.769337, lon: -78.169968 },
  WA: { lat: 47.400902, lon: -121.490494 },
  WV: { lat: 38.491226, lon: -80.954453 },
  WI: { lat: 44.268543, lon: -89.616508 },
  WY: { lat: 42.755966, lon: -107.30249 },
  DC: { lat: 38.9072, lon: -77.0369 },
};

const STATE_NAME_TO_CODE = {
  alabama: "AL",
  alaska: "AK",
  arizona: "AZ",
  arkansas: "AR",
  california: "CA",
  colorado: "CO",
  connecticut: "CT",
  delaware: "DE",
  florida: "FL",
  georgia: "GA",
  hawaii: "HI",
  idaho: "ID",
  illinois: "IL",
  indiana: "IN",
  iowa: "IA",
  kansas: "KS",
  kentucky: "KY",
  louisiana: "LA",
  maine: "ME",
  maryland: "MD",
  massachusetts: "MA",
  michigan: "MI",
  minnesota: "MN",
  mississippi: "MS",
  missouri: "MO",
  montana: "MT",
  nebraska: "NE",
  nevada: "NV",
  "new hampshire": "NH",
  "new jersey": "NJ",
  "new mexico": "NM",
  "new york": "NY",
  "north carolina": "NC",
  "north dakota": "ND",
  ohio: "OH",
  oklahoma: "OK",
  oregon: "OR",
  pennsylvania: "PA",
  "rhode island": "RI",
  "south carolina": "SC",
  "south dakota": "SD",
  tennessee: "TN",
  texas: "TX",
  utah: "UT",
  vermont: "VT",
  virginia: "VA",
  washington: "WA",
  "west virginia": "WV",
  wisconsin: "WI",
  wyoming: "WY",
  "district of columbia": "DC",
};

const STATE_MAP_POSITIONS = {
  AL: { x: 59.5, y: 64.4 },
  AK: { x: 12.8, y: 89.4 },
  AZ: { x: 27.0, y: 61.5 },
  AR: { x: 53.8, y: 59.8 },
  CA: { x: 22.2, y: 54.6 },
  CO: { x: 36.0, y: 51.2 },
  CT: { x: 74.6, y: 43.5 },
  DE: { x: 69.8, y: 49.6 },
  FL: { x: 66.9, y: 74.8 },
  GA: { x: 62.9, y: 64.6 },
  HI: { x: 17.2, y: 91.8 },
  ID: { x: 29.4, y: 40.6 },
  IL: { x: 57.0, y: 50.3 },
  IN: { x: 60.2, y: 50.7 },
  IA: { x: 52.0, y: 46.1 },
  KS: { x: 44.9, y: 54.0 },
  KY: { x: 61.7, y: 55.8 },
  LA: { x: 52.5, y: 68.7 },
  ME: { x: 79.2, y: 33.3 },
  MD: { x: 68.8, y: 50.7 },
  MA: { x: 75.5, y: 41.8 },
  MI: { x: 60.8, y: 41.6 },
  MN: { x: 52.9, y: 36.7 },
  MS: { x: 56.6, y: 64.7 },
  MO: { x: 52.4, y: 53.2 },
  MT: { x: 38.4, y: 36.7 },
  NE: { x: 44.8, y: 47.4 },
  NV: { x: 26.4, y: 47.9 },
  NH: { x: 75.5, y: 38.1 },
  NJ: { x: 71.0, y: 47.3 },
  NM: { x: 33.4, y: 60.3 },
  NY: { x: 71.9, y: 39.6 },
  NC: { x: 66.9, y: 57.9 },
  ND: { x: 45.0, y: 36.1 },
  OH: { x: 63.3, y: 49.2 },
  OK: { x: 45.0, y: 58.9 },
  OR: { x: 24.4, y: 41.6 },
  PA: { x: 68.9, y: 45.7 },
  RI: { x: 75.9, y: 43.1 },
  SC: { x: 65.1, y: 61.4 },
  SD: { x: 44.9, y: 41.6 },
  TN: { x: 60.8, y: 59.2 },
  TX: { x: 43.2, y: 67.2 },
  UT: { x: 31.2, y: 51.1 },
  VT: { x: 73.8, y: 38.3 },
  VA: { x: 67.7, y: 54.9 },
  WA: { x: 24.5, y: 35.1 },
  WV: { x: 65.7, y: 52.3 },
  WI: { x: 55.4, y: 42.9 },
  WY: { x: 36.0, y: 44.6 },
  DC: { x: 68.9, y: 51.3 },
};

const US_MAP_SVG_PATH = "/us-states.svg";
const insightCache = new Map();

const state = {
  listLoading: false,
  detailLoading: false,
  refreshing: false,
  hydratingList: false,
  hydrationDone: 0,
  hydrationTotal: 0,
  listError: "",
  detailError: "",
  businesses: [],
  selectedId: "",
  selectedInsight: null,
  nextPageToken: "",
  geoFilter: "",
  pendingCustomerId: URL_PARAMS.get("customerId") || "",
  usMapSvg: "",
  query: {
    search: "",
    rankBy: "health_score",
    rankOrder: "desc",
    paymentFilter: "all",
    actionRequiredOnly: false,
    pageSize: 80,
    scanLimit: 400,
  },
};

const app = document.querySelector("#app");
app.innerHTML =
  VIEW_MODE === "heatmap"
    ? `
  <div class="app-shell text-slate-900">
    <header class="premium-panel app-header rounded-3xl">
      <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-800">Geospatial View</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-slate-900">Business Heatmap</h1>
          <p class="mt-1 text-sm text-slate-600">State-level distribution with instant click-to-filter.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <nav class="view-toggle" aria-label="View switcher">
            <a href="${DASHBOARD_URL}" class="view-toggle-link">Dashboard</a>
            <a href="${HEATMAP_URL}" class="view-toggle-link is-active">Heatmap</a>
          </nav>
          <button id="reloadListBtn" class="rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">Reload Map Data</button>
        </div>
      </div>
    </header>
    <main class="mt-4">
      <section id="heatMapPane" class="premium-panel overflow-hidden rounded-3xl p-5"></section>
    </main>
  </div>
`
    : `
  <div class="app-shell text-slate-900">
    <header class="premium-panel app-header rounded-3xl">
      <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-800">Business Intelligence Console</p>
          <h1 class="mt-1 font-display text-3xl font-semibold text-slate-900">GALC Business Insights</h1>
          <p class="mt-1 text-sm text-slate-600">Simple, high-signal view for health, demand, and next action.</p>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <nav class="view-toggle" aria-label="View switcher">
            <a href="${DASHBOARD_URL}" class="view-toggle-link is-active">Dashboard</a>
            <a href="${HEATMAP_URL}" class="view-toggle-link">Heatmap</a>
          </nav>
          <span class="badge-status">Cloud Run Live</span>
          <button id="reloadListBtn" class="rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
            Reload List
          </button>
        </div>
      </div>
    </header>

    <main class="mt-4 grid gap-4 2xl:grid-cols-[390px_1fr]">
      <aside class="premium-panel flex min-h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-3xl">
        <div class="border-b border-slate-200 p-4">
          <label class="mb-3 block">
            <span class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Search</span>
            <input id="searchInput" type="text" placeholder="Company, email, phone, id" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label>
              <span class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Rank By</span>
              <select id="rankBySelect" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200">
                <option value="health_score">Health score</option>
                <option value="days_since_last_booking">Days since last booking</option>
                <option value="bookings_last_90_days">Bookings in 90d</option>
                <option value="bookings_total">Total bookings</option>
                <option value="company_name">Company name</option>
                <option value="created_at">Created date</option>
                <option value="updated_at">Updated date</option>
              </select>
            </label>
            <label>
              <span class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Order</span>
              <select id="rankOrderSelect" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200">
                <option value="desc">Descending</option>
                <option value="asc">Ascending</option>
              </select>
            </label>
          </div>
          <div class="mt-3 grid grid-cols-2 gap-2">
            <label>
              <span class="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">Payment Filter</span>
              <select id="paymentFilterSelect" class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-200">
                <option value="all">All</option>
                <option value="with">Card on file</option>
                <option value="without">No card on file</option>
              </select>
            </label>
            <label class="mt-6 flex items-center gap-2 text-sm text-slate-700">
              <input id="actionRequiredToggle" type="checkbox" class="size-4 rounded border-slate-300 text-cyan-700 focus:ring-cyan-400" />
              <span>Action required only</span>
            </label>
          </div>
          <div class="mt-3 flex gap-2">
            <button id="applyFiltersBtn" class="flex-1 rounded-xl bg-gradient-to-r from-cyan-700 to-teal-700 px-3 py-2 text-sm font-semibold text-white hover:from-cyan-600 hover:to-teal-600 disabled:cursor-not-allowed disabled:opacity-50">Apply</button>
            <button id="resetFiltersBtn" class="rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-sm font-semibold text-cyan-900 hover:bg-cyan-100">Reset</button>
          </div>
        </div>
        <section id="listSummary" class="border-b border-slate-200 p-4"></section>
        <section id="businessList" class="flex-1 space-y-2 overflow-auto p-3"></section>
        <footer class="border-t border-slate-200 p-3">
          <button id="loadMoreBtn" class="w-full rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-2 text-sm font-semibold text-cyan-900 hover:bg-cyan-100 disabled:cursor-not-allowed disabled:opacity-50">Load More Scan Window</button>
        </footer>
      </aside>
      <section id="detailPane" class="premium-panel min-h-[calc(100vh-8rem)] overflow-auto rounded-3xl p-4"></section>
    </main>
  </div>
`;

const refs = {
  searchInput: document.querySelector("#searchInput"),
  rankBySelect: document.querySelector("#rankBySelect"),
  rankOrderSelect: document.querySelector("#rankOrderSelect"),
  paymentFilterSelect: document.querySelector("#paymentFilterSelect"),
  actionRequiredToggle: document.querySelector("#actionRequiredToggle"),
  applyFiltersBtn: document.querySelector("#applyFiltersBtn"),
  resetFiltersBtn: document.querySelector("#resetFiltersBtn"),
  reloadListBtn: document.querySelector("#reloadListBtn"),
  loadMoreBtn: document.querySelector("#loadMoreBtn"),
  listSummary: document.querySelector("#listSummary"),
  businessList: document.querySelector("#businessList"),
  heatMapPane: document.querySelector("#heatMapPane"),
  detailPane: document.querySelector("#detailPane"),
};

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function fmtDate(value) {
  const date = toDate(value);
  if (!date) return "Unknown";
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function fmtRelativeDays(days) {
  if (days === null || days === undefined) return "No booking history";
  if (days === 0) return "Today";
  if (days === 1) return "1 day ago";
  return `${days} days ago`;
}

function fmtMoney(value) {
  const num = Number(value || 0);
  if (!Number.isFinite(num)) return "$0";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(num);
}

function tierLabel(tier) {
  if (tier === "healthy") return "Healthy";
  if (tier === "monitor") return "Monitor";
  if (tier === "at_risk") return "At Risk";
  if (tier === "action_required") return "Action Required";
  return "Unknown";
}

function healthClass(tier) {
  if (tier === "healthy") return "bg-emerald-100 text-emerald-800";
  if (tier === "monitor") return "bg-amber-100 text-amber-800";
  if (tier === "at_risk") return "bg-orange-100 text-orange-800";
  if (tier === "action_required") return "bg-rose-100 text-rose-800";
  return "bg-slate-200 text-slate-700";
}

function priorityRank(priority) {
  if (priority === "high") return 0;
  if (priority === "medium") return 1;
  if (priority === "low") return 2;
  return 3;
}

function dedupeById(items) {
  const merged = new Map();
  for (const item of items) {
    if (item?.id) merged.set(item.id, item);
  }
  return [...merged.values()];
}

function parseStateFromAddress(address) {
  if (typeof address !== "string" || !address.trim()) return null;

  const uppercase = address.toUpperCase();
  const abbrMatches = [...uppercase.matchAll(/\b([A-Z]{2})\b/g)].map((match) => match[1]);
  for (let i = abbrMatches.length - 1; i >= 0; i -= 1) {
    const code = abbrMatches[i];
    if (STATE_CENTROIDS[code]) return code;
  }

  const lowered = address.toLowerCase();
  for (const [stateName, stateCode] of Object.entries(STATE_NAME_TO_CODE)) {
    if (lowered.includes(stateName)) return stateCode;
  }
  return null;
}

function stateToMapPosition(stateCode) {
  if (!stateCode) return null;
  if (STATE_MAP_POSITIONS[stateCode]) return STATE_MAP_POSITIONS[stateCode];

  if (!STATE_CENTROIDS[stateCode]) return null;
  const { lon, lat } = STATE_CENTROIDS[stateCode];
  const minLon = -125;
  const maxLon = -66;
  const minLat = 24;
  const maxLat = 50;
  const x = ((lon - minLon) / (maxLon - minLon)) * 100;
  const y = ((maxLat - lat) / (maxLat - minLat)) * 100;
  return { x: Math.min(96, Math.max(4, x)), y: Math.min(96, Math.max(5, y)) };
}

function getVisibleBusinesses() {
  if (!state.geoFilter) return state.businesses;
  return state.businesses.filter(
    (business) => parseStateFromAddress(business.business_address) === state.geoFilter
  );
}

function buildGeoBuckets(items) {
  const buckets = new Map();

  for (const business of items) {
    const stateCode = parseStateFromAddress(business.business_address);
    if (!stateCode) continue;

    const current = buckets.get(stateCode) || {
      stateCode,
      count: 0,
      healthy: 0,
      monitor: 0,
      atRisk: 0,
      actionRequired: 0,
    };

    current.count += 1;

    const tier = business.health?.tier;
    if (tier === "healthy") current.healthy += 1;
    else if (tier === "monitor") current.monitor += 1;
    else if (tier === "at_risk") current.atRisk += 1;
    else if (tier === "action_required") current.actionRequired += 1;

    buckets.set(stateCode, current);
  }

  return [...buckets.values()]
    .sort((a, b) => b.count - a.count || a.stateCode.localeCompare(b.stateCode));
}

async function ensureUsMapSvgLoaded() {
  if (state.usMapSvg) return;
  try {
    const response = await fetch(US_MAP_SVG_PATH, { cache: "force-cache" });
    if (!response.ok) throw new Error(`Failed to load map svg: ${response.status}`);
    state.usMapSvg = await response.text();
  } catch (err) {
    state.usMapSvg = "";
  }
}

function attachHeatDotsToSvg(buckets, maxCount) {
  const host = refs.heatMapPane?.querySelector("#usaMapHost");
  if (!host) return;

  const svg = host.querySelector("svg");
  if (!svg) return;

  svg.classList.add("h-full", "w-full");
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");

  const ns = "http://www.w3.org/2000/svg";
  const layer = document.createElementNS(ns, "g");
  layer.setAttribute("class", "heat-dots-layer");
  svg.appendChild(layer);

  for (const path of svg.querySelectorAll("g.state path")) {
    path.classList.add("usa-state-shape");
  }

  for (const bucket of buckets) {
    const stateCode = bucket.stateCode.toLowerCase();
    const statePath = svg.querySelector(`g.state path.${stateCode}`);
    if (!statePath) continue;

    const box = statePath.getBBox();
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const intensity = bucket.count / maxCount;
    const r = 6 + intensity * 10;
    const selected = state.geoFilter === bucket.stateCode;

    if (selected) statePath.classList.add("is-selected-state");

    const markerGroup = document.createElementNS(ns, "g");
    markerGroup.setAttribute("class", `heat-dot-svg${selected ? " is-active" : ""}`);
    markerGroup.setAttribute("data-state", bucket.stateCode);
    markerGroup.setAttribute("transform", `translate(${cx} ${cy})`);
    markerGroup.style.cursor = "pointer";

    const ring = document.createElementNS(ns, "circle");
    ring.setAttribute("r", String(r + 2));
    ring.setAttribute("class", "heat-dot-ring");
    ring.style.opacity = String(0.25 + intensity * 0.45);

    const dot = document.createElementNS(ns, "circle");
    dot.setAttribute("r", String(r));
    dot.setAttribute("class", "heat-dot-core");

    const label = document.createElementNS(ns, "text");
    label.setAttribute("text-anchor", "middle");
    label.setAttribute("dominant-baseline", "central");
    label.setAttribute("class", "heat-dot-label");
    label.textContent = String(bucket.count);

    markerGroup.appendChild(ring);
    markerGroup.appendChild(dot);
    markerGroup.appendChild(label);
    layer.appendChild(markerGroup);
  }

}

function buildTopNextSteps(recommendations, llmSteps) {
  const combined = [
    ...recommendations.map((item) => ({
      title: item.action || "Recommendation",
      reason: item.reason || "",
      priority: item.priority || "medium",
    })),
    ...llmSteps.map((step) => ({
      title: typeof step === "string" ? step : "AI suggestion",
      reason: "LLM-generated suggestion",
      priority: "medium",
    })),
  ];

  const deduped = [];
  const seen = new Set();

  for (const step of combined) {
    const key = String(step.title || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(step);
  }

  deduped.sort((a, b) => {
    const byPriority = priorityRank(a.priority) - priorityRank(b.priority);
    if (byPriority !== 0) return byPriority;
    return String(a.title).localeCompare(String(b.title));
  });

  return deduped.slice(0, 3);
}

function extractBalancedJsonObject(rawText) {
  if (!rawText || typeof rawText !== "string") return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let startIndex = -1;

  for (let i = 0; i < rawText.length; i += 1) {
    const ch = rawText[i];
    if (inString) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        escaped = true;
        continue;
      }
      if (ch === "\"") {
        inString = false;
      }
      continue;
    }

    if (ch === "\"") {
      inString = true;
      continue;
    }

    if (ch === "{") {
      if (depth === 0) startIndex = i;
      depth += 1;
      continue;
    }

    if (ch === "}") {
      if (depth <= 0) continue;
      depth -= 1;
      if (depth === 0 && startIndex >= 0) {
        return rawText.slice(startIndex, i + 1);
      }
    }
  }
  return null;
}

function parseJsonObjectLoose(rawText) {
  if (!rawText || typeof rawText !== "string") return null;
  const noFence = rawText.replace(/```[a-z]*\n?/gi, "").trim();
  try {
    const parsed = JSON.parse(noFence);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    // Continue with substring parse.
  }

  const candidate = extractBalancedJsonObject(noFence);
  if (!candidate) return null;

  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
    return null;
  }
  return null;
}

function toArrayOfStrings(value, maxItems = 4) {
  if (!Array.isArray(value)) return [];
  const out = [];
  for (const item of value) {
    const text = String(item || "").trim();
    if (!text) continue;
    out.push(text);
    if (out.length >= maxItems) break;
  }
  return out;
}

function normalizeEvidence(evidence) {
  if (!Array.isArray(evidence)) return [];
  const seen = new Set();
  const items = [];
  for (const row of evidence) {
    if (!row || typeof row !== "object") continue;
    const url = String(row.url || "").trim();
    if (!url || !url.startsWith("http") || seen.has(url)) continue;
    seen.add(url);
    items.push({
      source: String(row.source || "source").trim(),
      title: String(row.title || "Reference").trim(),
      url,
      why_it_matters: String(row.why_it_matters || row.snippet || "").trim(),
    });
    if (items.length >= 8) break;
  }
  return items;
}

function normalizeLlmSnapshot(llmRaw) {
  const base = llmRaw && typeof llmRaw === "object" ? { ...llmRaw } : {};
  let parsedFromSummary = null;

  if (base.status !== "ok" && typeof base.summary === "string") {
    parsedFromSummary = parseJsonObjectLoose(base.summary);
  }

  const merged = parsedFromSummary ? { ...base, ...parsedFromSummary, status: "ok" } : base;

  return {
    ...merged,
    company_overview: String(merged.company_overview || "Limited external evidence; summary based on current profile and bookings.").trim(),
    business_model_summary: String(merged.business_model_summary || "Not enough public data; verify from website and service listings.").trim(),
    estimated_company_size: String(merged.estimated_company_size || "").trim(),
    scale_signals: String(merged.scale_signals || "").trim(),
    what_they_book: String(merged.what_they_book || "").trim(),
    booking_momentum: String(merged.booking_momentum || "Use bookings in the last 90 days and recency as primary momentum signal.").trim(),
    booking_momentum_analysis: String(merged.booking_momentum_analysis || "").trim(),
    product_market_fit_signals: String(merged.product_market_fit_signals || "").trim(),
    decision_maker_profile: String(merged.decision_maker_profile || "Use named contact as primary decision-maker hypothesis.").trim(),
    how_galc_can_fit: String(merged.how_galc_can_fit || "Offer overflow staffing for loading/unloading and peak demand windows.").trim(),
    related_companies: String(merged.related_companies || "").trim(),
    related_companies_list: Array.isArray(merged.related_companies_list)
      ? merged.related_companies_list
      : toArrayOfStrings(typeof merged.related_companies === "string" ? merged.related_companies.split(",") : [], 5),
    online_reputation_summary: String(merged.online_reputation_summary || "").trim(),
    operational_insights: toArrayOfStrings(merged.operational_insights, 4),
    risks: toArrayOfStrings(merged.risks, 4),
    opportunities: toArrayOfStrings(merged.opportunities, 4),
    recommended_next_steps: toArrayOfStrings(merged.recommended_next_steps, 3),
    evidence: normalizeEvidence(merged.evidence),
  };
}

function companiesForState(stateCode) {
  if (!stateCode) return [];
  return state.businesses
    .filter((business) => parseStateFromAddress(business.business_address) === stateCode)
    .sort((a, b) => {
      const scoreA = Number(a.health?.score || 0);
      const scoreB = Number(b.health?.score || 0);
      return scoreB - scoreA || String(a.company_name || "").localeCompare(String(b.company_name || ""));
    });
}

function briefCompanySummary(business) {
  const health = business.health || {};
  const metrics = business.metrics || {};
  const bookings90 = Number(metrics.bookings_last_90_days || 0);
  const days = metrics.days_since_last_booking;
  const daysLabel = days === null || days === undefined ? "No recent booking history" : `${days}d since last booking`;
  return `Score ${Number(health.score || 0)} · ${tierLabel(health.tier)} · ${bookings90} bookings/90d · ${daysLabel}`;
}

function buildBusinessFromInsight(insight) {
  const customer = insight?.customer || {};
  const profile = customer.profile || {};
  return {
    id: customer.id,
    company_name: profile.company_name || "Unnamed Company",
    email: profile.email || "",
    phone: profile.phone || "",
    business_address: profile.business_address || "",
    payment_on_file: Boolean(customer.payment_on_file),
    has_stripe_customer: false,
    stripe_last4: null,
    created_at: customer.created_at || null,
    updated_at: customer.updated_at || null,
    profile_updated_at: profile.updated_at || null,
    insights_generated_at: insight.generated_at || null,
    metrics: insight.metrics || {},
    health: insight.health || {},
  };
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error || `Request failed: ${response.status}`);
  }
  return payload;
}

function buildListQuery({ pageToken = "" } = {}) {
  const params = new URLSearchParams();
  if (state.query.search) params.set("search", state.query.search);
  params.set("rankBy", state.query.rankBy);
  params.set("rankOrder", state.query.rankOrder);
  params.set("paymentFilter", state.query.paymentFilter);
  params.set("actionRequiredOnly", String(state.query.actionRequiredOnly));
  params.set("pageSize", String(state.query.pageSize));
  params.set("scanLimit", String(state.query.scanLimit));
  if (pageToken) params.set("pageToken", pageToken);
  return `/v1/businesses?${params.toString()}`;
}

function syncControlsFromState() {
  if (!refs.searchInput) return;
  refs.searchInput.value = state.query.search;
  refs.rankBySelect.value = state.query.rankBy;
  refs.rankOrderSelect.value = state.query.rankOrder;
  refs.paymentFilterSelect.value = state.query.paymentFilter;
  refs.actionRequiredToggle.checked = state.query.actionRequiredOnly;
}

function readControlsIntoState() {
  if (!refs.searchInput) return;
  state.query.search = refs.searchInput.value.trim();
  state.query.rankBy = refs.rankBySelect.value;
  state.query.rankOrder = refs.rankOrderSelect.value;
  state.query.paymentFilter = refs.paymentFilterSelect.value;
  state.query.actionRequiredOnly = refs.actionRequiredToggle.checked;
}

function mergeInsightIntoList(insight) {
  if (!insight || !insight.customer || !insight.customer.id) return;

  const id = insight.customer.id;
  insightCache.set(id, insight);

  const idx = state.businesses.findIndex((business) => business.id === id);
  if (idx < 0) return;

  const existing = state.businesses[idx];
  const profile = insight.customer.profile || {};

  state.businesses[idx] = {
    ...existing,
    company_name: profile.company_name || existing.company_name,
    email: profile.email || existing.email,
    phone: profile.phone || existing.phone,
    business_address: profile.business_address || existing.business_address,
    payment_on_file: Boolean(insight.customer.payment_on_file),
    insights_generated_at: insight.generated_at,
    metrics: insight.metrics || existing.metrics || {},
    health: insight.health || existing.health || {},
  };

  if (state.selectedId === id) {
    state.selectedInsight = insight;
  }
}
function renderListSummary() {
  if (!refs.listSummary) return;
  const visibleBusinesses = getVisibleBusinesses();
  const totalLoaded = state.businesses.length;
  const visibleCount = visibleBusinesses.length;
  const actionCount = visibleBusinesses.filter((b) => b.health?.action_required).length;
  const noCardCount = visibleBusinesses.filter((b) => !b.payment_on_file).length;
  const healthyCount = visibleBusinesses.filter((b) => b.health?.tier === "healthy").length;

  refs.listSummary.innerHTML = `
    <div class="grid grid-cols-2 gap-2">
      <article class="rounded-xl border border-slate-200 bg-white p-2.5"><p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Loaded</p><h3 class="mt-1 font-display text-lg font-semibold">${visibleCount}${state.geoFilter ? ` <span class="text-sm font-medium text-slate-500">/ ${totalLoaded}</span>` : ""}</h3></article>
      <article class="rounded-xl border border-slate-200 bg-white p-2.5"><p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Action</p><h3 class="mt-1 font-display text-lg font-semibold">${actionCount}</h3></article>
      <article class="rounded-xl border border-slate-200 bg-white p-2.5"><p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">No Card</p><h3 class="mt-1 font-display text-lg font-semibold">${noCardCount}</h3></article>
      <article class="rounded-xl border border-slate-200 bg-white p-2.5"><p class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Healthy</p><h3 class="mt-1 font-display text-lg font-semibold">${healthyCount}</h3></article>
    </div>
    ${
      state.hydratingList
        ? `<p class="mt-2 text-sm font-semibold text-cyan-700">Preparing insights ${state.hydrationDone}/${state.hydrationTotal}</p>`
        : state.listLoading
          ? `<p class="mt-2 text-sm text-slate-500">Loading businesses...</p>`
          : state.listError
            ? `<p class="mt-2 text-sm font-semibold text-rose-700">${escapeHtml(state.listError)}</p>`
            : state.geoFilter
              ? `<p class="mt-2 text-sm text-slate-500">Filtered to ${escapeHtml(state.geoFilter)}.</p>`
              : `<p class="mt-2 text-sm text-slate-500">Sorted by ${escapeHtml(state.query.rankBy.replaceAll("_", " "))}.</p>`
    }
  `;
}

function renderBusinessList() {
  if (!refs.businessList) return;
  const visibleBusinesses = getVisibleBusinesses();

  if (!visibleBusinesses.length && !state.listLoading) {
    refs.businessList.innerHTML = `
      <div class="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">
        ${state.geoFilter ? `No businesses in ${escapeHtml(state.geoFilter)} for this filter set.` : "No businesses matched your filters."}
      </div>
    `;
    return;
  }

  refs.businessList.innerHTML = visibleBusinesses
    .map((business) => {
      const selected = business.id === state.selectedId;
      const health = business.health || {};
      const metrics = business.metrics || {};
      const score = Number(health.score || 0);
      const daysSince = metrics.days_since_last_booking;
      const locationTag = parseStateFromAddress(business.business_address) || "Unknown";

      return `
        <button class="business-item business-card w-full rounded-xl border p-3 text-left transition hover:shadow ${selected ? "border-cyan-700 bg-cyan-50/40 shadow-[0_0_0_2px_rgba(14,116,144,0.14)]" : "border-slate-200 bg-white hover:border-slate-300"}" data-id="${escapeHtml(business.id)}">
          <div class="flex items-start justify-between gap-2">
            <h4 class="font-display text-[15px] font-semibold leading-tight">${escapeHtml(business.company_name || "Unnamed Company")}</h4>
            <span class="rounded-full px-2 py-0.5 text-[11px] font-bold ${healthClass(health.tier)}">${tierLabel(health.tier)}</span>
          </div>
          <p class="mt-1 text-xs text-slate-500">${escapeHtml(business.email || "No email")}</p>
          <div class="mt-2 flex flex-wrap gap-1.5">
            <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">Score ${score}</span>
            <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">${business.payment_on_file ? "Card on file" : "No card"}</span>
            <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">${fmtRelativeDays(daysSince)}</span>
            <span class="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">${escapeHtml(locationTag)}</span>
          </div>
        </button>
      `;
    })
    .join("");
}

function renderHeatMap() {
  if (!refs.heatMapPane) return;
  const buckets = buildGeoBuckets(state.businesses);
  const maxCount = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const topBuckets = VIEW_MODE === "heatmap" ? buckets : buckets.slice(0, 7);

  refs.heatMapPane.innerHTML = `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-800">Geospatial Heatmap</p>
        <h2 class="mt-1 font-display text-xl font-semibold">Business Distribution by State</h2>
        <p class="mt-1 text-sm text-slate-600">Tap a state to focus instantly. Dot size indicates density.</p>
      </div>
      <button id="clearGeoFilterBtn" class="rounded-xl px-3 py-1.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50" ${state.geoFilter ? "" : "disabled"}>
        ${state.geoFilter ? `Clear ${escapeHtml(state.geoFilter)} filter` : "Nationwide view"}
      </button>
    </div>

    <div class="mt-3 grid gap-3 xl:grid-cols-[1.5fr_0.8fr]">
      <div class="relative aspect-[959/593] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
        <div id="usaMapHost" class="h-full w-full">
          ${state.usMapSvg || `<div class="grid h-full place-items-center text-sm text-slate-500">Loading USA map...</div>`}
        </div>
        <div class="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(3,105,161,0.08),transparent_45%)]"></div>
        ${!buckets.length ? `<div class="absolute inset-0 grid place-items-center text-sm text-slate-500">No geocoded addresses in this result set.</div>` : ""}
      </div>

      <div class="max-h-[72vh] space-y-2 overflow-auto pr-1">
        ${topBuckets.length
          ? topBuckets
              .map((bucket) => {
                const selected = state.geoFilter === bucket.stateCode;
                const stateCompanies = selected ? companiesForState(bucket.stateCode) : [];
                return `
                  <article class="rounded-xl border ${selected ? "border-cyan-400 bg-cyan-50" : "border-slate-200 bg-white"}">
                    <button class="heat-row w-full rounded-xl p-2 text-left ${selected ? "bg-cyan-50" : "hover:bg-slate-50"}" data-state="${escapeHtml(bucket.stateCode)}">
                      <div class="flex items-center justify-between">
                        <p class="font-display text-sm font-semibold">${escapeHtml(bucket.stateCode)}</p>
                        <p class="text-sm font-semibold">${bucket.count}</p>
                      </div>
                      <p class="mt-1 text-xs text-slate-500">Healthy ${bucket.healthy} | Monitor ${bucket.monitor} | Action ${bucket.actionRequired}</p>
                    </button>
                    ${
                      selected
                        ? `
                          <div class="border-t border-cyan-200 px-2 pb-2 pt-1.5">
                            <p class="mb-1 text-[11px] font-semibold uppercase tracking-wide text-cyan-800">Companies In ${escapeHtml(bucket.stateCode)}</p>
                            <div class="space-y-1.5">
                              ${
                                stateCompanies.length
                                  ? stateCompanies
                                      .map(
                                        (business) => `
                                          <button
                                            class="w-full rounded-lg border border-cyan-200 bg-white px-2.5 py-2 text-left hover:bg-cyan-50"
                                            data-company-id="${escapeHtml(business.id)}"
                                            title="Open in dashboard"
                                          >
                                            <p class="text-sm font-semibold text-slate-900">${escapeHtml(business.company_name || "Unnamed Company")}</p>
                                            <p class="mt-0.5 text-[11px] text-slate-600">${escapeHtml(briefCompanySummary(business))}</p>
                                          </button>
                                        `
                                      )
                                      .join("")
                                  : `<p class="rounded-lg border border-dashed border-cyan-200 bg-white px-2 py-2 text-xs text-slate-500">No businesses found in this state for current filters.</p>`
                              }
                            </div>
                          </div>
                        `
                        : ""
                    }
                  </article>
                `;
              })
              .join("")
          : `<div class="rounded-xl border border-dashed border-slate-300 p-3 text-sm text-slate-500">Distribution appears after businesses load.</div>`}
      </div>
    </div>
  `;

  if (state.usMapSvg && buckets.length) {
    attachHeatDotsToSvg(buckets, maxCount);
  }

  const clearBtn = refs.heatMapPane.querySelector("#clearGeoFilterBtn");
  if (clearBtn) {
    clearBtn.addEventListener("click", async () => {
      state.geoFilter = "";
      await ensureSelectedVisible();
      render();
    });
  }

  for (const element of refs.heatMapPane.querySelectorAll("[data-state]")) {
    element.addEventListener("click", async () => {
      const stateCode = element.getAttribute("data-state");
      if (!stateCode) return;
      state.geoFilter = state.geoFilter === stateCode ? "" : stateCode;
      await ensureSelectedVisible();
      render();
    });
  }

  for (const element of refs.heatMapPane.querySelectorAll("[data-company-id]")) {
    element.addEventListener("click", (event) => {
      event.stopPropagation();
      const customerId = element.getAttribute("data-company-id");
      if (!customerId) return;
      window.location.href = `${DASHBOARD_URL}?customerId=${encodeURIComponent(customerId)}`;
    });
  }
}

function renderDetail() {
  if (!refs.detailPane) return;
  if (!state.selectedId) {
    refs.detailPane.innerHTML = `
      <div class="grid min-h-full place-items-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <div>
          <h2 class="font-display text-2xl font-semibold">Select a business</h2>
          <p class="mt-2 text-slate-500">Choose a company on the left to load metrics, AI summary, and top 3 recommended actions.</p>
        </div>
      </div>
    `;
    return;
  }

  if (state.detailLoading) {
    refs.detailPane.innerHTML = `<div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">Loading insight...</div>`;
    return;
  }

  if (state.detailError) {
    refs.detailPane.innerHTML = `
      <div class="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <h2 class="font-display text-2xl font-semibold">Could not load business insight</h2>
        <p class="mt-2 font-semibold text-rose-700">${escapeHtml(state.detailError)}</p>
      </div>
    `;
    return;
  }

  const insight = state.selectedInsight;
  if (!insight) return;

  const customer = insight.customer || {};
  const profile = customer.profile || {};
  const metrics = insight.metrics || {};
  const health = insight.health || {};
  const llm = normalizeLlmSnapshot(insight.llm_company_snapshot || {});
  const recommendations = Array.isArray(insight.recommendations) ? insight.recommendations : [];
  const llmSteps = Array.isArray(llm.recommended_next_steps) ? llm.recommended_next_steps : [];
  const nextSteps = buildTopNextSteps(recommendations, llmSteps);
  const contactName = [profile.first_name, profile.last_name].filter(Boolean).join(" ").trim() || "Unknown";

  refs.detailPane.innerHTML = `
    <header class="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <p class="text-[11px] font-bold uppercase tracking-[0.16em] text-cyan-700">Business Detail</p>
        <h2 class="mt-1 font-display text-3xl font-semibold">${escapeHtml(profile.company_name || "Unnamed Company")}</h2>
        <p class="mt-1 text-slate-500">${escapeHtml(profile.business_address || "No business address")}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full px-3 py-1 text-xs font-bold ${healthClass(health.tier)}">Health ${Number(health.score || 0)} - ${tierLabel(health.tier)}</span>
        <button id="refreshInsightBtn" class="rounded-xl bg-gradient-to-r from-cyan-700 to-teal-700 px-4 py-2 text-sm font-semibold text-white hover:from-cyan-600 hover:to-teal-600 disabled:cursor-not-allowed disabled:opacity-50" ${state.refreshing ? "disabled" : ""}>
          ${state.refreshing ? "Refreshing..." : "Re-run AI Summary"}
        </button>
      </div>
    </header>

    <section class="grid gap-3 lg:grid-cols-2">
      <article class="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 class="font-display text-base font-semibold">Company Basics</h3>
        <dl class="mt-3 grid gap-3 sm:grid-cols-2">
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Contact</dt><dd class="mt-1 text-sm font-semibold">${escapeHtml(contactName)}</dd></div>
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Email</dt><dd class="mt-1 text-sm font-semibold">${escapeHtml(profile.email || "Unknown")}</dd></div>
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Phone</dt><dd class="mt-1 text-sm font-semibold">${escapeHtml(profile.phone || "Unknown")}</dd></div>
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Card on File</dt><dd class="mt-1 text-sm font-semibold">${customer.payment_on_file ? "Yes" : "No"}</dd></div>
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Profile Updated</dt><dd class="mt-1 text-sm font-semibold">${escapeHtml(fmtDate(profile.updated_at))}</dd></div>
          <div><dt class="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Insight Generated</dt><dd class="mt-1 text-sm font-semibold">${escapeHtml(fmtDate(insight.generated_at))}</dd></div>
        </dl>
        ${
          customer.payment_on_file
            ? ""
            : `<p class="mt-3 rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-800">No card on file. Revenue risk and booking friction are elevated.</p>`
        }
      </article>

      <article class="rounded-2xl border border-slate-200 bg-white p-4">
        <h3 class="font-display text-base font-semibold">Health Breakdown</h3>
        <div class="mt-3 flex items-center gap-3">
          <div class="grid size-16 place-items-center rounded-full text-lg font-bold ${healthClass(health.tier)}">${Number(health.score || 0)}</div>
          <div>
            <p class="text-sm text-slate-600">${health.action_required ? "Action required" : "No urgent action required"}</p>
            <p class="text-sm text-slate-600">Tier: ${tierLabel(health.tier)}</p>
          </div>
        </div>
        <ul class="mt-3 list-inside list-disc space-y-1 text-sm text-slate-600">
          ${(health.flags || []).map((flag) => `<li>${escapeHtml(flag.replaceAll("_", " "))}</li>`).join("") || "<li>No health flags.</li>"}
        </ul>
      </article>
    </section>

    <section class="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Total bookings</p><h4 class="mt-2 font-display text-2xl font-semibold">${Number(metrics.bookings_total || 0)}</h4></article>
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Bookings (90d)</p><h4 class="mt-2 font-display text-2xl font-semibold">${Number(metrics.bookings_last_90_days || 0)}</h4></article>
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Days since last booking</p><h4 class="mt-2 font-display text-2xl font-semibold">${metrics.days_since_last_booking ?? "-"}</h4></article>
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Booking velocity / month</p><h4 class="mt-2 font-display text-2xl font-semibold">${Number(metrics.bookings_per_month || 0).toFixed(1)}</h4></article>
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Total revenue (est.)</p><h4 class="mt-2 font-display text-2xl font-semibold">${fmtMoney(metrics.total_revenue_collected_estimate)}</h4></article>
      <article class="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4"><p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Average job value</p><h4 class="mt-2 font-display text-2xl font-semibold">${fmtMoney(metrics.average_job_value_estimate)}</h4></article>
    </section>

    <section class="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h3 class="font-display text-base font-semibold">AI Company Snapshot</h3>
      ${
        llm.status === "ok"
          ? `
            <p class="mt-3 text-sm"><strong>Overview:</strong> ${escapeHtml(llm.company_overview || "Unknown")}</p>
            <p class="mt-2 text-sm"><strong>Business model:</strong> ${escapeHtml(llm.business_model_summary || "Unknown")}</p>
            <p class="mt-2 text-sm"><strong>Momentum:</strong> ${escapeHtml(llm.booking_momentum || "Unknown")}</p>
            <p class="mt-2 text-sm"><strong>Decision maker profile:</strong> ${escapeHtml(llm.decision_maker_profile || "Unknown")}</p>
            <p class="mt-2 text-sm"><strong>How GALC fits:</strong> ${escapeHtml(llm.how_galc_can_fit || "Unknown")}</p>
            ${
              Array.isArray(llm.related_companies_list) && llm.related_companies_list.length
                ? `
                  <div class="mt-2">
                    <p class="text-sm"><strong>Related companies:</strong></p>
                    <ul class="mt-1 list-inside list-disc space-y-1 text-sm text-slate-700">
                      ${llm.related_companies_list.slice(0, 5).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
                    </ul>
                  </div>
                `
                : ""
            }
            <div class="mt-3 grid gap-3 md:grid-cols-3">
              <div>
                <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Key Insights</p>
                <ul class="mt-1 list-inside list-disc space-y-1 text-sm text-slate-700">
                  ${
                    (Array.isArray(llm.operational_insights) ? llm.operational_insights.slice(0, 4) : [])
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join("") || "<li>No strong operational signal yet.</li>"
                  }
                </ul>
              </div>
              <div>
                <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Risks</p>
                <ul class="mt-1 list-inside list-disc space-y-1 text-sm text-slate-700">
                  ${
                    (Array.isArray(llm.risks) ? llm.risks.slice(0, 4) : [])
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join("") || "<li>No major risk flagged from available data.</li>"
                  }
                </ul>
              </div>
              <div>
                <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">Opportunities</p>
                <ul class="mt-1 list-inside list-disc space-y-1 text-sm text-slate-700">
                  ${
                    (Array.isArray(llm.opportunities) ? llm.opportunities.slice(0, 4) : [])
                      .map((item) => `<li>${escapeHtml(item)}</li>`)
                      .join("") || "<li>No clear expansion opportunity detected yet.</li>"
                  }
                </ul>
              </div>
            </div>
            <div class="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">External Evidence</p>
              <ul class="mt-2 space-y-1.5 text-sm text-slate-700">
                ${
                  (Array.isArray(llm.evidence) ? llm.evidence.slice(0, 5) : [])
                    .map((item) => {
                      const title = escapeHtml(item?.title || item?.source || "Reference");
                      const source = escapeHtml(item?.source || "source");
                      const why = escapeHtml(item?.why_it_matters || item?.snippet || "");
                      const url = escapeHtml(item?.url || "#");
                      return `<li><a href="${url}" target="_blank" rel="noopener noreferrer" class="font-semibold text-cyan-800 hover:underline">[${source}] ${title}</a>${why ? `<span class="text-slate-600"> - ${why}</span>` : ""}</li>`;
                    })
                    .join("") || "<li>No external references found.</li>"
                }
              </ul>
            </div>
            <p class="mt-3 text-xs text-slate-500">Model: ${escapeHtml(llm.model || "Unknown")} - Confidence: ${escapeHtml(llm.confidence || "unknown")}</p>
          `
          : `
            <p class="mt-3 text-sm text-slate-600">${escapeHtml(llm.summary || "AI summary unavailable.")}</p>
            ${
              Array.isArray(llm.evidence) && llm.evidence.length
                ? `
                  <div class="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p class="text-xs font-semibold uppercase tracking-wide text-slate-500">External Evidence</p>
                    <ul class="mt-2 space-y-1.5 text-sm text-slate-700">
                      ${llm.evidence
                        .slice(0, 5)
                        .map((item) => {
                          const title = escapeHtml(item?.title || item?.source || "Reference");
                          const source = escapeHtml(item?.source || "source");
                          const why = escapeHtml(item?.why_it_matters || item?.snippet || "");
                          const url = escapeHtml(item?.url || "#");
                          return `<li><a href="${url}" target="_blank" rel="noopener noreferrer" class="font-semibold text-cyan-800 hover:underline">[${source}] ${title}</a>${why ? `<span class="text-slate-600"> - ${why}</span>` : ""}</li>`;
                        })
                        .join("")}
                    </ul>
                  </div>
                `
                : ""
            }
          `
      }
    </section>

    <section class="mt-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div class="flex items-center justify-between">
        <h3 class="font-display text-base font-semibold">Next Steps</h3>
        <span class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">Top 3 only</span>
      </div>
      <ul class="mt-3 space-y-2">
        ${
          nextSteps.length
            ? nextSteps
                .map(
                  (step) => `
                    <li class="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <h4 class="font-display text-sm font-semibold">${escapeHtml(step.title)}</h4>
                      <p class="mt-1 text-sm text-slate-600">${escapeHtml(step.reason)}</p>
                      <span class="mt-2 inline-flex rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">${escapeHtml(step.priority)}</span>
                    </li>
                  `
                )
                .join("")
            : `<li class="rounded-xl border border-slate-200 bg-slate-50 p-3"><h4 class="font-display text-sm font-semibold">No recommendations yet</h4><p class="mt-1 text-sm text-slate-600">Generate insights or refresh the summary.</p></li>`
        }
      </ul>
    </section>
  `;

  const refreshBtn = document.querySelector("#refreshInsightBtn");
  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => refreshSelectedInsight());
  }
}

function render() {
  if (VIEW_MODE === "heatmap") {
    renderHeatMap();
  } else {
    renderListSummary();
    renderBusinessList();
    renderDetail();
  }

  if (refs.loadMoreBtn) {
    refs.loadMoreBtn.disabled = !state.nextPageToken || state.listLoading || state.hydratingList;
    refs.loadMoreBtn.textContent = state.nextPageToken
      ? state.listLoading || state.hydratingList
        ? "Loading..."
        : "Load More Scan Window"
      : "End of Scan Window";
  }

  if (refs.applyFiltersBtn) refs.applyFiltersBtn.disabled = state.listLoading || state.hydratingList;
  if (refs.reloadListBtn) refs.reloadListBtn.disabled = state.listLoading || state.hydratingList;
}

async function hydrateBusinessInsights(items) {
  const ids = [...new Set(items.map((item) => item?.id).filter(Boolean))];
  if (!ids.length) return;

  state.hydratingList = true;
  state.hydrationDone = 0;
  state.hydrationTotal = ids.length;
  render();

  const queue = [...ids];
  const workers = Array.from({
    length: Math.max(1, Math.min(INSIGHT_HYDRATE_CONCURRENCY, queue.length)),
  }).map(async () => {
    while (queue.length) {
      const id = queue.shift();
      if (!id) continue;

      try {
        if (insightCache.has(id)) {
          mergeInsightIntoList(insightCache.get(id));
        } else {
          const payload = await api(`/v1/businesses/${encodeURIComponent(id)}/insights`);
          if (payload.insights) mergeInsightIntoList(payload.insights);
        }
      } catch (err) {
        // Do not fail the entire list render when one insight fails.
      } finally {
        state.hydrationDone += 1;
        render();
      }
    }
  });

  await Promise.all(workers);
  state.hydratingList = false;
  state.hydrationDone = 0;
  state.hydrationTotal = 0;
}

async function ensureSelectedVisible() {
  const visibleBusinesses = getVisibleBusinesses();
  if (!visibleBusinesses.length) {
    state.selectedId = "";
    state.selectedInsight = null;
    return;
  }

  const selectedIsVisible = visibleBusinesses.some((business) => business.id === state.selectedId);
  if (!state.selectedId || !selectedIsVisible) {
    state.selectedId = visibleBusinesses[0].id;
    state.selectedInsight = insightCache.get(state.selectedId) || null;
  }

  if (state.selectedId && (!state.selectedInsight || state.selectedInsight.customer?.id !== state.selectedId)) {
    if (insightCache.has(state.selectedId)) {
      state.selectedInsight = insightCache.get(state.selectedId);
    } else {
      await fetchBusinessInsight(state.selectedId);
    }
  }
}

async function applyPendingCustomerSelection() {
  if (VIEW_MODE !== "dashboard" || !state.pendingCustomerId) return;
  const customerId = state.pendingCustomerId;
  state.pendingCustomerId = "";

  const existing = state.businesses.find((business) => business.id === customerId);
  if (existing) {
    state.selectedId = customerId;
    state.selectedInsight = insightCache.get(customerId) || null;
    if (!state.selectedInsight) {
      await fetchBusinessInsight(customerId);
    } else {
      render();
    }
  } else {
    try {
      const payload = await api(`/v1/businesses/${encodeURIComponent(customerId)}/insights`);
      if (payload.insights) {
        const insight = payload.insights;
        mergeInsightIntoList(insight);
        if (!state.businesses.find((business) => business.id === customerId)) {
          state.businesses.unshift(buildBusinessFromInsight(insight));
        }
        state.selectedId = customerId;
        state.selectedInsight = insight;
      }
    } catch (err) {
      // Ignore deep-link failures and keep default selection.
    } finally {
      render();
    }
  }

  window.history.replaceState({}, "", DASHBOARD_URL);
}

async function fetchBusinesses({ append = false } = {}) {
  state.listLoading = true;
  state.listError = "";
  render();

  try {
    const pageToken = append ? state.nextPageToken : "";
    const payload = await api(buildListQuery({ pageToken }));
    const items = Array.isArray(payload.items) ? payload.items : [];

    state.businesses = append ? dedupeById([...state.businesses, ...items]) : items;
    state.nextPageToken = payload.next_page_token || "";

    await hydrateBusinessInsights(items);
    if (VIEW_MODE === "dashboard") {
      await ensureSelectedVisible();
    }
  } catch (err) {
    state.listError = err.message || "Failed to load businesses.";
  } finally {
    state.listLoading = false;
    render();
  }
}

async function fetchBusinessInsight(customerId, { forceRefresh = false } = {}) {
  if (!customerId) return;
  state.detailLoading = true;
  state.detailError = "";
  render();

  try {
    const suffix = forceRefresh ? "?forceRefresh=true" : "";
    const payload = await api(`/v1/businesses/${encodeURIComponent(customerId)}/insights${suffix}`);
    state.selectedInsight = payload.insights || null;
    if (payload.insights) mergeInsightIntoList(payload.insights);
  } catch (err) {
    state.detailError = err.message || "Failed to load insight.";
  } finally {
    state.detailLoading = false;
    render();
  }
}

async function refreshSelectedInsight() {
  if (!state.selectedId) return;
  state.refreshing = true;
  state.detailError = "";
  render();

  try {
    const payload = await api(`/v1/businesses/${encodeURIComponent(state.selectedId)}/insights/refresh`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    state.selectedInsight = payload.insights || null;
    if (payload.insights) mergeInsightIntoList(payload.insights);
  } catch (err) {
    state.detailError = err.message || "Refresh failed.";
  } finally {
    state.refreshing = false;
    render();
  }
}

function bindEvents() {
  if (refs.applyFiltersBtn) {
    refs.applyFiltersBtn.addEventListener("click", async () => {
      readControlsIntoState();
      state.geoFilter = "";
      await fetchBusinesses({ append: false });
    });
  }

  if (refs.resetFiltersBtn) {
    refs.resetFiltersBtn.addEventListener("click", async () => {
      state.query = {
        ...state.query,
        search: "",
        rankBy: "health_score",
        rankOrder: "desc",
        paymentFilter: "all",
        actionRequiredOnly: false,
      };
      state.geoFilter = "";
      syncControlsFromState();
      await fetchBusinesses({ append: false });
    });
  }

  if (refs.reloadListBtn) {
    refs.reloadListBtn.addEventListener("click", async () => {
      state.geoFilter = "";
      await fetchBusinesses({ append: false });
    });
  }

  if (refs.loadMoreBtn) {
    refs.loadMoreBtn.addEventListener("click", async () => {
      if (!state.nextPageToken) return;
      await fetchBusinesses({ append: true });
    });
  }

  if (refs.businessList) {
    refs.businessList.addEventListener("click", async (event) => {
      const button = event.target.closest(".business-item");
      if (!button) return;
      const id = button.dataset.id;
      if (!id || id === state.selectedId) return;
      state.selectedId = id;
      state.selectedInsight = insightCache.get(id) || null;
      if (!state.selectedInsight) await fetchBusinessInsight(id);
      else render();
    });
  }

  if (refs.searchInput) {
    refs.searchInput.addEventListener("keydown", async (event) => {
      if (event.key !== "Enter") return;
      readControlsIntoState();
      state.geoFilter = "";
      await fetchBusinesses({ append: false });
    });
  }
}

async function init() {
  if (VIEW_MODE === "heatmap") {
    await ensureUsMapSvgLoaded();
  }
  syncControlsFromState();
  bindEvents();
  render();
  await fetchBusinesses({ append: false });
  await applyPendingCustomerSelection();
}

init();
