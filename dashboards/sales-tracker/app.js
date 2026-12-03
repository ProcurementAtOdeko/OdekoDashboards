/* Sales Tracker warehouse page. Loaded by the generic stub at
   dashboards/sales-tracker/<WAREHOUSE>/index.html — the warehouse code is
   the folder name. Data lives at ../data/<WAREHOUSE>.json. */

const WAREHOUSE = decodeURIComponent(
  location.pathname.replace(/\/+$/, "").split("/").pop()
).toUpperCase();

document.title = `Odeko · ${WAREHOUSE} Sales Tracker`;
document.body.innerHTML = `
<header>
  <div class="brand">
    <img class="logo" src="../../_shared/odeko-logo.png" alt="Odeko" width="40" height="40" />
    <div>
      <h1 id="page-title">${WAREHOUSE} — Sales Tracker (Trailing 90 Days)</h1>
      <div class="sub" id="meta">Loading…</div>
    </div>
  </div>
</header>

<main>
  <div id="stale-banner" hidden></div>
  <section class="kpis" id="kpis"></section>

  <section class="charts">
    <div class="card chart full">
      <h3 id="title-weekly">Units Sold by Week</h3>
      <div class="body"><canvas id="chart-weekly"></canvas></div>
    </div>
    <div class="card tall">
      <h3 id="title-items">Top 10 Items — Units Sold</h3>
      <div class="body"><canvas id="chart-items"></canvas></div>
    </div>
    <div class="card tall">
      <h3 id="title-customers">Top 10 Customers — Units Sold</h3>
      <div class="body"><canvas id="chart-customers"></canvas></div>
    </div>
  </section>

  <section class="card">
    <div class="tabs" id="tabs">
      <button data-tab="items" class="active">Items</button>
      <button data-tab="customers">Customers</button>
      <button data-tab="parents">Parent Cos</button>
      <button data-tab="brands" id="tab-brands" hidden>Brands</button>
      <button data-tab="placements">New Placements</button>
      <button data-tab="businessLines" id="tab-bl" hidden>Business Lines</button>
    </div>
    <div class="toolbar">
      <input id="search" type="search" placeholder="Search…" />
      <span class="count" id="table-count"></span>
      <span class="count muted" id="table-hint">Click a row to see its breakdown</span>
      <button id="dl-csv" class="dl-csv" type="button" title="Download the current view as CSV">⬇ CSV</button>
    </div>
    <div style="overflow-x:auto">
      <table id="grid">
        <thead id="grid-head"></thead>
        <tbody id="grid-body"></tbody>
      </table>
    </div>
  </section>
</main>`;

const fmtInt = (n) => n == null ? "—" : n.toLocaleString(undefined, { maximumFractionDigits: 0 });
const fmt = (n) =>
  n == null ? "—" :
  Math.abs(n) >= 1000 ? n.toLocaleString(undefined, { maximumFractionDigits: 0 })
                      : n.toLocaleString(undefined, { maximumFractionDigits: 1 });
const fmtDate = (s) => s == null ? "—" : s;
const fmtMoney = (n) => n == null ? "—" :
  "$" + Math.round(n).toLocaleString(undefined, { maximumFractionDigits: 0 });

const PALETTE = {
  ink: "#40180B", muted: "#8A7B6A", line: "#E6DFCC",
  green: "#1F7A33", amber: "#B5660A", red: "#B42318", yellow: "#FFD100", neutral: "#A89684",
};

let DATA = null;
let tab = "items";
let sortKey = "units";
let sortDir = "desc";
let filterText = "";
let expanded = new Set();

const TABS = {
  items: {
    columns: [
      { key: "name", label: "Item" },
      { key: "brand", label: "Brand", hideSm: true },
      { key: "units", label: "Units Sold", num: true },
      { key: "revenue", label: "Revenue", num: true, needsRev: true },
      { key: "localShare", label: "Local / Ecomm", num: true, needsBL: true },
      { key: "trendDelta", label: "Trend (4w)", num: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "customers", label: "Customers", num: true, hideSm: true },
      { key: "newLocations", label: "New Locs (14d)", num: true },
      { key: "firstOrder", label: "First Order", hideSm: true },
      { key: "lastOrder", label: "Last Order", hideSm: true },
    ],
    defaultSort: "units",
    defaultSortRev: "revenue",
  },
  customers: {
    columns: [
      { key: "name", label: "Customer" },
      { key: "businessLine", label: "Business Line", needsBL: true },
      { key: "units", label: "Units Sold", num: true },
      { key: "revenue", label: "Revenue", num: true, needsRev: true },
      { key: "share", label: "% of WH Sales", labelRev: "% of Units", num: true },
      { key: "revShare", label: "% of WH Rev", num: true, needsRev: true },
      { key: "trendDelta", label: "Trend (4w)", num: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "items", label: "SKUs", num: true, hideSm: true },
      { key: "firstOrder", label: "First Order", hideSm: true },
      { key: "lastOrder", label: "Last Order", hideSm: true },
    ],
    defaultSort: "units",
    defaultSortRev: "revenue",
  },
  parents: {
    columns: [
      { key: "name", label: "Parent Company" },
      { key: "locations", label: "Locations", num: true },
      { key: "businessLine", label: "Business Line", needsBL: true },
      { key: "units", label: "Units Sold", num: true },
      { key: "revenue", label: "Revenue", num: true, needsRev: true },
      { key: "share", label: "% of WH Sales", labelRev: "% of Units", num: true },
      { key: "revShare", label: "% of WH Rev", num: true, needsRev: true },
      { key: "trendDelta", label: "Trend (4w)", num: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "items", label: "SKUs", num: true, hideSm: true },
      { key: "firstOrder", label: "First Order", hideSm: true },
      { key: "lastOrder", label: "Last Order", hideSm: true },
    ],
    defaultSort: "units",
    defaultSortRev: "revenue",
  },
  brands: {
    columns: [
      { key: "name", label: "Brand" },
      { key: "units", label: "Units Sold", num: true },
      { key: "revenue", label: "Revenue", num: true, needsRev: true },
      { key: "share", label: "% of WH Sales", labelRev: "% of Units", num: true },
      { key: "revShare", label: "% of WH Rev", num: true, needsRev: true },
      { key: "localShare", label: "Local / Ecomm", num: true, needsBL: true },
      { key: "trendDelta", label: "Trend (4w)", num: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "customers", label: "Customers", num: true },
      { key: "items", label: "SKUs", num: true, hideSm: true },
      { key: "firstOrder", label: "First Order", hideSm: true },
      { key: "lastOrder", label: "Last Order", hideSm: true },
    ],
    defaultSort: "units",
    defaultSortRev: "revenue",
  },
  businessLines: {
    columns: [
      { key: "name", label: "Business Line" },
      { key: "category", label: "Type", hideSm: true },
      { key: "units", label: "Units Sold", num: true },
      { key: "revenue", label: "Revenue", num: true, needsRev: true },
      { key: "share", label: "% of Units", num: true },
      { key: "revShare", label: "% of Rev", num: true, needsRev: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "customers", label: "Customers", num: true },
      { key: "items", label: "SKUs", num: true, hideSm: true },
    ],
    defaultSort: "units",
    defaultSortRev: "revenue",
  },
  placements: {
    columns: [
      { key: "customerName", label: "Customer" },
      { key: "itemName", label: "Item" },
      { key: "minDate", label: "First Order" },
      { key: "units", label: "Units Since", num: true },
      { key: "rev", label: "Revenue Since", num: true, needsRev: true },
      { key: "lines", label: "Order Lines", num: true, hideSm: true },
      { key: "lastOrder", label: "Last Order", hideSm: true },
    ],
    defaultSort: "minDate",
    defaultSortRev: "rev",
  },
};

async function init() {
  const dataRes = await fetch(`../data/${WAREHOUSE}.json`, { cache: "no-store" });
  if (!dataRes.ok) {
    document.getElementById("meta").textContent = `No data available for ${WAREHOUSE}.`;
    return;
  }
  DATA = await dataRes.json();
  DATA.placements = DATA.pairs
    .filter(p => p.new)
    .map(p => ({
      ...p,
      customerName: DATA.customers[p.c].name,
      customerUuid: DATA.customers[p.c].uuid,
      itemName: DATA.items[p.i].name,
      itemUuid: DATA.items[p.i].uuid,
      brand: DATA.items[p.i].brand,
    }));
  buildParents();
  // Share of the warehouse's total units, for customers and brands.
  const whUnits = DATA.summary.totalUnits || 1;
  const whRev = DATA.summary.totalRevenue || 0;
  const addShares = (r) => {
    r.share = r.units / whUnits;
    if (whRev) r.revShare = (r.revenue || 0) / whRev;
  };
  DATA.customers.forEach(addShares);
  DATA.items.forEach(addShares);
  DATA.parents.forEach(addShares);
  if (DATA.brands && DATA.brands.length) {
    // Brands are keyed by name in the build, but expanding a row, the CSV
    // button and the expanded-set all key on uuid, so give each a synthetic
    // one. uuidOf() rejects it, so it never reaches a CSV's UUID column.
    DATA.brands.forEach(b => { b.uuid = "b:" + b.name; addShares(b); });
    document.getElementById("tab-brands").hidden = false;
  }
  if (hasBL()) {
    const splitShare = (r) => {
      const t = (r.localUnits || 0) + (r.ecommUnits || 0);
      r.localShare = t ? r.localUnits / t : null;
    };
    DATA.items.forEach(splitShare);
    (DATA.brands || []).forEach(splitShare);
    const total = DATA.businessLines.reduce((s, b) => s + b.units, 0) || 1;
    const totalRev = DATA.businessLines.reduce((s, b) => s + (b.revenue || 0), 0);
    DATA.businessLines.forEach(b => {
      b.share = b.units / total;
      if (totalRev) b.revShare = (b.revenue || 0) / totalRev;
    });
    document.getElementById("tab-bl").hidden = false;
  }
  document.getElementById("meta").textContent =
    `Updated ${new Date(DATA.generatedAt).toLocaleString()} · ${DATA.dateRange.start} → ${DATA.dateRange.end}`;
  renderStaleBanner();
  sortKey = defaultSortFor(tab);
  sortDir = "desc";
  renderKpis();
  renderTable();
  try { renderCharts(); } catch (e) { console.error("Charts failed to render:", e); }
}

const hasBL = () => !!(DATA && DATA.businessLines && DATA.businessLines.length);
// Revenue comes from the export's optional "SO Amount" column, so a market
// only shows dollars once its Looker export carries it.
const hasRev = () => !!(DATA && DATA.hasRevenue);

// Dollars are the headline once a market's export carries them, so every tab
// opens sorted by revenue and falls back to its units default until then.
const defaultSortFor = (t) =>
  (hasRev() && TABS[t].defaultSortRev) || TABS[t].defaultSort;
// Biggest spender / biggest line first inside drill-downs, on the same basis.
const byValueDesc = (a, b) => hasRev() ? (b.rev || 0) - (a.rev || 0) : b.units - a.units;

// Wholesale accounts are named "<Parent Company> : <Location>", so the prefix
// is the chain. Accounts without that separator are standalone (in practice
// nearly all ecommerce consumers); they group under their own name and then
// drop out, since the tab keeps only parents with more than one location.
// ISO date that a pair's first order must be on or after to count as a new
// location, mirroring the build: dateRange.end minus newLocationDays.
// ISO date a first order must be on or after to count as a new placement,
// mirroring the build: dateRange.end minus newPlacementDays.
function newPlacementCutoff() {
  const end = DATA.dateRange && DATA.dateRange.end;
  const days = DATA.newPlacementDays;
  if (!end || !days) return null;
  const d = new Date(end + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function newLocationCutoff() {
  const end = DATA.dateRange && DATA.dateRange.end;
  const days = DATA.newLocationDays;
  if (!end || !days) return null;
  const d = new Date(end + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function parentNameOf(customerName) {
  const i = customerName.indexOf(" : ");
  return (i === -1 ? customerName : customerName.slice(0, i)).trim() || customerName;
}

// Rolls customers up to parent companies, and their pairs up to one row per
// parent x item, so the tab and its drill-down mirror the Customers tab.
// Derived here rather than in the build so every market gets it immediately,
// including ones carrying data forward from an unavailable export.
function buildParents() {
  const byName = new Map();
  const parentOfCustomer = new Int32Array(DATA.customers.length);
  const weeks = (DATA.trendWeeks || []).length;

  DATA.customers.forEach((c, ci) => {
    const name = parentNameOf(c.name);
    let p = byName.get(name);
    if (!p) {
      p = {
        uuid: "p:" + name, name, units: 0, revenue: 0, lines: 0, locations: 0,
        items: 0, enterprise: false, businessLine: null, firstOrder: null,
        lastOrder: null, trend: new Array(weeks).fill(0), _blUnits: new Map(),
        _idx: byName.size,
      };
      byName.set(name, p);
    }
    parentOfCustomer[ci] = p._idx;
    p.units += c.units;
    p.revenue += c.revenue || 0;
    p.lines += c.lines;
    p.locations += 1;
    if (c.enterprise) p.enterprise = true;
    if (c.businessLine) p._blUnits.set(c.businessLine, (p._blUnits.get(c.businessLine) || 0) + c.units);
    if (c.firstOrder && (p.firstOrder === null || c.firstOrder < p.firstOrder)) p.firstOrder = c.firstOrder;
    if (c.lastOrder && (p.lastOrder === null || c.lastOrder > p.lastOrder)) p.lastOrder = c.lastOrder;
    for (let w = 0; w < weeks; w++) p.trend[w] += (c.trend && c.trend[w]) || 0;
  });

  const parents = [...byName.values()];
  // One row per parent x item, summing the member locations' pairs. newLocs
  // counts how many of those locations first ordered the item inside the
  // same window the Items tab's "New Locs" column uses.
  const locCutoff = newLocationCutoff();
  const pairsByParent = parents.map(() => new Map());
  for (const pr of DATA.pairs) {
    const pi = parentOfCustomer[pr.c];
    const m = pairsByParent[pi];
    let agg = m.get(pr.i);
    if (!agg) { agg = { c: pi, i: pr.i, units: 0, rev: 0, lines: 0, minDate: null, lastOrder: null, new: false, newLocs: 0 }; m.set(pr.i, agg); }
    agg.units += pr.units;
    agg.rev += pr.rev || 0;
    agg.lines += pr.lines;
    if (pr.new) agg.new = true;
    if (pr.minDate && locCutoff && pr.minDate >= locCutoff) agg.newLocs += 1;
    if (pr.minDate && (agg.minDate === null || pr.minDate < agg.minDate)) agg.minDate = pr.minDate;
    if (pr.lastOrder && (agg.lastOrder === null || pr.lastOrder > agg.lastOrder)) agg.lastOrder = pr.lastOrder;
  }

  parents.forEach((p, i) => {
    const rows = [...pairsByParent[i].values()].sort(byValueDesc);
    p.items = rows.length;
    p.units = Math.round(p.units * 10) / 10;
    p.revenue = Math.round(p.revenue * 100) / 100;
    // Dominant business line by units, matching how a customer row reads.
    let best = null, bestUnits = -1;
    for (const [bl, u] of p._blUnits) if (u > bestUnits) { best = bl; bestUnits = u; }
    p.businessLine = best;
    delete p._blUnits;
    Object.assign(p, trendFields(p.trend));
    pairsByParent[i] = rows;
  });

  // Only chains are interesting here: a single-location "parent" is just the
  // customer again, and in big markets those are overwhelmingly ecommerce
  // consumers. parentPairs stays unfiltered so _idx still indexes into it.
  DATA.parents = parents.filter(p => p.locations > 1);
  DATA.parentPairs = pairsByParent;
}

// Same comparison the build uses for item/customer trends: mean of the first
// half of the window against the mean of the last half.
function trendFields(series) {
  const t = series.map(v => Math.round(v * 10) / 10);
  if (t.length < 2) return { trend: t, trendDelta: 0, trendDir: "flat" };
  const half = Math.floor(t.length / 2);
  const first = t.slice(0, half).reduce((a, b) => a + b, 0) / half;
  const last = t.slice(-half).reduce((a, b) => a + b, 0) / half;
  const delta = last - first;
  const eps = Math.max(0.5, 0.05 * Math.max(first, 1));
  return {
    trend: t,
    trendDelta: Math.round(delta * 10) / 10,
    trendDir: delta > eps ? "up" : delta < -eps ? "down" : "flat",
  };
}
// Columns gated on optional source data, with labels that disambiguate the
// units-based share once dollars sit beside it.
const activeColumns = (spec) => spec.columns
  .filter(c => (!c.needsBL || hasBL()) && (!c.needsRev || hasRev()))
  .map(c => (c.labelRev && hasRev()) ? { ...c, label: c.labelRev } : c);

const BL_COLOR = { local: "#1F7A33", ecomm: "#B5660A", other: "#A89684" };

function splitBar(r) {
  const local = r.localUnits || 0, ecomm = r.ecommUnits || 0, t = local + ecomm;
  if (!t) return '<span class="muted">—</span>';
  const pct = Math.round((local / t) * 100);
  const title = `Local ${fmt(local)} · Ecomm ${fmt(ecomm)}`;
  return `<span class="split" title="${title}">` +
    `<span class="split-bar"><span style="width:${pct}%;background:${BL_COLOR.local}"></span>` +
    `<span style="width:${100 - pct}%;background:${BL_COLOR.ecomm}"></span></span>` +
    `<span class="split-pct">${pct}% loc</span></span>`;
}

function blDot(cat) {
  return `<span class="bl-dot" style="background:${BL_COLOR[cat] || BL_COLOR.other}"></span>`;
}

// The build carries a market's last good data forward when its export can't
// be read, which keeps the page up but makes a days-long outage look normal.
// Say so on the page once the newest sale is older than the export's own
// cadence would explain.
const STALE_AFTER_DAYS = 3;

function renderStaleBanner() {
  const el = document.getElementById("stale-banner");
  const end = DATA.dateRange && DATA.dateRange.end;
  if (!end) { el.hidden = true; return; }
  const days = Math.floor(
    (Date.now() - new Date(end + "T00:00:00Z").getTime()) / 86400000
  );
  if (days <= STALE_AFTER_DAYS) { el.hidden = true; return; }
  el.hidden = false;
  el.className = "stale-banner";
  el.innerHTML =
    `<strong>Data may be out of date.</strong> The most recent sale here is ` +
    `${escapeHtml(end)}, ${fmtInt(days)} days ago — the source export has not ` +
    `refreshed since. Figures below are the last good snapshot, not today's.`;
}

function renderKpis() {
  const s = DATA.summary;
  const kpis = [
    { label: "Units Sold (90d)", value: fmt(s.totalUnits), cls: "accent" },
    ...(hasRev() ? [{ label: "Revenue (90d)", value: fmtMoney(s.totalRevenue), cls: "accent" }] : []),
    { label: "Order Lines", value: fmtInt(s.orderLines), cls: "" },
    { label: "Active Customers", value: fmtInt(s.customerCount), cls: "" },
    { label: "Active SKUs", value: fmtInt(s.itemCount), cls: "" },
    { label: `New Placements (${DATA.newPlacementDays}d)`, value: fmtInt(s.newPlacements), cls: "green" },
    { label: `New Customers (${DATA.newPlacementDays}d)`, value: fmtInt(s.newCustomers), cls: "green" },
    { label: `New Locations (${DATA.newLocationDays}d)`, value: fmtInt(s.newLocations), cls: "green" },
  ];
  document.getElementById("kpis").innerHTML = kpis.map(k =>
    `<div class="kpi ${k.cls}"><div class="label">${k.label}</div><div class="value">${k.value}</div></div>`
  ).join("");
}

function renderCharts() {
  Chart.defaults.color = PALETTE.muted;
  Chart.defaults.borderColor = PALETTE.line;
  Chart.defaults.font.family = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  const truncEnd = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
  const truncMid = (s, n) => s.length > n
    ? s.slice(0, Math.ceil((n - 1) / 2)) + "…" + s.slice(s.length - Math.floor((n - 1) / 2))
    : s;

  // Once a market carries dollars, the charts rank and plot by revenue.
  const money = hasRev();
  const metric = (r) => money ? (r.revenue || 0) : r.units;
  const axisLabel = money ? "Revenue" : "Units Sold";
  const fmtMetric = money ? fmtMoney : fmt;
  document.getElementById("title-weekly").textContent =
    money ? "Revenue by Week" : "Units Sold by Week";
  document.getElementById("title-items").textContent =
    money ? "Top 10 Items — Revenue" : "Top 10 Items — Units Sold";
  document.getElementById("title-customers").textContent =
    money ? "Top 10 Customers — Revenue" : "Top 10 Customers — Units Sold";

  const wk = DATA.weeklyTrend;
  new Chart(document.getElementById("chart-weekly"), {
    type: "bar",
    data: {
      labels: wk.map(w => w.weekStart),
      datasets: [{
        data: wk.map(w => metric(w)),
        backgroundColor: PALETTE.ink,
        borderRadius: 4,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: {
          title: (c) => `Week of ${c[0].label}`,
          label: (c) => `${fmt(wk[c.dataIndex].units)} units · ${fmtInt(wk[c.dataIndex].lines)} lines` +
            (money ? ` · ${fmtMoney(wk[c.dataIndex].revenue)}` : ""),
        } },
      },
      scales: {
        y: {
          beginAtZero: true, title: { display: true, text: axisLabel },
          ticks: money ? { callback: (v) => fmtMoney(v) } : {},
        },
      },
    },
  });

  const ti = [...DATA.items].sort((a, b) => metric(b) - metric(a)).slice(0, 10);
  new Chart(document.getElementById("chart-items"), {
    type: "bar",
    data: {
      labels: ti.map(i => i.name),
      datasets: [{ data: ti.map(i => metric(i)), backgroundColor: PALETTE.ink, borderRadius: 4 }],
    },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: {
          title: (c) => ti[c[0].dataIndex].name,
          label: (c) => `${fmt(ti[c.dataIndex].units)} units` +
            (money ? ` · ${fmtMoney(ti[c.dataIndex].revenue)}` : ""),
        } },
      },
      scales: {
        x: { beginAtZero: true, ticks: money ? { callback: (v) => fmtMetric(v) } : {} },
        y: { ticks: { font: { size: 11 }, callback: function (v) { return truncEnd(this.getLabelForValue(v), 28); } } },
      },
    },
  });

  const tc = [...DATA.customers].sort((a, b) => metric(b) - metric(a)).slice(0, 10);
  new Chart(document.getElementById("chart-customers"), {
    type: "bar",
    data: {
      labels: tc.map(c => c.name),
      datasets: [{ data: tc.map(c => metric(c)), backgroundColor: PALETTE.neutral, borderRadius: 4 }],
    },
    options: {
      indexAxis: "y",
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: {
          title: (c) => tc[c[0].dataIndex].name,
          label: (c) => `${fmt(tc[c.dataIndex].units)} units` +
            (money ? ` · ${fmtMoney(tc[c.dataIndex].revenue)}` : ""),
        } },
      },
      scales: {
        x: { beginAtZero: true, ticks: money ? { callback: (v) => fmtMetric(v) } : {} },
        y: { ticks: { font: { size: 11 }, callback: function (v) { return truncMid(this.getLabelForValue(v), 28); } } },
      },
    },
  });
}

function rowsForTab() {
  if (tab === "items") return DATA.items;
  if (tab === "customers") return DATA.customers;
  if (tab === "parents") return DATA.parents || [];
  if (tab === "brands") return DATA.brands || [];
  if (tab === "businessLines") return DATA.businessLines;
  return DATA.placements;
}

function searchableText(row) {
  if (tab === "placements") return `${row.customerName} ${row.itemName} ${row.brand || ""}`;
  if (tab === "businessLines") return `${row.name} ${row.category}`;
  if (tab === "brands") return row.name;
  if (tab === "parents") return `${row.name}${row.enterprise ? " enterprise" : ""}${row.businessLine ? " " + row.businessLine : ""}`;
  return `${row.name} ${row.brand || ""} ${row.uuid}${row.enterprise ? " enterprise" : ""}${row.businessLine ? " " + row.businessLine : ""}`;
}

const fmtPct = (v) => v == null ? "—" : (v >= 0.1 ? Math.round(v * 100) : (v * 100).toFixed(1)) + "%";

function filteredSortedRows() {
  const q = filterText.toLowerCase();
  const rows = rowsForTab().filter(r => !q || searchableText(r).toLowerCase().includes(q));
  return rows.slice().sort((a, b) => {
    const av = a[sortKey], bv = b[sortKey];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "string") return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av);
    return sortDir === "asc" ? av - bv : bv - av;
  });
}

function renderTable() {
  const spec = TABS[tab];
  const rows = filteredSortedRows();

  document.getElementById("table-count").textContent =
    `${fmtInt(rows.length)}${rows.length !== rowsForTab().length ? ` of ${fmtInt(rowsForTab().length)}` : ""} rows`;
  const hint = document.getElementById("table-hint");
  hint.style.display =
    tab === "items" || tab === "customers" || tab === "parents" || tab === "brands" ? "" : "none";
  hint.textContent = tab === "parents"
    ? "Chains with 2+ locations · click a row to see its breakdown"
    : "Click a row to see its breakdown";

  document.getElementById("grid-head").innerHTML = "<tr>" + activeColumns(spec).map(c =>
    `<th class="${c.num ? "num" : ""} ${c.hideSm ? "hide-sm" : ""} ${sortKey === c.key ? (sortDir === "asc" ? "sort-asc" : "sort-desc") : ""}" data-sort="${c.key}">${c.label}</th>`
  ).join("") + "</tr>";

  document.getElementById("grid-body").innerHTML = rows.map(r => renderRow(r, spec)).join("");

  document.querySelectorAll("#grid-head th").forEach(th => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (sortKey === key) sortDir = sortDir === "asc" ? "desc" : "asc";
      else { sortKey = key; sortDir = key === "name" || key === "customerName" || key === "itemName" ? "asc" : "desc"; }
      renderTable();
    });
  });

  document.querySelectorAll("#grid-body tr.row").forEach(tr => {
    tr.addEventListener("click", () => {
      const id = tr.dataset.id;
      if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
      renderTable();
    });
  });

  document.querySelectorAll("#grid-body .dl-detail").forEach(btn => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const r = rowsForTab().find(x => x.uuid === btn.dataset.id);
      if (r) exportDetailCsv(r);
    });
  });
}

function sparkline(r) {
  const pts = r.trend || [];
  if (pts.length < 2) return '<span class="muted">—</span>';
  const color = r.trendDir === "up" ? PALETTE.green : r.trendDir === "down" ? PALETTE.red : PALETTE.muted;
  const arrow = r.trendDir === "up" ? "▲" : r.trendDir === "down" ? "▼" : "–";
  const w = 64, h = 20, pad = 2;
  const max = Math.max(...pts), min = Math.min(...pts);
  const span = max - min || 1;
  const x = (i) => pad + i * ((w - 2 * pad) / (pts.length - 1));
  const y = (v) => h - pad - ((v - min) / span) * (h - 2 * pad);
  const poly = pts.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const last = pts.length - 1;
  const title = (DATA.trendWeeks || []).map((wk, i) => `w/o ${wk}: ${fmt(pts[i])}`).join(" · ");
  return `<span class="spark" title="${escapeHtml(title)}">` +
    `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="4 week trend ${r.trendDir}">` +
    `<polyline points="${poly}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>` +
    `<circle cx="${x(last).toFixed(1)}" cy="${y(pts[last]).toFixed(1)}" r="2.4" fill="${color}"/>` +
    `</svg><span class="spark-arrow" style="color:${color}">${arrow}</span></span>`;
}

function renderRow(r, spec) {
  if (tab === "placements") {
    return `<tr>
      <td>${escapeHtml(r.customerName)}</td>
      <td>${escapeHtml(r.itemName)}${r.brand ? `<div class="uuid">${escapeHtml(r.brand)}</div>` : ""}</td>
      <td>${fmtDate(r.minDate)}<span class="badge-new">New</span></td>
      <td class="num">${fmt(r.units)}</td>
      ${hasRev() ? `<td class="num">${fmtMoney(r.rev)}</td>` : ""}
      <td class="num hide-sm">${fmtInt(r.lines)}</td>
      <td class="hide-sm">${fmtDate(r.lastOrder)}</td>
    </tr>`;
  }

  if (tab === "businessLines") {
    return `<tr>
      <td>${blDot(r.category)}${escapeHtml(r.name)}</td>
      <td class="hide-sm" style="text-transform:capitalize">${escapeHtml(r.category)}</td>
      <td class="num">${fmt(r.units)}</td>
      ${hasRev() ? `<td class="num">${fmtMoney(r.revenue)}</td>` : ""}
      <td class="num">${Math.round(r.share * 100)}%</td>
      ${hasRev() ? `<td class="num share">${fmtPct(r.revShare)}</td>` : ""}
      <td class="num hide-sm">${fmtInt(r.lines)}</td>
      <td class="num">${fmtInt(r.customers)}</td>
      <td class="num hide-sm">${fmtInt(r.items)}</td>
    </tr>`;
  }

  if (tab === "brands") {
    return withDetail(r, spec, `<tr class="row" data-id="${escapeHtml(r.uuid)}">
      <td>${escapeHtml(r.name)}</td>
      <td class="num">${fmt(r.units)}</td>
      ${hasRev() ? `<td class="num">${fmtMoney(r.revenue)}</td>` : ""}
      <td class="num share">${fmtPct(r.share)}</td>
      ${hasRev() ? `<td class="num share">${fmtPct(r.revShare)}</td>` : ""}
      ${hasBL() ? `<td class="num">${splitBar(r)}</td>` : ""}
      <td class="num">${sparkline(r)}</td>
      <td class="num hide-sm">${fmtInt(r.lines)}</td>
      <td class="num">${fmtInt(r.customers)}</td>
      <td class="num hide-sm">${fmtInt(r.items)}</td>
      <td class="hide-sm">${fmtDate(r.firstOrder)}</td>
      <td class="hide-sm">${fmtDate(r.lastOrder)}</td>
    </tr>`);
  }

  if (tab === "parents") {
    return withDetail(r, spec, `<tr class="row" data-id="${escapeHtml(r.uuid)}">
      <td>${escapeHtml(r.name)}${r.enterprise ? '<span class="badge-ent">Ent</span>' : ""}</td>
      <td class="num${r.locations > 1 ? " multi-loc" : ""}">${fmtInt(r.locations)}</td>
      ${hasBL() ? `<td>${r.businessLine ? blDot(lineCategory(r.businessLine)) + escapeHtml(r.businessLine) : '<span class="muted">—</span>'}</td>` : ""}
      <td class="num">${fmt(r.units)}</td>
      ${hasRev() ? `<td class="num">${fmtMoney(r.revenue)}</td>` : ""}
      <td class="num share">${fmtPct(r.share)}</td>
      ${hasRev() ? `<td class="num share">${fmtPct(r.revShare)}</td>` : ""}
      <td class="num">${sparkline(r)}</td>
      <td class="num hide-sm">${fmtInt(r.lines)}</td>
      <td class="num hide-sm">${fmtInt(r.items)}</td>
      <td class="hide-sm">${fmtDate(r.firstOrder)}</td>
      <td class="hide-sm">${fmtDate(r.lastOrder)}</td>
    </tr>`);
  }

  const isItem = tab === "items";
  const main = isItem
    ? `<tr class="row" data-id="${r.uuid}">
        <td>${escapeHtml(r.name)}${/^[0-9a-f]{8}-/.test(r.uuid) ? `<div class="uuid">${r.uuid.slice(0, 8)}</div>` : ""}</td>
        <td class="hide-sm">${escapeHtml(r.brand || "")}</td>
        <td class="num">${fmt(r.units)}</td>
        ${hasRev() ? `<td class="num">${fmtMoney(r.revenue)}</td>` : ""}
        ${hasBL() ? `<td class="num">${splitBar(r)}</td>` : ""}
        <td class="num">${sparkline(r)}</td>
        <td class="num hide-sm">${fmtInt(r.lines)}</td>
        <td class="num hide-sm">${fmtInt(r.customers)}</td>
        <td class="num${r.newLocations ? " new-locs" : ""}">${fmtInt(r.newLocations)}</td>
        <td class="hide-sm">${fmtDate(r.firstOrder)}</td>
        <td class="hide-sm">${fmtDate(r.lastOrder)}</td>
      </tr>`
    : `<tr class="row" data-id="${r.uuid}">
        <td>${escapeHtml(r.name)}${r.enterprise ? '<span class="badge-ent">Ent</span>' : ""}${/^[0-9a-f]{8}-/.test(r.uuid) ? `<div class="uuid">${r.uuid.slice(0, 8)}</div>` : ""}</td>
        ${hasBL() ? `<td>${r.businessLine ? blDot(lineCategory(r.businessLine)) + escapeHtml(r.businessLine) : '<span class="muted">—</span>'}</td>` : ""}
        <td class="num">${fmt(r.units)}</td>
        ${hasRev() ? `<td class="num">${fmtMoney(r.revenue)}</td>` : ""}
        <td class="num share">${fmtPct(r.share)}</td>
        ${hasRev() ? `<td class="num share">${fmtPct(r.revShare)}</td>` : ""}
        <td class="num">${sparkline(r)}</td>
        <td class="num hide-sm">${fmtInt(r.lines)}</td>
        <td class="num hide-sm">${fmtInt(r.items)}</td>
        <td class="hide-sm">${fmtDate(r.firstOrder)}</td>
        <td class="hide-sm">${fmtDate(r.lastOrder)}</td>
      </tr>`;

  return withDetail(r, spec, main);
}

function withDetail(r, spec, main) {
  if (!expanded.has(r.uuid)) return main;
  return main + renderDetail(r, activeColumns(spec).length);
}

const LOCAL_LINES = new Set(["metrobi", "local distribution", "roadie", "pickup"]);
const ECOMM_LINES = new Set(["shipping", "odeko shipping", "parcel - bulk", "drop ship"]);
function lineCategory(name) {
  const k = (name || "").trim().toLowerCase();
  if (LOCAL_LINES.has(k)) return "local";
  if (ECOMM_LINES.has(k)) return "ecomm";
  return "other";
}

// Related pairs for an expanded item/customer row, each joined to the "other"
// entity. Shared by the detail render and its CSV export.
// Who buys a brand: every pair whose item carries it, rolled up per customer.
// Built on demand (one brand is open at a time) and cached, rather than
// precomputing brands x customers for every brand at load.
const brandBuyerCache = new Map();

function brandBuyers(brandName) {
  if (brandBuyerCache.has(brandName)) return brandBuyerCache.get(brandName);
  const isBrandItem = DATA.items.map(i => (i.brand || "") === brandName);
  const placementCutoff = newPlacementCutoff();
  const byCustomer = new Map();
  for (const pr of DATA.pairs) {
    if (!isBrandItem[pr.i]) continue;
    let agg = byCustomer.get(pr.c);
    if (!agg) {
      agg = { c: pr.c, units: 0, rev: 0, lines: 0, items: 0,
              minDate: null, lastOrder: null, new: false };
      byCustomer.set(pr.c, agg);
    }
    agg.units += pr.units;
    agg.rev += pr.rev || 0;
    agg.lines += pr.lines;
    agg.items += 1;  // one pair per customer x item, so this counts SKUs
    if (pr.minDate && (agg.minDate === null || pr.minDate < agg.minDate)) agg.minDate = pr.minDate;
    if (pr.lastOrder && (agg.lastOrder === null || pr.lastOrder > agg.lastOrder)) agg.lastOrder = pr.lastOrder;
  }
  // "New" here means new to the BRAND: the customer's first order of anything
  // carrying it falls inside the new-placement window.
  const rows = [...byCustomer.values()];
  for (const agg of rows) {
    agg.new = !!(agg.minDate && placementCutoff && agg.minDate >= placementCutoff);
    agg.units = Math.round(agg.units * 100) / 100;
    agg.rev = Math.round(agg.rev * 100) / 100;
  }
  rows.sort(byValueDesc);
  brandBuyerCache.set(brandName, rows);
  return rows;
}

function detailPairs(r) {
  if (tab === "parents") {
    // Already aggregated per parent x item and sorted at load.
    return (DATA.parentPairs[r._idx] || []).map(p => ({ p, other: DATA.items[p.i] }));
  }
  if (tab === "brands") {
    return brandBuyers(r.name).map(p => ({ p, other: DATA.customers[p.c] }));
  }
  const isItem = tab === "items";
  const idx = isItem
    ? DATA.items.findIndex(i => i.uuid === r.uuid)
    : DATA.customers.findIndex(c => c.uuid === r.uuid);
  return DATA.pairs
    .filter(p => (isItem ? p.i === idx : p.c === idx))
    .map(p => ({ p, other: isItem ? DATA.customers[p.c] : DATA.items[p.i] }))
    .sort((a, b) => byValueDesc(a.p, b.p));
}

// Two shares per drill-down row:
//  ofThis  – this row's cut of the expanded entity (who dominates THIS item /
//            what this customer buys most)
//  ofMkt   – the other entity's own share of the whole market's units (how big
//            that customer / item is overall)
function detailShares(r, p, other) {
  return {
    ofThis: r.units ? p.units / r.units : null,
    ofThisRev: r.revenue ? (p.rev || 0) / r.revenue : null,
    ofMkt: other.share == null ? null : other.share,
  };
}

function renderDetail(r, colspan) {
  const isItem = tab === "items";
  const isBrand = tab === "brands";
  // Items and brands break down by who buys them; customers and parents by
  // what they buy.
  const otherLabel = (isItem || isBrand) ? "Customer" : "Item";
  const thisLabel = isItem ? "% of Item"
    : isBrand ? "% of Brand"
    : tab === "parents" ? "% of Parent Co"
    : "% of Customer";
  // A parent spans many locations, so "new" is a count of them rather than a
  // yes/no: how many of its locations first ordered this item in the window.
  const isParent = tab === "parents";
  const rows = detailPairs(r).map(({ p, other }) => {
    const s = detailShares(r, p, other);
    return `<tr>
      <td>${escapeHtml(other.name)}${!isParent && p.new ? '<span class="badge-new">New</span>' : ""}</td>
      <td class="num">${fmt(p.units)}</td>
      ${hasRev() ? `<td class="num">${fmtMoney(p.rev)}</td>` : ""}
      <td class="num share">${fmtPct(s.ofThis)}</td>
      ${hasRev() ? `<td class="num share">${fmtPct(s.ofThisRev)}</td>` : ""}
      <td class="num">${fmtPct(s.ofMkt)}</td>
      <td class="num hide-sm">${fmtInt(p.lines)}</td>
      ${isParent ? `<td class="num${p.newLocs ? " new-locs" : ""}">${fmtInt(p.newLocs)}</td>` : ""}
      ${isBrand ? `<td class="num">${fmtInt(p.items)}</td>` : ""}
      <td>${fmtDate(p.minDate)}</td>
      <td class="hide-sm">${fmtDate(p.lastOrder)}</td>
    </tr>`;
  }).join("");
  return `<tr class="detail"><td colspan="${colspan}">
    <div class="detail-head">
      <span class="detail-title">${escapeHtml(r.name)} · by ${otherLabel.toLowerCase()}${
        isBrand ? ` (${fmtInt(detailPairs(r).length)})` : ""}</span>
      <button class="dl-csv dl-detail" type="button" data-id="${escapeHtml(r.uuid)}" title="Download this breakdown as CSV">⬇ CSV</button>
    </div>
    <table class="detail-table">
      <thead><tr>
        <th>${otherLabel}</th>
        <th class="num">Units</th>
        ${hasRev() ? `<th class="num">Revenue</th>` : ""}
        <th class="num" title="This ${otherLabel.toLowerCase()}'s share of ${escapeHtml(r.name)}, by units">${thisLabel}${hasRev() ? " (units)" : ""}</th>
        ${hasRev() ? `<th class="num" title="This ${otherLabel.toLowerCase()}'s share of ${escapeHtml(r.name)}, by revenue">${thisLabel} ($)</th>` : ""}
        <th class="num" title="This ${otherLabel.toLowerCase()}'s total share of the market's units, across everything">% of Market</th>
        <th class="num hide-sm">Lines</th>
        ${isParent ? `<th class="num" title="Locations of ${escapeHtml(r.name)} that first ordered this item in the last ${DATA.newLocationDays} days">New Locs (${DATA.newLocationDays}d)</th>` : ""}
        ${isBrand ? `<th class="num" title="How many different ${escapeHtml(r.name)} SKUs this customer buys">SKUs</th>` : ""}
        <th>First Order</th>
        <th class="hide-sm">Last Order</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </td></tr>`;
}

function exportDetailCsv(r) {
  const isItem = tab === "items";
  const isParent = tab === "parents";
  const isBrand = tab === "brands";
  const otherLabel = (isItem || isBrand) ? "Customer" : "Item";
  const thisLabel = isItem ? "% of Item"
    : isBrand ? "% of Brand"
    : isParent ? "% of Parent Co"
    : "% of Customer";
  // Every row is one pair, so carry both identities: the drilled-into entity
  // repeats down the file, making each row joinable on its own without
  // needing the filename for context. Parent companies and brands are keyed
  // by name, so they have no UUID of their own.
  const otherUuidLabel = (isItem || isBrand) ? "Account UUID" : "Item UUID";
  const selfHead = isItem ? ["Item", "Item UUID"]
    : isBrand ? ["Brand", "Brand SKUs"]
    : isParent ? ["Parent Company", "Locations"]
    : ["Customer", "Account UUID"];
  const selfVals = isItem ? [r.name, uuidOf(r.uuid)]
    : isBrand ? [r.name, r.items]
    : isParent ? [r.name, r.locations]
    : [r.name, uuidOf(r.uuid)];
  // A parent spans many locations, so it reports how many of them are new to
  // the item rather than a single new/not-new flag.
  const newLabel = isParent ? `New Locs (${DATA.newLocationDays}d)` : "New";
  const header = [
    ...selfHead, otherLabel, otherUuidLabel,
    newLabel, "Units", ...(hasRev() ? ["Revenue"] : []),
    thisLabel, ...(hasRev() ? [`${thisLabel} ($)`] : []),
    "% of Market", "Order Lines",
    ...(isBrand ? ["SKUs Bought"] : []),
    "First Order", "Last Order",
  ];
  const lines = [header.map(csvCell).join(",")];
  for (const { p, other } of detailPairs(r)) {
    const s = detailShares(r, p, other);
    lines.push([
      ...selfVals, other.name, uuidOf(other.uuid),
      isParent ? p.newLocs : p.new ? "TRUE" : "FALSE", p.units,
      ...(hasRev() ? [(p.rev || 0).toFixed(2)] : []),
      s.ofThis == null ? "" : (s.ofThis * 100).toFixed(2),
      ...(hasRev() ? [s.ofThisRev == null ? "" : (s.ofThisRev * 100).toFixed(2)] : []),
      s.ofMkt == null ? "" : (s.ofMkt * 100).toFixed(2),
      p.lines,
      ...(isBrand ? [p.items] : []),
      p.minDate || "", p.lastOrder || "",
    ].map(csvCell).join(","));
  }
  const kind = isItem ? "item" : isBrand ? "brand" : isParent ? "parent" : "customer";
  const slug = r.name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || r.uuid.slice(0, 8);
  downloadCsv(lines, `${WAREHOUSE}-${kind}-${slug}-${DATA.dateRange.end}.csv`);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
}

// --- CSV export -----------------------------------------------------------
// Column defs pull the underlying data values (not the rendered widgets), so
// the download is analysis-ready. BL columns are included only when present.
// Rows whose source row carried no uuid are keyed by name instead, so only
// emit a value that actually looks like one.
function uuidOf(v) {
  return /^[0-9a-f]{8}-/.test(v || "") ? v : "";
}

function csvColumns() {
  const localPct = (r) => {
    const t = (r.localUnits || 0) + (r.ecommUnits || 0);
    return t ? Math.round((r.localUnits / t) * 100) : "";
  };
  if (tab === "items") {
    return [
      ["Item", r => r.name],
      ["Brand", r => r.brand || ""],
      ["Item UUID", r => uuidOf(r.uuid)],
      ["Units Sold", r => r.units],
      ...(hasRev() ? [["Revenue", r => (r.revenue || 0).toFixed(2)]] : []),
      ...(hasBL() ? [
        ["Local Units", r => r.localUnits],
        ["Ecomm Units", r => r.ecommUnits],
        ["Local %", localPct],
      ] : []),
      ["Trend 4w Delta", r => r.trendDelta],
      ["Trend Dir", r => r.trendDir],
      ["Order Lines", r => r.lines],
      ["Customers", r => r.customers],
      ["New Locations 14d", r => r.newLocations],
      ["First Order", r => r.firstOrder || ""],
      ["Last Order", r => r.lastOrder || ""],
    ];
  }
  if (tab === "parents") {
    return [
      ["Parent Company", r => r.name],
      ["Locations", r => r.locations],
      ...(hasBL() ? [["Business Line", r => r.businessLine || ""]] : []),
      ["Enterprise", r => r.enterprise ? "TRUE" : "FALSE"],
      ["Units Sold", r => r.units],
      ...(hasRev() ? [["Revenue", r => (r.revenue || 0).toFixed(2)]] : []),
      [hasRev() ? "% of WH Units" : "% of WH Sales", r => (r.share * 100).toFixed(2)],
      ...(hasRev() ? [["% of WH Rev", r => ((r.revShare || 0) * 100).toFixed(2)]] : []),
      ["Trend 4w Delta", r => r.trendDelta],
      ["Trend Dir", r => r.trendDir],
      ["Order Lines", r => r.lines],
      ["SKUs", r => r.items],
      ["First Order", r => r.firstOrder || ""],
      ["Last Order", r => r.lastOrder || ""],
    ];
  }
  if (tab === "brands") {
    return [
      ["Brand", r => r.name],
      ["Units Sold", r => r.units],
      ...(hasRev() ? [["Revenue", r => (r.revenue || 0).toFixed(2)]] : []),
      [hasRev() ? "% of WH Units" : "% of WH Sales", r => (r.share * 100).toFixed(2)],
      ...(hasRev() ? [["% of WH Rev", r => ((r.revShare || 0) * 100).toFixed(2)]] : []),
      ...(hasBL() ? [
        ["Local Units", r => r.localUnits],
        ["Ecomm Units", r => r.ecommUnits],
        ["Local %", localPct],
      ] : []),
      ["Trend 4w Delta", r => r.trendDelta],
      ["Trend Dir", r => r.trendDir],
      ["Order Lines", r => r.lines],
      ["Customers", r => r.customers],
      ["SKUs", r => r.items],
      ["First Order", r => r.firstOrder || ""],
      ["Last Order", r => r.lastOrder || ""],
    ];
  }
  if (tab === "customers") {
    return [
      ["Customer", r => r.name],
      ...(hasBL() ? [["Business Line", r => r.businessLine || ""]] : []),
      ["Enterprise", r => r.enterprise ? "TRUE" : "FALSE"],
      ["Account UUID", r => uuidOf(r.uuid)],
      ["Units Sold", r => r.units],
      ...(hasRev() ? [["Revenue", r => (r.revenue || 0).toFixed(2)]] : []),
      [hasRev() ? "% of WH Units" : "% of WH Sales", r => (r.share * 100).toFixed(2)],
      ...(hasRev() ? [["% of WH Rev", r => ((r.revShare || 0) * 100).toFixed(2)]] : []),
      ["Trend 4w Delta", r => r.trendDelta],
      ["Trend Dir", r => r.trendDir],
      ["Order Lines", r => r.lines],
      ["SKUs", r => r.items],
      ["First Order", r => r.firstOrder || ""],
      ["Last Order", r => r.lastOrder || ""],
    ];
  }
  if (tab === "businessLines") {
    return [
      ["Business Line", r => r.name],
      ["Type", r => r.category],
      ["Units Sold", r => r.units],
      ...(hasRev() ? [["Revenue", r => (r.revenue || 0).toFixed(2)]] : []),
      ["% of Units", r => Math.round(r.share * 100)],
      ...(hasRev() ? [["% of Rev", r => ((r.revShare || 0) * 100).toFixed(2)]] : []),
      ["Order Lines", r => r.lines],
      ["Customers", r => r.customers],
      ["SKUs", r => r.items],
    ];
  }
  return [ // placements
    ["Customer", r => r.customerName],
    ["Account UUID", r => uuidOf(r.customerUuid)],
    ["Item", r => r.itemName],
    ["Item UUID", r => uuidOf(r.itemUuid)],
    ["Brand", r => r.brand || ""],
    ["First Order", r => r.minDate || ""],
    ["Units Since", r => r.units],
    ...(hasRev() ? [["Revenue Since", r => (r.rev || 0).toFixed(2)]] : []),
    ["Order Lines", r => r.lines],
    ["Last Order", r => r.lastOrder || ""],
  ];
}

function csvCell(v) {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadCsv(lines, filename) {
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const cols = csvColumns();
  const rows = filteredSortedRows();
  const lines = [cols.map(c => csvCell(c[0])).join(",")];
  for (const r of rows) lines.push(cols.map(c => csvCell(c[1](r))).join(","));
  downloadCsv(lines, `${WAREHOUSE}-sales-tracker-${tab}-${DATA.dateRange.end}.csv`);
}

document.getElementById("dl-csv").addEventListener("click", exportCsv);

document.getElementById("search").addEventListener("input", (e) => {
  filterText = e.target.value;
  renderTable();
});

document.querySelectorAll("#tabs button").forEach(btn => {
  btn.addEventListener("click", () => {
    tab = btn.dataset.tab;
    document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("active", b === btn));
    sortKey = defaultSortFor(tab);
    sortDir = "desc";
    expanded = new Set();
    renderTable();
  });
});

init();
