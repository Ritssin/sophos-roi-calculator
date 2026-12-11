// Run: node tests/model.test.js  (no dependencies)
global.window = {};
require("../js/catalog.js");
const cat = window.ROI_CATALOG, M = require("../js/model.js");
let fails = 0;
const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fails++; };
const near = (a, b, t = 1) => Math.abs(a - b) <= t;
const vend = (r, id) => r.vendors.filter(v => v.id === id)[0];

// Catalog presets are not mutated when a scenario is edited.
const presetSnap = JSON.stringify(cat.presets);
let s = M.presetState(cat, "oxford");
s.customer.endpoints = 1;
s.vendors.sophos.lines[0].price = 1;
ok(JSON.stringify(cat.presets) === presetSnap, "editing a preset state does not change the catalog");

// Oxford: estate, owned A5 credit, included Sophos ingest, legacy only on competitors.
s = M.presetState(cat, "oxford");
ok(s.customer.endpoints === 50000 && s.customer.servers === 10000 && s.customer.users === 50000, "Oxford estate counts");
ok(s.customer.term === 3 && s.customer.name === "University of Oxford", "Oxford term and name");
let before = JSON.stringify(s);
let r = M.compute(s, cat);
ok(JSON.stringify(s) === before, "compute does not mutate state");

const soph = vend(r, "sophos"), ms = vend(r, "microsoft"), cs = vend(r, "crowdstrike");
ok(soph.lines[0].billQty === 50000 && soph.lines[1].billQty === 10000, "Sophos endpoint and server quantities are separate");
ok(soph.lines[2].billQty === 60000 && soph.lines[3].billQty === 50000, "NG SIEM on devices, ITDR on users");
ok(soph.parts.licences[0] === 3750000, "Sophos licence total " + soph.parts.licences[0]);
ok(soph.parts.siem.every(v => v === 0), "Sophos ingest charge is zero");
ok(soph.parts.legacy.every(v => v === 0), "legacy tooling is removed on Sophos");
ok(soph.parts.ir[0] === 50000 && soph.parts.people[0] === 210000, "Sophos retainer and analyst cost");
ok(soph.years.every(y => y === 4010000), "Sophos flat £4,010,000 a year (" + soph.years[0] + ")");

const a5 = ms.lines[0];
ok(a5.additional === 40000 && a5.owned === 20000 && a5.credited === 960000, "40k additional A5, 20k sunk credit £960,000");
ok(ms.parts.licences.every(v => v === 1920000), "A5 cost is additional only");
ok(ms.parts.legacy.every(v => v === 520000), "legacy stays on Microsoft (" + ms.parts.legacy[0] + ")");
ok(ms.parts.ir[0] === 210000 && ms.parts.people[0] === 350000, "Microsoft ad-hoc IR and analysts");
ok(near(ms.parts.siem[0], 250 * 365 * 3 + 250 * (365 - 90) * 0.08 * 12), "Sentinel year-1 ingest + retention " + ms.parts.siem[0]);
ok(near(ms.parts.siem[1], ms.parts.siem[0] * 1.1), "Sentinel grows 10% in year 2");
ok(near(ms.parts.siem[2], ms.parts.siem[0] * 1.21, 1), "Sentinel grows again in year 3");
ok(ms.years.every((y, i) => near(y, 3000000 + ms.parts.siem[i])), "Microsoft year total is fixed cost plus SIEM");

ok(cs.parts.licences[0] === 4150000, "CrowdStrike modules " + cs.parts.licences[0]);
ok(near(cs.parts.siem[0], 250 * 365 * 2.2 + 250 * (365 - 7) * 0.1 * 12), "CrowdStrike SIEM year 1");
ok(cs.parts.legacy[0] === 520000 && cs.parts.ir[0] === 70000, "CrowdStrike keeps legacy and uses a retainer");
ok(cs.on && ms.on && soph.on, "all three vendors are in the Oxford comparison");

ok(near(ms.savings, ms.total - soph.total), "saving vs Microsoft is competitor minus Sophos");
ok(ms.savingsByYear.length === 3 && near(ms.savingsByYear[0], ms.years[0] - soph.years[0]), "per-year gap");

const text = r.summaryText;
ok(text.indexOf("NetFlow") >= 0 && text.indexOf("Elastic") >= 0, "summary names the legacy estate");
ok(text.toLowerCase().indexOf("sunk") >= 0, "summary says owned A5 is sunk");
ok(text.toLowerCase().indexOf("placeholder") >= 0, "summary labels prices as placeholders");
ok(r.assumptions.some(a => a.kind === "placeholder" && a.text.indexOf("GB/day") >= 0), "assumptions flag GB/day");
ok(r.assumptions.some(a => a.kind === "fact" && a.text.indexOf(M.n0(50000)) >= 0), "assumptions record the estate");
ok(r.assumptions.filter(a => a.kind === "placeholder").length >= 8, "Oxford lists the placeholder assumptions");

// Owned renewals add the sunk licences back.
s.vendors.microsoft.countRenewals = true;
r = M.compute(s, cat);
ok(vend(r, "microsoft").parts.licences[0] === 60000 * 48, "renewals cost owned + additional A5");
ok(vend(r, "microsoft").lines[0].credited === 0, "no credit once renewals are included");

// Manual additional does not follow the estate.
s = M.presetState(cat, "oxford");
s.vendors.microsoft.lines[0].qtyMode = "manual";
s.vendors.microsoft.lines[0].additional = 1000;
s.customer.endpoints = 80000;
r = M.compute(s, cat);
ok(vend(r, "microsoft").lines[0].additional === 1000 && vend(r, "microsoft").lines[0].annual === 48000, "manual quantity stays put when the estate changes");

// Formula on a tiny hand-built scenario (independent of Oxford prices).
s = M.defaultState(cat);
s.customer = { name: "Tiny", currency: "GBP", term: 3, endpoints: 10, servers: 0, users: 10 };
s.ingest = { gbPerDay: 10, retentionDays: 100, growth: 0.5 };
s.legacy = { on: true, name: "Old stack", systems: 2, costPerSystem: 5, subscription: 7, fte: 1, fteCost: 3 };
s.people = { analystCost: 100, incidents: 2, adHocIr: 4 };
s.vendors.sophos.lines = [{ id: "a", name: "EP", unit: "endpoint", price: 2, owned: 0, qtyMode: "estate", additional: 0 }];
s.vendors.sophos.siemMode = "included";
s.vendors.sophos.pricePerGb = 99;
s.vendors.sophos.irMode = "retainer";
s.vendors.sophos.irRetainer = 5;
s.vendors.sophos.analystFte = 1;
s.vendors.sophos.replacesLegacy = true;
s.vendors.sophos.oneTime = 9;
s.vendors.sophos.countRenewals = false;
s.vendors.microsoft.lines = [{ id: "m", name: "A5", unit: "device", price: 3, owned: 4, qtyMode: "estate", additional: 0 }];
s.vendors.microsoft.siemMode = "consumption";
s.vendors.microsoft.pricePerGb = 2;
s.vendors.microsoft.includedRetentionDays = 10;
s.vendors.microsoft.retentionPerGbMonth = 0.5;
s.vendors.microsoft.irMode = "adhoc";
s.vendors.microsoft.analystFte = 0;
s.vendors.microsoft.replacesLegacy = false;
s.vendors.microsoft.oneTime = 0;
s.vendors.microsoft.countRenewals = false;
s.vendors.crowdstrike.on = false;
r = M.compute(s, cat);
const tinyS = vend(r, "sophos"), tinyM = vend(r, "microsoft");
ok(tinyS.years[0] === 134 && tinyS.years[1] === 125 && tinyS.parts.siem[0] === 0, "Sophos included-SIEM formula ignores £/GB (" + tinyS.years.join(",") + ")");
ok(tinyS.parts.oneTime[0] === 9 && tinyS.parts.oneTime[1] === 0, "one-time cost is year 1 only");
ok(r.legacyAnnual === 20, "legacy annual 2×5 + 7 + 3");
ok(tinyM.lines[0].additional === 6 && tinyM.lines[0].credited === 12, "device basis minus owned");
ok(near(tinyM.parts.siem[0], 10 * 365 * 2 + 10 * 90 * 0.5 * 12), "consumption formula " + tinyM.parts.siem[0]);
ok(near(tinyM.parts.siem[1], tinyM.parts.siem[0] * 1.5), "ingest growth compounds");
ok(tinyM.parts.ir[0] === 8 && tinyM.parts.legacy[0] === 20 && tinyM.parts.licences[0] === 18, "adhoc IR, legacy and licences");
ok(!vend(r, "crowdstrike").on, "a competitor can be switched off");
ok(r.narrative.join(" ").indexOf("CrowdStrike") < 0, "summary skips vendors that are off");

// Extra retention is zero when the target window is inside the included days.
s.ingest.retentionDays = 10;
r = M.compute(s, cat);
ok(vend(r, "microsoft").siem.retentionAnnual === 0, "no retention charge inside the included window");
ok(near(vend(r, "microsoft").siem.ingestAnnual, 10 * 365 * 2), "ingest is still charged on every GB");

// Guards.
s = M.sanitize({ lines: [{ unit: "user", price: 9 }], customer: { name: "Old model", endpoints: 5 } }, cat);
ok(s.customer.name === "" && s.customer.endpoints === 2000 && s.v === 2, "previous-model scenarios fall back to the generic starter");
s = M.sanitize({ customer: { name: "Acme", endpoints: -5, term: 9, currency: "NOPE" }, vendors: { sophos: { on: false, lines: [] } } }, cat);
ok(s.customer.name === "Acme" && s.customer.endpoints === 0 && s.customer.term === 5 && s.customer.currency === "GBP", "counts, term and currency are clamped");
ok(s.vendors.sophos.on === true && s.vendors.sophos.lines.length === 0, "Sophos stays on; an empty line list is kept");
ok(s.vendors.microsoft.lines.length === cat.defaults.vendors.microsoft.lines.length, "missing competitor is filled from the template");
s = M.defaultState(cat);
["endpoints", "servers", "users"].forEach(k => { s.customer[k] = 0; });
s.ingest.gbPerDay = 0; s.people.analystCost = 0; s.legacy.on = false;
r = M.compute(s, cat);
ok(r.vendors.every(v => [v.total, v.savings].every(Number.isFinite)), "zero inputs stay finite");
ok(M.presetState(cat, "missing").customer.endpoints === cat.defaults.customer.endpoints, "unknown preset returns the starter");

console.log(fails ? fails + " FAILED" : "ALL PASSED");
process.exit(fails ? 1 : 0);
