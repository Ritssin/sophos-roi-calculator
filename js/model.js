/*
 * Sophos TCO Calculator - MODEL (pure functions, no DOM).
 * Browser: window.ROIModel. Node tests: module.exports.
 *
 * For each vendor and each year of the term:
 *   licences  = billable qty × unit price, for each licence line
 *               billable qty = additional only, unless "include renewals" is on
 *               additional   = estate size − owned, or a typed override
 *   siem      = 0 when ingest is included or there is no SIEM
 *               otherwise GB/day × 365 × £/GB, plus retention on the days
 *               beyond the included window (steady state: GB/day × extra days
 *               × £/GB/month × 12). Consumption grows by the ingest growth rate.
 *   ir        = annual retainer, or incidents × ad-hoc cost
 *   people    = analyst FTE × loaded cost
 *   legacy    = systems × cost/system + subscription + FTE × cost,
 *               added only when this vendor does not replace that tooling
 *   one-time  = year 1 only
 * Saving versus a competitor = that competitor's term total − Sophos term total
 * (positive means Sophos costs less).
 */
(function (root) {
  "use strict";

  var VENDOR_IDS = ["sophos", "microsoft", "crowdstrike"];
  var UNITS = { endpoint: 1, server: 1, user: 1, device: 1, flat: 1 };
  var SIEM = { included: 1, consumption: 1, none: 1 };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function num(x, d) { x = Number(x); return isFinite(x) ? x : (d || 0); }
  function clip(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n) : s; }
  function n0(x) { return Math.round(num(x)).toLocaleString("en-GB"); }
  function fmtMoney(x, sym) {
  var n = num(x), sign = n < 0 ? "-" : "", a = Math.abs(n), body;
  if (a >= 100 || Math.abs(a - Math.round(a)) < 1e-6) body = Math.round(a).toLocaleString("en-GB");
  else body = a.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return sign + (sym || "£") + body;
}
  function pct(x) { return Math.round(num(x) * 100) + "%"; }

  function termOf(x) {
    var n = Math.round(num(x, 3));
    if (n < 1) return 1;
    if (n > 5) return 5;
    return n;
  }
  function frac(x) {
    var n = num(x);
    if (n < 0) return 0;
    if (n > 1) return 1;
    return n;
  }
  function days(x, d) {
    var n = Math.round(num(x, d));
    if (n < 0) return 0;
    if (n > 3650) return 3650;
    return n;
  }
  function money0(x) { return Math.max(0, num(x)); }

  function unitBasis(unit, c) {
    if (unit === "endpoint") return money0(c.endpoints);
    if (unit === "server") return money0(c.servers);
    if (unit === "user") return money0(c.users);
    if (unit === "device") return money0(c.endpoints) + money0(c.servers);
    return 0;
  }

  function freshLine(raw, i) {
    raw = raw || {};
    var unit = UNITS[raw.unit] ? raw.unit : "endpoint";
    return {
      id: clip(raw.id || ("line" + (i + 1)), 40),
      name: clip(raw.name || "Licence", 80),
      unit: unit,
      price: money0(raw.price),
      owned: unit === "flat" ? 0 : money0(raw.owned),
      qtyMode: raw.qtyMode === "manual" ? "manual" : "estate",
      additional: money0(raw.additional)
    };
  }

  function freshVendor(raw, tmpl, id) {
    var p = raw || {};
    var t = tmpl || {};
    function pick(k, fallback) {
      if (p[k] != null) return p[k];
      if (t[k] != null) return t[k];
      return fallback;
    }
    var mode = pick("siemMode", "none");
    if (!SIEM[mode]) mode = "none";
    var ir = pick("irMode", "retainer");
    if (ir !== "adhoc") ir = "retainer";
    var linesSrc = Array.isArray(p.lines) ? p.lines : (Array.isArray(t.lines) ? t.lines : []);
    return {
      id: id,
      name: clip(pick("name", id), 60),
      on: id === "sophos" ? true : !!pick("on", true),
      note: clip(pick("note", ""), 400),
      countRenewals: !!pick("countRenewals", false),
      oneTime: money0(pick("oneTime", 0)),
      lines: linesSrc.slice(0, 12).map(freshLine),
      siemMode: mode,
      siemName: clip(pick("siemName", "SIEM"), 80),
      pricePerGb: money0(pick("pricePerGb", 0)),
      includedRetentionDays: days(pick("includedRetentionDays", 0), 0),
      retentionPerGbMonth: money0(pick("retentionPerGbMonth", 0)),
      irMode: ir,
      irRetainer: money0(pick("irRetainer", 0)),
      analystFte: Math.min(500, money0(pick("analystFte", 0))),
      replacesLegacy: !!pick("replacesLegacy", false)
    };
  }

  function sanitize(o, cat) {
    var d = (cat && cat.defaults) || {};
    var dv = d.vendors || {};
    o = (o && typeof o === "object" && !Array.isArray(o.lines)) ? o : {};
    if (o.lines && !o.vendors) o = {};
    var srcC = Object.assign({}, d.customer || {}, (o.customer && typeof o.customer === "object") ? o.customer : {});
    var curs = (cat && cat.currencies) || { GBP: "£" };
    var currency = curs[srcC.currency] ? srcC.currency : "GBP";
    var customer = {
      name: clip(srcC.name, 120),
      currency: currency,
      term: termOf(srcC.term),
      endpoints: money0(srcC.endpoints),
      servers: money0(srcC.servers),
      users: money0(srcC.users)
    };
    var srcI = Object.assign({}, d.ingest || {}, (o.ingest && typeof o.ingest === "object") ? o.ingest : {});
    var ingest = { gbPerDay: money0(srcI.gbPerDay), retentionDays: days(srcI.retentionDays, 365), growth: frac(srcI.growth) };
    var srcL = Object.assign({}, d.legacy || {}, (o.legacy && typeof o.legacy === "object") ? o.legacy : {});
    var legacy = {
      on: srcL.on !== false && srcL.on !== 0,
      name: clip(srcL.name || "Legacy tooling", 160),
      systems: money0(srcL.systems),
      costPerSystem: money0(srcL.costPerSystem),
      subscription: money0(srcL.subscription),
      fte: Math.min(500, money0(srcL.fte)),
      fteCost: money0(srcL.fteCost)
    };
    if (o.legacy && o.legacy.on === false) legacy.on = false;
    var srcP = Object.assign({}, d.people || {}, (o.people && typeof o.people === "object") ? o.people : {});
    var people = { analystCost: money0(srcP.analystCost), incidents: money0(srcP.incidents), adHocIr: money0(srcP.adHocIr) };
    var vendors = {};
    var srcV = (o.vendors && typeof o.vendors === "object") ? o.vendors : {};
    VENDOR_IDS.forEach(function (id) { vendors[id] = freshVendor(srcV[id], dv[id], id); });
    return {
      v: 2,
      customer: customer,
      ingest: ingest,
      legacy: legacy,
      people: people,
      vendors: vendors,
      note: clip(o.note, 600),
      presetId: o.presetId ? clip(o.presetId, 40) : null
    };
  }

  function defaultState(cat) { return sanitize(null, cat); }

  function presetState(cat, id) {
    var p = null;
    (cat.presets || []).forEach(function (x) { if (x.id === id) p = x; });
    if (!p) return defaultState(cat);
    var raw = clone(p);
    raw.presetId = p.id;
    return sanitize(raw, cat);
  }

  function legacyAnnual(legacy) {
    if (!legacy || !legacy.on) return 0;
    return money0(legacy.systems) * money0(legacy.costPerSystem)
      + money0(legacy.subscription)
      + money0(legacy.fte) * money0(legacy.fteCost);
  }

  function lineFigures(line, customer, countRenewals) {
    var price = money0(line.price);
    if (line.unit === "flat") {
      return { basis: 1, owned: 0, additional: 1, billQty: 1, annual: price, credited: 0 };
    }
    var basis = unitBasis(line.unit, customer);
    var owned = money0(line.owned);
    var additional = line.qtyMode === "manual" ? money0(line.additional) : Math.max(0, basis - owned);
    var billQty = countRenewals ? owned + additional : additional;
    return {
      basis: basis,
      owned: owned,
      additional: additional,
      billQty: billQty,
      annual: billQty * price,
      credited: countRenewals ? 0 : owned * price
    };
  }

  function siemYear(vendor, ingest, yearIndex) {
    var gb = money0(ingest.gbPerDay);
    var growth = frac(ingest.growth);
    var factor = Math.pow(1 + growth, yearIndex);
    var base = {
      mode: vendor.siemMode,
      name: vendor.siemName,
      gbPerDay: gb * factor,
      pricePerGb: vendor.pricePerGb,
      includedRetentionDays: vendor.includedRetentionDays,
      retentionPerGbMonth: vendor.retentionPerGbMonth,
      extraDays: 0,
      retainedGb: 0,
      ingestAnnual: 0,
      retentionAnnual: 0,
      factor: factor
    };
    if (vendor.siemMode !== "consumption") return base;
    var extraDays = Math.max(0, money0(ingest.retentionDays) - money0(vendor.includedRetentionDays));
    var dayGb = gb * factor;
    var ingestCost = dayGb * 365 * money0(vendor.pricePerGb);
    var retainedGb = dayGb * extraDays;
    var retentionCost = retainedGb * money0(vendor.retentionPerGbMonth) * 12;
    base.extraDays = extraDays;
    base.retainedGb = retainedGb;
    base.ingestAnnual = ingestCost;
    base.retentionAnnual = retentionCost;
    return base;
  }

  function emptyParts(term) {
    function z() { var a = []; for (var i = 0; i < term; i++) a.push(0); return a; }
    return { licences: z(), siem: z(), ir: z(), people: z(), legacy: z(), oneTime: z() };
  }

  function vendorResult(id, vendor, s) {
    var term = s.customer.term;
    var leg = legacyAnnual(s.legacy);
    var parts = emptyParts(term);
    var lines = vendor.lines.map(function (line) {
      var f = lineFigures(line, s.customer, vendor.countRenewals);
      return {
        id: line.id, name: line.name, unit: line.unit, price: money0(line.price),
        qtyMode: line.qtyMode, basis: f.basis, owned: f.owned, additional: f.additional,
        billQty: f.billQty, annual: f.annual, credited: f.credited
      };
    });
    var licenceAnnual = 0;
    lines.forEach(function (ln) { licenceAnnual += ln.annual; });
    var peopleAnnual = money0(vendor.analystFte) * money0(s.people.analystCost);
    var irAnnual = vendor.irMode === "retainer"
      ? money0(vendor.irRetainer)
      : money0(s.people.incidents) * money0(s.people.adHocIr);
    var legacyCost = (s.legacy.on && !vendor.replacesLegacy) ? leg : 0;
    var years = [];
    var siem0 = null;
    for (var y = 0; y < term; y++) {
      var sm = siemYear(vendor, s.ingest, y);
      if (y === 0) siem0 = sm;
      var siemCost = sm.ingestAnnual + sm.retentionAnnual;
      parts.licences[y] = licenceAnnual;
      parts.siem[y] = siemCost;
      parts.ir[y] = irAnnual;
      parts.people[y] = peopleAnnual;
      parts.legacy[y] = legacyCost;
      parts.oneTime[y] = y === 0 ? money0(vendor.oneTime) : 0;
      years.push(licenceAnnual + siemCost + irAnnual + peopleAnnual + legacyCost + parts.oneTime[y]);
    }
    var total = 0;
    years.forEach(function (v) { total += v; });
    return {
      id: id,
      name: vendor.name,
      on: vendor.on,
      note: vendor.note,
      countRenewals: vendor.countRenewals,
      replacesLegacy: vendor.replacesLegacy,
      irMode: vendor.irMode,
      analystFte: vendor.analystFte,
      lines: lines,
      siem: siem0,
      parts: parts,
      years: years,
      total: total
    };
  }

  function gapSentence(sophName, otherName, gap, sym) {
    var m = fmtMoney(Math.abs(gap), sym);
    if (Math.round(gap) === 0) return sophName + " and " + otherName + " cost the same over the term.";
    if (gap > 0) return sophName + " is " + m + " lower than " + otherName + " over the term.";
    return sophName + " is " + m + " higher than " + otherName + " over the term.";
  }

  function buildNarrative(s, vendors, legacyCost, sym) {
    var c = s.customer;
    var byId = {};
    vendors.forEach(function (v) { byId[v.id] = v; });
    var soph = byId.sophos;
    var paras = [];
    paras.push(
      c.term + "-year TCO for " + (c.name || "this customer") + ": " +
      n0(c.endpoints) + " endpoints, " + n0(c.servers) + " servers and " + n0(c.users) + " users. " +
      "Retention target " + n0(s.ingest.retentionDays) + " days. Ingest is modelled at " +
      n0(s.ingest.gbPerDay) + " GB/day" +
      (s.ingest.growth ? ", growing " + pct(s.ingest.growth) + " a year" : "") +
      ". That volume is a placeholder until it is measured. Every price in this summary is a placeholder assumption, not a vendor list price."
    );
    vendors.forEach(function (v) {
      if (!v.on) return;
      var bits = v.name + " is " + fmtMoney(v.years[0], sym) + " in year 1 and " + fmtMoney(v.total, sym) + " over " + c.term + " years.";
      if (v.siem.mode === "included") {
        bits += " " + v.siem.name + " includes ingest, so there is no per-GB charge. The included window entered here is " + n0(v.siem.includedRetentionDays) + " days.";
      } else if (v.siem.mode === "consumption") {
        bits += " " + v.siem.name + " is consumption-priced: year-1 ingest " + fmtMoney(v.siem.ingestAnnual, sym) +
          " plus retention " + fmtMoney(v.siem.retentionAnnual, sym) +
          " (" + n0(s.ingest.gbPerDay) + " GB/day, " + n0(v.siem.includedRetentionDays) + " days included, then " +
          fmtMoney(v.siem.retentionPerGbMonth, sym) + " per GB-month).";
      } else {
        bits += " No SIEM is included in this option.";
      }
      var sunk = [];
      v.lines.forEach(function (ln) {
        if (ln.credited > 0) sunk.push(n0(ln.owned) + " already-owned " + ln.name + " licences are sunk and excluded (" + fmtMoney(ln.credited, sym) + " a year not in this TCO). " + n0(ln.additional) + " additional licences are costed.");
      });
      if (sunk.length) bits += " " + sunk.join(" ");
      if (s.legacy.on && legacyCost > 0) {
        bits += v.replacesLegacy
          ? " This option removes " + s.legacy.name + " (" + fmtMoney(legacyCost, sym) + " a year)."
          : " " + s.legacy.name + " stays in this option (" + fmtMoney(legacyCost, sym) + " a year).";
      }
      paras.push(bits);
    });
    var gaps = [];
    vendors.forEach(function (v) {
      if (!v.on || v.id === "sophos") return;
      gaps.push(gapSentence(soph.name, v.name, v.total - soph.total, sym));
    });
    if (gaps.length) paras.push(gaps.join(" "));
    return paras;
  }

  function unitWord(unit) {
    return { endpoint: "endpoint", server: "server", user: "user", device: "endpoint or server", flat: "year" }[unit] || unit;
  }

  function buildAssumptions(s, vendors, sym) {
    var rows = [];
    function add(kind, text) { rows.push({ kind: kind, text: text }); }
    var c = s.customer;
    add("fact", "Estate: " + n0(c.endpoints) + " endpoints, " + n0(c.servers) + " servers, " + n0(c.users) + " users, " + c.term + "-year term. Currency " + c.currency + " changes the symbol only (no FX conversion).");
    add("placeholder", "Ingest " + n0(s.ingest.gbPerDay) + " GB/day, retention target " + n0(s.ingest.retentionDays) + " days, volume growth " + pct(s.ingest.growth) + " a year. GB/day is not a measured volume until you replace it.");
    if (s.legacy.on) {
      add("fact", "Legacy tooling to retire: " + n0(s.legacy.systems) + " systems — " + s.legacy.name + ".");
      add("placeholder", "Legacy run-cost " + fmtMoney(s.legacy.costPerSystem, sym) + " per system per year, subscription " + fmtMoney(s.legacy.subscription, sym) + " per year, " + s.legacy.fte + " FTE at " + fmtMoney(s.legacy.fteCost, sym) + " each.");
    } else {
      add("fact", "Legacy tooling is switched off, so it is not in any vendor total.");
    }
    add("placeholder", "Loaded analyst cost " + fmtMoney(s.people.analystCost, sym) + " per FTE per year. Ad-hoc incident response, where a vendor has no retainer: " + n0(s.people.incidents) + " incidents a year × " + fmtMoney(s.people.adHocIr, sym) + ".");
    vendors.forEach(function (v) {
      if (!v.on) return;
      v.lines.forEach(function (ln) {
        var qty = ln.unit === "flat"
          ? "one annual amount"
          : (n0(ln.billQty) + " billed (" + n0(ln.owned) + " owned " + (v.countRenewals ? "included" : "excluded") + ", " + n0(ln.additional) + " additional)");
        add("placeholder", v.name + " — " + ln.name + ": " + fmtMoney(ln.price, sym) + " per " + unitWord(ln.unit) + " per year, " + qty + ".");
      });
      if (v.siem.mode === "included") {
        add("check", v.name + " SIEM (“" + v.siem.name + "”) is included: no per-GB charge. Included window entered as " + n0(v.siem.includedRetentionDays) + " days. Published Sophos Next-Gen SIEM default retention is 13 months when this line is that product — keep or edit the days to match the quote.");
      } else if (v.siem.mode === "consumption") {
        add("placeholder", v.name + " — " + v.siem.name + ": " + fmtMoney(v.siem.pricePerGb, sym) + " per GB ingested, " + n0(v.siem.includedRetentionDays) + " days included, then " + fmtMoney(v.siem.retentionPerGbMonth, sym) + " per GB-month. Not a price list; commitment-tier discounts are not modelled (lower the per-GB rate to approximate one).");
      }
      if (v.irMode === "retainer") add("placeholder", v.name + " incident-response retainer " + fmtMoney(v.parts.ir[0], sym) + " per year.");
      else add("placeholder", v.name + " incident response is ad-hoc (the shared incident rate above), " + fmtMoney(v.parts.ir[0], sym) + " per year.");
      add("placeholder", v.name + " analyst effort " + v.analystFte + " FTE (" + fmtMoney(v.parts.people[0], sym) + " per year at the loaded cost above).");
      if (s.legacy.on) add("check", v.name + (v.replacesLegacy ? " replaces the legacy tooling, so that run-cost is not in its TCO." : " does not replace the legacy tooling, so the run-cost stays in its TCO. Switch this on if their SIEM fully retires it."));
    });
    return rows;
  }

  function compute(s, cat) {
    s = sanitize(s, cat);
    var sym = (cat.currencies && cat.currencies[s.customer.currency]) || "£";
    var legacyCost = legacyAnnual(s.legacy);
    var vendors = VENDOR_IDS.map(function (id) { return vendorResult(id, s.vendors[id], s); });
    var soph = vendors[0];
    vendors.forEach(function (v) {
      v.savings = v.id === "sophos" ? 0 : v.total - soph.total;
      v.savingsByYear = v.years.map(function (yr, i) { return yr - soph.years[i]; });
    });
    var narrative = buildNarrative(s, vendors, legacyCost, sym);
    return {
      term: s.customer.term,
      currency: s.customer.currency,
      sym: sym,
      legacyAnnual: legacyCost,
      vendors: vendors,
      narrative: narrative,
      summaryText: narrative.join("\n\n"),
      assumptions: buildAssumptions(s, vendors, sym)
    };
  }

  var api = {
    vendorIds: VENDOR_IDS,
    compute: compute,
    sanitize: sanitize,
    defaultState: defaultState,
    presetState: presetState,
    lineFigures: lineFigures,
    legacyAnnual: legacyAnnual,
    unitBasis: unitBasis,
    fmtMoney: fmtMoney,
    pct: pct,
    num: num,
    n0: n0
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.ROIModel = api;
})(typeof window !== "undefined" ? window : this);
