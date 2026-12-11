/*
 * Sophos TCO Calculator - UI (vanilla JS, no dependencies, inline SVG only).
 * One state object `S`. js/model.js does the maths.
 */
(function () {
  "use strict";
  var CAT = window.ROI_CATALOG, M = window.ROIModel;
  var LS_CUR = "sophosRoi.current.v2", LS_SAVED = "sophosRoi.saved.v2", LS_THEME = "sophosRoi.theme.v1";
  var S, step = 1, saveTimer = null;
  var STEPS = [["Estate", "Size, logs, legacy, people"], ["Vendors", "Sophos and two alternatives"], ["Results", "Term cost, savings, summary"]];
  var COLORS = { sophos: "#2f46f0", microsoft: "#0f9488", crowdstrike: "#e08a12" };
  var PARTS = [["licences", "Licences"], ["siem", "SIEM ingest and retention"], ["ir", "Incident response"], ["people", "Analyst effort"], ["legacy", "Legacy tooling"], ["oneTime", "One-time (year 1)"]];

  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function sym() { return CAT.currencies[S.customer.currency] || "£"; }
  function money(x) { return M.fmtMoney(x, sym()); }
  function short(x) {
    var a = Math.abs(x), s = sym(), sign = x < 0 ? "-" : "";
    if (a >= 1e6) return sign + s + (a / 1e6).toFixed(1) + "m";
    if (a >= 1e3) return sign + s + Math.round(a / 1e3) + "k";
    return sign + s + Math.round(a);
  }
  function toast(msg) { var t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("show"); }, 2800); }
  function fid(path) { return "f_" + path.replace(/\./g, "_"); }
  function pctInput(x) { return String(Math.round(M.num(x) * 1000) / 10); }
  function vendorById(r, id) { for (var i = 0; i < r.vendors.length; i++) if (r.vendors[i].id === id) return r.vendors[i]; return null; }

  function setPath(root, path, value) {
    var parts = path.split("."), o = root;
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      o = o[/^\d+$/.test(k) ? Number(k) : k];
      if (o == null) return;
    }
    var last = parts[parts.length - 1];
    o[/^\d+$/.test(last) ? Number(last) : last] = value;
  }
  function applyControl(t) {
    var path = t.getAttribute("data-path");
    if (!path) return;
    if (t.type === "checkbox") setPath(S, path, !!t.checked);
    else if (t.getAttribute("data-pct") != null) setPath(S, path, M.num(t.value) / 100);
    else if (t.getAttribute("data-text") != null) setPath(S, path, t.value);
    else if (t.tagName === "SELECT") setPath(S, path, t.getAttribute("data-num") != null ? M.num(t.value) : t.value);
    else setPath(S, path, M.num(t.value));
    if (t.getAttribute("data-manual") != null) setPath(S, path.replace(/\.additional$/, ".qtyMode"), "manual");
  }

  function encodeState(st) {
    var bytes = new TextEncoder().encode(JSON.stringify(st)), bin = "";
    bytes.forEach(function (b) { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeState(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/"); while (str.length % 4) str += "=";
    var bin = atob(str), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  function shareUrl() { return location.href.split("#")[0] + "#s=" + encodeState(S); }
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(LS_CUR, JSON.stringify(S)); } catch (e) { /* storage may be disabled */ }
      try { history.replaceState(null, "", "#s=" + encodeState(S)); } catch (e) { /* file:// */ }
    }, 350);
  }
  function loadInitial() {
    var h = location.hash;
    if (h.indexOf("#s=") === 0) {
      try {
        var raw = decodeState(h.slice(3));
        if (raw && raw.vendors && raw.vendors.sophos) { step = 3; return M.sanitize(raw, CAT); }
      } catch (e) { console.warn("Bad share link", e); }
    }
    try {
      var c = localStorage.getItem(LS_CUR);
      if (c) { var o = JSON.parse(c); if (o && o.vendors && o.vendors.sophos) return M.sanitize(o, CAT); }
    } catch (e) { /* ignore */ }
    return M.defaultState(CAT);
  }

  var ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    download: '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 20h16"/>',
    export: '<path d="M12 15V4m0 0L8 8m4-4 4 4M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
    save: '<path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-4-7 4z"/>',
    moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    right: '<path d="M5 12h14m-6-6 6 6-6 6"/>', left: '<path d="M19 12H5m6-6-6 6 6 6"/>',
    bulb: '<path d="M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + "</svg>"; }
  function cardHead(title, sub, right) { return '<div class="card-h"><div><h2>' + title + "</h2>" + (sub ? "<p>" + sub + "</p>" : "") + "</div>" + (right ? '<div class="card-r">' + right + "</div>" : "") + "</div>"; }
  function dark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

  function field(label, path, val, opts) {
    opts = opts || {};
    var id = fid(path);
    var extra = opts.text ? ' data-text="1" type="text"' : (opts.pct ? ' data-pct="1" type="number" min="0" max="100" step="any" inputmode="decimal"' : ' type="number" min="0" step="any" inputmode="decimal"');
    return '<div class="field"><label for="' + id + '">' + label + "</label>" +
      '<input id="' + id + '" data-path="' + path + '"' + extra + ' value="' + esc(val) + '"' + (opts.ph ? ' placeholder="' + esc(opts.ph) + '"' : "") + ">" +
      (opts.sub ? '<span class="sub">' + opts.sub + "</span>" : "") + "</div>";
  }
  function numSelect(label, path, val, options, sub) {
    var id = fid(path);
    return '<div class="field"><label for="' + id + '">' + label + "</label><select id='" + id + "' data-path='" + path + "' data-num='1'>" +
      options.map(function (n) { return '<option value="' + n + '"' + (Number(val) === n ? " selected" : "") + ">" + n + (n === 1 ? " year" : " years") + "</option>"; }).join("") +
      "</select>" + (sub ? '<span class="sub">' + sub + "</span>" : "") + "</div>";
  }

  function result() { return M.compute(S, CAT); }

  function renderTabs() {
    var tabs = STEPS.map(function (s, i) {
      var n = i + 1;
      var count = n === 2 ? M.vendorIds.filter(function (id) { return S.vendors[id].on; }).length : null;
      return '<button type="button" class="tab' + (n < step ? " done" : "") + '" role="tab" data-go="' + n + '"' + (n === step ? ' aria-current="step"' : "") + "><span class=\"num\">" + (n < step ? ic("check") : n) + "</span>" + s[0] + (count != null ? '<span class="cnt">' + count + "</span>" : "") + "</button>";
    }).join("");
    $("#tabs").innerHTML = '<nav class="tabs-l" aria-label="Steps">' + tabs + '</nav><div class="tabs-r"><span class="lbl">Term</span><b>' + S.customer.term + " yr · " + esc(S.customer.currency) + "</b></div>";
  }
  function tile(k, v, s, cls) { return '<div class="tile"><div class="k">' + k + '</div><div class="v ' + (cls || "") + '">' + v + '</div><div class="s">' + s + "</div></div>"; }
  function renderHero(r) {
    var el = $("#hero"), name = S.customer.name || "This customer";
    if (step < 3) {
      el.className = "hero";
      el.innerHTML = '<div class="hero-l"><div class="eyebrow">Sophos TCO Calculator</div><h1>Compare Sophos with two alternatives</h1>' +
        "<p>A multi-year total cost for any customer: licences, a consumption SIEM, legacy tools you can retire, and the people cost to run it. Load <b>University of Oxford</b> for that scenario.</p>" +
        '<button type="button" class="btn primary" data-newscn>' + ic("plus") + " New scenario</button></div>" +
        '<div class="tiles" aria-live="polite" aria-label="Live totals">' +
        r.vendors.map(function (v) {
          var cls = v.id === "sophos" ? "w" : v.id === "microsoft" ? "teal" : "amber";
          return tile(esc(v.name), v.on ? short(v.total) : "—", v.on ? S.customer.term + "-year total" : "Excluded", cls);
        }).join("") + "</div>";
    } else {
      var soph = r.vendors[0];
      var others = r.vendors.filter(function (v) { return v.id !== "sophos" && v.on; }).map(function (v) { return v.name; });
      el.className = "hero results";
      el.innerHTML = '<div class="hero-top"><div class="hero-l"><div class="eyebrow">Sophos TCO · ' + S.customer.term + "-year comparison</div>" +
        "<h1><em>" + money(soph.total) + "</em> Sophos over " + S.customer.term + " years</h1>" +
        "<p>" + esc(name) + (others.length ? " compared with " + esc(others.join(" and ")) : "") + ". Placeholder prices until you paste the quote.</p></div>" +
        '<span class="status calm"><i></i>Placeholder pricing</span></div><div class="strip">' +
        tile("Sophos " + S.customer.term + "-yr", money(soph.total), "Year 1 " + money(soph.years[0]), "blue") +
        r.vendors.filter(function (v) { return v.id !== "sophos"; }).map(function (v) {
          if (!v.on) return tile("vs " + esc(v.name), "—", "Excluded", "");
          var sophLower = v.savings >= 0;
          return tile("vs " + esc(v.name), money(Math.abs(v.savings)), (sophLower ? "Sophos is lower" : esc(v.name) + " is lower") + " over the term", sophLower ? "teal" : "amber");
        }).join("") +
        tile(soph.replacesLegacy && r.legacyAnnual > 0 ? "Legacy removed" : "Legacy run-cost", money(r.legacyAnnual), soph.replacesLegacy ? "Per year, still in options that keep it" : "Per year, inside options that keep it", "w") +
        "</div>";
    }
  }
  function renderDock(r) {
    var live = r.vendors.map(function (v) {
      return '<span class="d-m"><span>' + esc(v.name) + " " + S.customer.term + "-yr</span><b>" + (v.on ? short(v.total) : "Off") + "</b></span>";
    }).join("");
    $("#dock").innerHTML = '<div class="dock-in">' +
      (step > 1 ? '<button type="button" class="btn ghost" data-go="' + (step - 1) + '">' + ic("left") + " Back</button>" : "<span></span>") +
      '<div class="d-live">' + live + "</div>" +
      (step < 3 ? '<button type="button" class="btn primary" data-go="' + (step + 1) + '">' + (step === 2 ? "View results" : "Next: " + STEPS[step][0]) + " " + ic("right") + "</button>" : '<button type="button" class="btn primary" data-dl>' + ic("download") + " Download report</button>") +
      "</div>";
  }
  function setOut(key, text) {
    var nodes = document.querySelectorAll('[data-out="' + key + '"]');
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = text;
  }
  function fillOutputs(r) {
    setOut("legacy", money(r.legacyAnnual));
    setOut("adhoc", money(M.num(S.people.incidents) * M.num(S.people.adHocIr)));
    r.vendors.forEach(function (v) {
      setOut("vend:" + v.id + ":y1", money(v.years[0] || 0));
      setOut("vend:" + v.id + ":term", money(v.total));
      setOut("people:" + v.id, money(v.parts.people[0]));
      setOut("ir:" + v.id, money(v.parts.ir[0]));
      var sm = v.siem;
      setOut("siem:" + v.id, sm.mode === "consumption"
        ? "Year 1: ingest " + money(sm.ingestAnnual) + " + retention " + money(sm.retentionAnnual) + (S.ingest.growth ? " · grows " + M.pct(S.ingest.growth) + "/yr after year 1" : "")
        : "Year 1 consumption charge " + money(0));
      v.lines.forEach(function (ln, i) {
        setOut("line:" + v.id + ":" + i, money(ln.annual));
        setOut("add:" + v.id + ":" + i, M.n0(ln.additional));
        var credit = "";
        if (ln.unit !== "flat" && ln.credited > 0) credit = M.n0(ln.owned) + " owned excluded (" + money(ln.credited) + "/yr)";
        else if (ln.unit !== "flat" && ln.owned > 0 && ln.credited === 0 && S.vendors[v.id].countRenewals) credit = "Owned licences are included in the cost";
        else if (ln.unit !== "flat" && ln.basis > 0 && ln.owned >= ln.basis && !S.vendors[v.id].countRenewals && ln.qtyMode !== "manual") credit = "Owned covers this estate; additional is 0";
        setOut("credit:" + v.id + ":" + i, credit);
        setOut("basis:" + v.id + ":" + i, ln.unit === "flat" ? "" : (ln.qtyMode === "manual" ? "Manual quantity" : M.n0(ln.basis) + " in the estate"));
      });
    });
  }

  function presetNote() {
    if (!S.note) return "";
    return '<div class="note">' + ic("info") + "<span>" + esc(S.note) + "</span></div>";
  }
  function step1() {
    var c = S.customer, g = S.ingest, L = S.legacy, p = S.people;
    var cur = '<div class="field"><label id="curLbl">Currency</label><div class="chips cur" role="group" aria-labelledby="curLbl">' +
      Object.keys(CAT.currencies).map(function (k) {
        return '<button type="button" class="chip" data-cur="' + k + '" aria-pressed="' + (k === c.currency) + '">' + CAT.currencies[k] + " " + k + "</button>";
      }).join("") + '</div><span class="sub">Symbol only — no FX conversion</span></div>';
    return presetNote() + '<div class="two"><div>' +
      '<section class="card">' + cardHead("Customer estate", "Endpoint and server counts are separate. Per-user lines, such as ITDR, use the user count.") +
      '<div class="grid">' +
      field("Customer name", "customer.name", c.name, { text: true, ph: "e.g. University of Oxford" }) +
      cur +
      numSelect("Term", "customer.term", c.term, [1, 2, 3, 4, 5], "Comparison length") +
      field("Endpoints", "customer.endpoints", c.endpoints, { sub: "Laptops, desktops and other user devices" }) +
      field("Servers", "customer.servers", c.servers, { sub: "Physical, virtual and cloud. Priced apart from endpoints." }) +
      field("Users", "customer.users", c.users, { sub: "People, for per-user lines. Often the same as endpoints." }) +
      "</div></section>" +
      '<section class="card">' + cardHead("Log volume <span class=\"badge cons\">Placeholder</span>", "One ingest figure for the customer. Each vendor then either includes it or charges for it.") +
      '<div class="grid">' +
      field("Daily ingest (GB/day)", "ingest.gbPerDay", g.gbPerDay, { sub: "Placeholder until the customer measures NetFlow and logs" }) +
      field("Retention target (days)", "ingest.retentionDays", g.retentionDays, { sub: "How long this comparison needs to keep data" }) +
      field("Ingest growth (% / year)", "ingest.growth", pctInput(g.growth), { pct: true, sub: "Applied to consumption SIEM only, after year 1" }) +
      "</div></section></div><div>" +
      '<section class="card">' + cardHead("Legacy tooling to retire", "Cost of the environment Sophos can remove. It stays in any option that does not replace it.",
        '<label class="switch"><input type="checkbox" data-path="legacy.on" id="legacyOn"' + (L.on ? " checked" : "") + ' aria-label="Include legacy tooling"><span></span></label>') +
      '<div class="' + (L.on ? "" : "is-off") + '"><div class="grid">' +
      field("Name", "legacy.name", L.name, { text: true, ph: "e.g. NetFlow collectors + Elastic" }) +
      field("Systems", "legacy.systems", L.systems, { sub: "Hosts, collectors or appliances" }) +
      field("Cost per system (" + sym() + " / yr)", "legacy.costPerSystem", L.costPerSystem, { sub: "Placeholder: hosting, maintenance, power" }) +
      field("Subscription (" + sym() + " / yr)", "legacy.subscription", L.subscription, { sub: "Placeholder: Elastic or other log licence" }) +
      field("Staff to operate it (FTE)", "legacy.fte", L.fte, { sub: "Effort that goes away if the tooling is retired" }) +
      field("Loaded cost per FTE (" + sym() + ")", "legacy.fteCost", L.fteCost, { sub: "Salary and on-costs" }) +
      '</div><p class="hint" style="margin-top:12px">Annual run-cost <b data-out="legacy"></b>' + (L.on ? ". Added to every vendor that does not replace this tooling." : ". Switched off — not included for any vendor.") + "</p></div></section>" +
      '<section class="card">' + cardHead("People and incident response", "Shared rates. Each vendor has its own analyst FTE, and either a retainer or this ad-hoc cost.") +
      '<div class="grid">' +
      field("Loaded analyst cost (" + sym() + " / FTE)", "people.analystCost", p.analystCost, { sub: "Used for every vendor’s analyst line" }) +
      field("Incidents a year", "people.incidents", p.incidents, { sub: "Only for vendors on ad-hoc IR" }) +
      field("Ad-hoc IR cost (" + sym() + " / incident)", "people.adHocIr", p.adHocIr, { sub: "Placeholder. Retainer vendors ignore this." }) +
      '</div><p class="hint">Ad-hoc IR at these rates: <b data-out="adhoc"></b> / year.</p></section></div></div>';
  }

  function lineRow(id, line, i) {
    var path = "vendors." + id + ".lines." + i;
    var flat = line.unit === "flat";
    var units = CAT.units.map(function (u) {
      return '<option value="' + u[0] + '"' + (line.unit === u[0] ? " selected" : "") + ">" + esc(u[1]) + "</option>";
    }).join("");
    var add = flat ? '<span class="muted">—</span>' : (line.qtyMode === "manual"
      ? '<input id="' + fid(path + ".additional") + '" data-path="' + path + '.additional" data-manual="1" type="number" min="0" step="any" inputmode="decimal" value="' + esc(line.additional) + '" aria-label="Additional ' + esc(line.name) + '">' +
        '<button type="button" class="link" data-usestate="' + id + ":" + i + '">Use estate size</button>'
      : '<b data-out="add:' + id + ":" + i + '"></b><button type="button" class="link" data-editqty="' + id + ":" + i + '">Edit quantity</button>');
    return '<div class="ln">' +
      '<input id="' + fid(path + ".name") + '" data-path="' + path + '.name" data-text="1" type="text" value="' + esc(line.name) + '" aria-label="Licence name">' +
      '<select id="' + fid(path + ".unit") + '" data-path="' + path + '.unit" aria-label="Unit for ' + esc(line.name) + '">' + units + "</select>" +
      '<input id="' + fid(path + ".price") + '" data-path="' + path + '.price" type="number" min="0" step="any" inputmode="decimal" value="' + esc(line.price) + '" aria-label="Price for ' + esc(line.name) + '">' +
      (flat ? '<span class="muted">—</span>' : '<input id="' + fid(path + ".owned") + '" data-path="' + path + '.owned" type="number" min="0" step="any" inputmode="decimal" value="' + esc(line.owned) + '" aria-label="Already owned ' + esc(line.name) + '">') +
      '<div class="addcell">' + add + '<small data-out="basis:' + id + ":" + i + '"></small><small data-out="credit:' + id + ":" + i + '"></small></div>' +
      '<b class="cost" data-out="line:' + id + ":" + i + '"></b>' +
      '<button type="button" class="icon-btn sm" data-delline="' + id + ":" + i + '" aria-label="Remove ' + esc(line.name) + '">' + ic("trash") + "</button></div>";
  }
  function vendorCard(id) {
    var v = S.vendors[id];
    var on = v.on;
    var switcher = id === "sophos" ? '<span class="pill blue"><i></i>Proposal</span>' :
      '<label class="switch"><input type="checkbox" data-path="vendors.' + id + '.on"' + (on ? " checked" : "") + ' aria-label="Include ' + esc(v.name) + ' in the comparison"><span></span></label>';
    var totals = '<div class="vtot">Year 1 <b data-out="vend:' + id + ':y1"></b><span>' + S.customer.term + '-year <b data-out="vend:' + id + ':term"></b></span></div>';
    var nameInput = '<input id="' + fid("vendors." + id + ".name") + '" class="custom-name" data-path="vendors.' + id + '.name" data-text="1" type="text" value="' + esc(v.name) + '" aria-label="Option name">';
    var lines = v.lines.length ? v.lines.map(function (line, i) { return lineRow(id, line, i); }).join("") :
      '<div class="ln"><span class="muted">No licence lines. SIEM, IR and analyst cost still count.</span></div>';
    var siemExtra = "";
    if (v.siemMode === "consumption") {
      siemExtra = field(sym() + " per GB ingested", "vendors." + id + ".pricePerGb", v.pricePerGb, { sub: "Placeholder. Public cloud rates are often in USD. Lower this to approximate a commitment tier." }) +
        field("Days included before retention charges", "vendors." + id + ".includedRetentionDays", v.includedRetentionDays, { sub: "Sentinel analytics is often 90. Falcon Next-Gen SIEM default is 7. Confirm." }) +
        field(sym() + " per GB-month after that", "vendors." + id + ".retentionPerGbMonth", v.retentionPerGbMonth, { sub: "Placeholder retention rate. Steady-state estimate." });
    } else if (v.siemMode === "included") {
      siemExtra = field("Included window (days)", "vendors." + id + ".includedRetentionDays", v.includedRetentionDays, { sub: "Recorded on the summary. Cost stays zero. Next-Gen SIEM’s published default is 13 months." });
    }
    var siemName = v.siemMode === "none" ? "" : field("SIEM name", "vendors." + id + ".siemName", v.siemName, { text: true });
    var irExtra = v.irMode === "retainer"
      ? field("Retainer (" + sym() + " / year)", "vendors." + id + ".irRetainer", v.irRetainer, { sub: "Placeholder annual retainer" })
      : '<div class="field"><label>Ad-hoc IR this year</label><b data-out="ir:' + id + '"></b><span class="sub">Incidents × cost from the Estate step. No retainer.</span></div>';
    return '<section class="card ' + (id === "sophos" ? "v-sophos" : id === "microsoft" ? "v-microsoft" : "v-crowdstrike") + ' vendor-anchor" id="v-' + id + '">' +
      cardHead(nameInput, v.note ? esc(v.note) : "Rename this option if the bid is a different vendor.", '<div class="card-tools">' + switcher + totals + "</div>") +
      '<div class="' + (on ? "" : "is-off") + '">' +
      '<h3 class="sub-h">Licences <span class="badge cons">Placeholder prices</span></h3>' +
      '<p class="hint">Owned licences are sunk and left out of the cost until you include renewals. Additional follows the estate (endpoints, servers, users, or endpoints + servers) unless you type a quantity.</p>' +
      '<div class="scroll"><div class="lines" role="table"><div class="ln th" role="row"><span>Name</span><span>Unit</span><span>' + sym() + ' / unit / yr</span><span>Owned</span><span>Additional</span><span>Annual</span><span></span></div>' +
      lines + "</div></div>" +
      '<button type="button" class="btn ghost sm" data-addline="' + id + '" style="margin-top:10px">' + ic("plus") + " Add licence line</button>" +
      '<h3 class="sub-h">SIEM and logs</h3><div class="grid">' +
      '<div class="field"><label for="siem_' + id + '">How SIEM is charged</label><select id="siem_' + id + '" data-path="vendors.' + id + '.siemMode">' +
      '<option value="included"' + (v.siemMode === "included" ? " selected" : "") + ">Included — no ingest charge</option>" +
      '<option value="consumption"' + (v.siemMode === "consumption" ? " selected" : "") + ">Consumption — GB/day and retention</option>" +
      '<option value="none"' + (v.siemMode === "none" ? " selected" : "") + ">No SIEM in this option</option></select></div>" +
      siemName + siemExtra +
      '</div><p class="hint siem-live" data-out="siem:' + id + '"></p>' +
      '<h3 class="sub-h">People, response, legacy</h3><div class="grid">' +
      '<div class="field"><label for="ir_' + id + '">Incident response</label><select id="ir_' + id + '" data-path="vendors.' + id + '.irMode">' +
      '<option value="retainer"' + (v.irMode === "retainer" ? " selected" : "") + ">Annual retainer</option>" +
      '<option value="adhoc"' + (v.irMode === "adhoc" ? " selected" : "") + ">Ad-hoc, per incident</option></select></div>" +
      irExtra +
      field("Analyst effort (FTE)", "vendors." + id + ".analystFte", v.analystFte, { sub: 'Costs <b data-out="people:' + id + '">—</b> / year at the shared loaded cost' }) +
      field("One-time, year 1 (" + sym() + ")", "vendors." + id + ".oneTime", v.oneTime, { sub: "Migration or onboarding. 0 = none." }) +
      '</div><div class="checks">' +
      '<label class="chk"><input type="checkbox" data-path="vendors.' + id + '.replacesLegacy"' + (v.replacesLegacy ? " checked" : "") + "> This option replaces the legacy tooling</label>" +
      '<label class="chk"><input type="checkbox" data-path="vendors.' + id + '.countRenewals"' + (v.countRenewals ? " checked" : "") + "> Also charge for renewing already-owned licences</label>" +
      "</div></div></section>";
  }
  function step2() {
    var jumps = M.vendorIds.map(function (id) {
      return '<a class="chip" href="#v-' + id + '">' + esc(S.vendors[id].name) + "</a>";
    }).join("");
    return presetNote() + '<div class="chips jump">' + jumps + "</div>" + M.vendorIds.map(vendorCard).join("");
  }

  function chartSVG(r) {
    var vs = r.vendors.filter(function (v) { return v.on; });
    var term = r.term, max = 1;
    vs.forEach(function (v) { v.years.forEach(function (n) { if (n > max) max = n; }); });
    var W = 720, H = 250, left = 78, bottom = 32, top = 14, right = 8;
    var iw = W - left - right, ih = H - top - bottom, gW = iw / term;
    var barW = Math.max(8, Math.min(28, (gW * 0.74) / Math.max(1, vs.length)));
    var out = ['<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Annual cost by vendor">'];
    for (var t = 0; t <= 4; t++) {
      var val = max * (1 - t / 4), y = top + ih * (t / 4);
      out.push('<line class="gl" x1="' + left + '" y1="' + y + '" x2="' + (W - right) + '" y2="' + y + '"/>');
      out.push('<text class="ax" x="' + (left - 8) + '" y="' + (y + 4) + '" text-anchor="end" font-size="11">' + esc(short(val)) + "</text>");
    }
    for (var yi = 0; yi < term; yi++) {
      var gx = left + yi * gW;
      vs.forEach(function (v, vi) {
        var h = (v.years[yi] / max) * ih;
        var x = gx + (gW - vs.length * barW) / 2 + vi * barW;
        var y = top + ih - h;
        out.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(2, barW - 4).toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" rx="3" fill="' + (COLORS[v.id] || "#6a7595") + '"><title>' + esc(v.name) + " year " + (yi + 1) + " " + esc(money(v.years[yi])) + "</title></rect>");
      });
      out.push('<text class="ax" x="' + (gx + gW / 2) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="12">Year ' + (yi + 1) + "</text>");
    }
    out.push("</svg>");
    return out.join("");
  }
  function legend(r) {
    return '<div class="legend">' + r.vendors.filter(function (v) { return v.on; }).map(function (v) {
      return '<span><i style="background:' + (COLORS[v.id] || "#6a7595") + '"></i>' + esc(v.name) + "</span>";
    }).join("") + "</div>";
  }
  function yearTable(r, print) {
    var head = "<tr><th></th>" + r.vendors[0].years.map(function (_, i) { return '<th class="r">Year ' + (i + 1) + "</th>"; }).join("") + '<th class="r">' + r.term + "-year</th></tr>";
    var body = r.vendors.map(function (v) {
      if (!v.on) return "<tr><td>" + esc(v.name) + '</td><td colspan="' + (r.term + 1) + '">Excluded from this comparison</td></tr>';
      return "<tr><td>" + esc(v.name) + "</td>" + v.years.map(function (n) { return '<td class="r">' + money(n) + "</td>"; }).join("") + '<td class="r tot">' + money(v.total) + "</td></tr>";
    }).join("");
    var gaps = r.vendors.filter(function (v) { return v.on && v.id !== "sophos"; }).map(function (v) {
      return '<tr class="key"><td>Saving vs ' + esc(v.name) + "</td>" + v.savingsByYear.map(function (g) {
        return '<td class="r ' + (g > 0 ? "pos" : g < 0 ? "neg" : "") + '">' + money(g) + "</td>";
      }).join("") + '<td class="r tot ' + (v.savings > 0 ? "pos" : v.savings < 0 ? "neg" : "") + '">' + money(v.savings) + "</td></tr>";
    }).join("");
    var table = '<div class="scroll"><table class="t3"><thead>' + head + "</thead><tbody>" + body + gaps + "</tbody></table></div>";
    if (print) return table;
    return '<section class="card">' + cardHead("Cost by year", "A positive saving means Sophos costs less than that option. A negative saving means Sophos costs more.") + table + "</section>";
  }
  function breakdown(r) {
    var head = "<tr><th>Year 1</th>" + r.vendors.map(function (v) { return "<th class=\"r\">" + esc(v.name) + "</th>"; }).join("") + "</tr>";
    var rows = PARTS.map(function (p) {
      return "<tr><td>" + p[1] + "</td>" + r.vendors.map(function (v) {
        return '<td class="r">' + (v.on ? money(v.parts[p[0]][0]) : "—") + "</td>";
      }).join("") + "</tr>";
    }).join("");
    var total = "<tr class='tot'><td>Year 1 total</td>" + r.vendors.map(function (v) {
      return '<td class="r">' + (v.on ? money(v.years[0]) : "—") + "</td>";
    }).join("") + "</tr>";
    return '<section class="card">' + cardHead("What the year-1 cost is made of", "Licences stay flat. Only consumption SIEM grows with ingest.") +
      '<div class="scroll"><table class="t3"><thead>' + head + "</thead><tbody>" + rows + total + "</tbody></table></div></section>";
  }
  function linesDetail(r) {
    var blocks = r.vendors.filter(function (v) { return v.on; }).map(function (v) {
      var rows = v.lines.map(function (ln) {
        var qty = ln.unit === "flat" ? "Annual amount" : (M.n0(ln.billQty) + " × " + money(ln.price));
        var note = ln.credited > 0 ? " " + M.n0(ln.owned) + " owned excluded (" + money(ln.credited) + "/yr)." : "";
        return '<div class="lrow"><div class="ll"><span>' + esc(ln.name) + "<small>" + qty + note + "</small></span><b>" + money(ln.annual) + "</b></div></div>";
      }).join("");
      var sm = v.siem.mode === "consumption"
        ? '<div class="lrow"><div class="ll"><span>' + esc(v.siem.name) + "<small>Ingest " + money(v.siem.ingestAnnual) + " + retention " + money(v.siem.retentionAnnual) + "</small></span><b>" + money(v.siem.ingestAnnual + v.siem.retentionAnnual) + "</b></div></div>"
        : '<div class="lrow"><div class="ll"><span>' + esc(v.siem.name) + "<small>" + (v.siem.mode === "included" ? "Ingest included — no GB charge" : "No SIEM in this option") + "</small></span><b>" + money(0) + "</b></div></div>";
      return "<h3 class=\"sub-h\">" + esc(v.name) + "</h3>" + rows + sm;
    }).join("");
    return '<section class="card">' + cardHead("Licence lines", "Additional quantity × placeholder unit price. Owned licences show here only as a credit when they are excluded.") + blocks + "</section>";
  }
  function assumptions(r) {
    var kind = { placeholder: ["cons", "Placeholder"], fact: ["fact", "Scenario"], check: ["check", "Check"] };
    var items = r.assumptions.map(function (a) {
      var k = kind[a.kind] || kind.placeholder;
      return '<li><span class="badge lead ' + k[0] + '">' + k[1] + "</span>" + esc(a.text) + "</li>";
    }).join("");
    return '<section class="card">' + cardHead("Assumptions to validate", "Take this list to the quote and the customer. Placeholder rows are not list prices.") + '<ul class="tp">' + items + "</ul></section>";
  }
  function methodCard() {
    var sources = CAT.sources.map(function (s) {
      var link = s.url ? ' <a href="' + esc(s.url) + '">' + esc(s.url) + "</a>" : "";
      return "<li id=\"src-" + s.id + "\"><b>[" + s.id + "]</b> " + esc(s.text) + link + "</li>";
    }).join("");
    return '<details class="card adv method"><summary><span><b>How the numbers are calculated</b><small>Licences, consumption SIEM, legacy tooling, and what is left out</small></span></summary>' +
      "<p>A vendor’s cost for a year is licences + SIEM + incident response + analyst effort + legacy tooling that vendor does not replace + a one-time cost in year 1. The term total adds those years. The saving versus a competitor is that competitor’s term total minus Sophos. Positive means Sophos costs less.</p>" +
      "<p>Owned licences are sunk: they are not in the total unless “renew already-owned licences” is on. Additional licences follow the estate (endpoints, servers, users, or endpoints + servers, minus owned) until you type a quantity.</p>" +
      "<p>Included SIEM has no per-GB charge. Consumption SIEM is GB/day × 365 × £/GB, plus retention on the days beyond the included window: GB/day × extra days × £/GB-month × 12. That retention figure is a steady state (a full extra window, held all year). The first year is cheaper in practice while the archive fills. Ingest grows after year 1; licences, people, IR and legacy do not. Commitment-tier discounts are not a separate tier — lower the £/GB rate to approximate one.</p>" +
      "<p>Analyst effort is a cost of running the option, not a soft benefit and not a headcount reduction. Currency changes the symbol only.</p>" +
      "<ol>" + sources + "</ol></details>";
  }
  function step3() {
    var r = result();
    var paras = r.narrative.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
    var summary = '<section class="card sum">' + cardHead("Summary to share", "Plain language for an email or a leave-behind. It repeats the placeholder warning.",
      '<button type="button" class="btn sm" data-copy>' + ic("export") + " Copy summary</button>") + paras + "</section>";
    var chart = '<section class="card">' + cardHead("Annual cost", "Each bar is that option’s full year: licences, SIEM, people, IR and any legacy tooling it still runs.") +
      chartSVG(r) + legend(r) + "</section>";
    return presetNote() + summary + chart + yearTable(r) + breakdown(r) + linesDetail(r) + assumptions(r) + methodCard();
  }

  function renderStep() { $("#step").innerHTML = [null, step1, step2, step3][step](); }
  function refresh() {
    var r = result();
    renderTabs();
    renderHero(r);
    renderDock(r);
    fillOutputs(r);
    persist();
    return r;
  }
  function render() { renderStep(); refresh(); }
  function rerender() {
    var y = window.scrollY, id = document.activeElement && document.activeElement.id;
    render();
    window.scrollTo(0, y);
    if (id) { var el = document.getElementById(id); if (el) el.focus(); }
  }
  function go(n) {
    step = n;
    render();
    window.scrollTo(0, 0);
    var main = $("#main");
    if (main && main.focus) main.focus({ preventScroll: true });
  }
  function newScenario() {
    if (!window.confirm("Clear this scenario and start again?")) return;
    S = M.defaultState(CAT);
    go(1);
    toast("New scenario. Load University of Oxford from the menu, or type an estate.");
  }

  function buildPrint() {
    var r = result(), soph = r.vendors[0];
    var cards = '<div class="ps-cards"><div><span>Sophos ' + r.term + '-year TCO</span><b>' + money(soph.total) + "</b></div>" +
      r.vendors.filter(function (v) { return v.id !== "sophos"; }).map(function (v) {
        if (!v.on) return "<div><span>vs " + esc(v.name) + "</span><b>Excluded</b></div>";
        var lower = v.savings >= 0;
        return "<div><span>" + (lower ? "Sophos lower vs " : "Sophos higher vs ") + esc(v.name) + "</span><b>" + money(Math.abs(v.savings)) + "</b></div>";
      }).join("") + "</div>";
    var paras = r.narrative.map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("");
    var checks = r.assumptions.filter(function (a) { return a.kind !== "fact"; }).map(function (a) { return "<li>" + esc(a.text) + "</li>"; }).join("");
    $("#printSummary").innerHTML = '<div class="ps-head"><h1>' + esc(S.customer.name || "Customer") + " — " + r.term + '-year TCO</h1><p>Placeholder assumptions, not a quote. ' + esc(S.customer.currency) + " symbol only.</p></div>" +
      cards + "<h2>Summary</h2>" + paras + "<h2>Cost by year</h2>" + yearTable(r, true) +
      "<h2>Assumptions still to validate</h2><ul>" + checks + "</ul>" +
      '<p class="ps-small"><b>Not a price list.</b> Unit prices, GB/day, retention rates and FTE counts are placeholders until they are replaced with the Sophos quote, the customer’s agreements and a measured ingest volume. Owned licences are excluded unless renewals are switched on. Consumption SIEM retention is a steady-state estimate.</p>';
  }

  function onInput(e) {
    var t = e.target;
    if (!t || !t.getAttribute || !t.getAttribute("data-path")) return;
    if (t.type === "checkbox" || t.tagName === "SELECT") return;
    applyControl(t);
    refresh();
  }
  function onChange(e) {
    var t = e.target;
    if (!t || !t.getAttribute || !t.getAttribute("data-path")) return;
    if (t.type === "number" || t.type === "text" || t.type === "search") return;
    applyControl(t);
    rerender();
  }
  function onClick(e) {
    var b = e.target.closest("button, a");
    if (!b) return;
    var d = b.dataset;
    if (d.go) { go(M.num(d.go, 1)); return; }
    if (d.newscn != null) { newScenario(); return; }
    if (d.dl != null) { buildPrint(); window.print(); return; }
    if (d.cur) { S.customer.currency = d.cur; rerender(); return; }
    if (d.addline) {
      var v = S.vendors[d.addline];
      if (!v || v.lines.length >= 12) { toast("Twelve licence lines is the maximum"); return; }
      var idx = v.lines.length;
      v.lines.push({ id: "l" + Date.now().toString(36), name: "Additional module", unit: "endpoint", price: 0, owned: 0, qtyMode: "estate", additional: 0 });
      rerender();
      var inp = document.getElementById(fid("vendors." + d.addline + ".lines." + idx + ".name"));
      if (inp) { inp.focus(); inp.select(); }
      return;
    }
    if (d.delline) {
      var bits = d.delline.split(":");
      S.vendors[bits[0]].lines.splice(Number(bits[1]), 1);
      rerender();
      return;
    }
    if (d.editqty) {
      var q = d.editqty.split(":");
      var line = S.vendors[q[0]].lines[Number(q[1])];
      var fig = M.lineFigures(line, S.customer, S.vendors[q[0]].countRenewals);
      line.qtyMode = "manual";
      line.additional = fig.additional;
      rerender();
      var box = document.getElementById(fid("vendors." + q[0] + ".lines." + q[1] + ".additional"));
      if (box) { box.focus(); box.select(); }
      return;
    }
    if (d.usestate) {
      var u = d.usestate.split(":");
      S.vendors[u[0]].lines[Number(u[1])].qtyMode = "estate";
      rerender();
      return;
    }
    if (d.copy != null) {
      var text = result().summaryText;
      var done = function () { toast("Summary copied"); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text, done); });
      else fallbackCopy(text, done);
    }
  }
  function fallbackCopy(text, done) {
    var ta = document.createElement("textarea");
    ta.value = text; document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); done(); } catch (e) { toast("Could not copy — select the summary instead"); }
    ta.remove();
  }

  function savedAll() { try { return JSON.parse(localStorage.getItem(LS_SAVED) || "{}"); } catch (e) { return {}; } }
  function renderSaved() {
    var all = savedAll(), names = Object.keys(all).sort();
    $("#savedList").innerHTML = names.length ? names.map(function (n) {
      return "<li><span>" + esc(n) + "<br><small>" + esc(new Date(all[n].savedAt).toLocaleString("en-GB")) + '</small></span><span><button type="button" class="btn small" data-load="' + esc(n) + '">Load</button> <button type="button" class="btn light small" data-del="' + esc(n) + '">Delete</button></span></li>';
    }).join("") : "<li><small>No saved scenarios yet.</small></li>";
  }
  function initToolbar() {
    var ps = $("#presetSel");
    CAT.presets.forEach(function (p) { var o = document.createElement("option"); o.value = p.id; o.textContent = p.name; ps.appendChild(o); });
    ps.addEventListener("change", function () {
      if (!ps.value) return;
      var id = ps.value; ps.value = "";
      S = M.presetState(CAT, id);
      go(3);
      toast("Scenario loaded. Prices, GB/day and FTE counts are placeholders.");
    });
    var th = $("#btnTheme");
    function applyTheme(t) {
      document.documentElement.setAttribute("data-theme", t);
      th.innerHTML = ic(t === "dark" ? "sun" : "moon");
      th.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
    }
    var savedTheme = null;
    try { savedTheme = localStorage.getItem(LS_THEME); } catch (e) { /* ignore */ }
    applyTheme(savedTheme === "dark" ? "dark" : "light");
    th.addEventListener("click", function () {
      var t = dark() ? "light" : "dark";
      applyTheme(t);
      try { localStorage.setItem(LS_THEME, t); } catch (e) { /* ignore */ }
    });
    $$("[data-ic]").forEach(function (el) { el.innerHTML = ic(el.getAttribute("data-ic")); });
    $("#btnNew").addEventListener("click", newScenario);
    $("#btnPrint").addEventListener("click", function () { buildPrint(); window.print(); });
    window.addEventListener("beforeprint", buildPrint);
    $("#btnShare").addEventListener("click", function () { $("#shareUrl").value = shareUrl(); $("#dlgShare").showModal(); $("#shareUrl").select(); });
    $("#btnCopy").addEventListener("click", function () {
      var u = $("#shareUrl"); u.select();
      var done = function () { toast("Link copied"); };
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(u.value).then(done, function () { document.execCommand("copy"); done(); });
      else { document.execCommand("copy"); done(); }
    });
    $("#btnScenarios").addEventListener("click", function () { renderSaved(); $("#saveName").value = S.customer.name || ""; $("#dlgScenarios").showModal(); });
    $("#btnSave").addEventListener("click", function () {
      var n = $("#saveName").value.trim() || S.customer.name || "Scenario";
      var all = savedAll(); all[n] = { savedAt: Date.now(), state: S };
      try { localStorage.setItem(LS_SAVED, JSON.stringify(all)); toast("Saved “" + n + "”"); } catch (e) { toast("Could not save — use Export"); }
      renderSaved();
    });
    $("#savedList").addEventListener("click", function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var all = savedAll();
      if (b.dataset.load && all[b.dataset.load]) { $("#dlgScenarios").close(); S = M.sanitize(all[b.dataset.load].state, CAT); go(3); toast("Loaded “" + b.dataset.load + "”"); }
      if (b.dataset.del) { delete all[b.dataset.del]; localStorage.setItem(LS_SAVED, JSON.stringify(all)); renderSaved(); }
    });
    function doExport() {
      var blob = new Blob([JSON.stringify({ app: "sophos-roi-calculator", catalog: CAT.version, exportedAt: new Date().toISOString(), state: S }, null, 2)], { type: "application/json" });
      var a = document.createElement("a"); a.href = URL.createObjectURL(blob);
      a.download = "sophos-tco-" + (S.customer.name || "scenario").replace(/[^\w-]+/g, "-").toLowerCase() + ".json";
      document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    }
    $("#btnExport").addEventListener("click", doExport);
    $("#btnExport2").addEventListener("click", doExport);
    $("#fileImport").addEventListener("change", function (e) {
      var f = e.target.files && e.target.files[0]; if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var o = JSON.parse(rd.result), raw = o.state || o;
          if (raw && raw.lines && !raw.vendors) toast("That file uses the previous calculator and was not loaded");
          else { $("#dlgScenarios").close(); S = M.sanitize(raw, CAT); go(3); toast("Imported " + f.name); }
        } catch (err) { toast("Not a valid scenario file"); }
        e.target.value = "";
      };
      rd.readAsText(f);
    });
    $$("dialog [data-close]").forEach(function (b) { b.addEventListener("click", function () { b.closest("dialog").close(); }); });
    window.addEventListener("hashchange", function () {
      if (location.hash.indexOf("#s=") !== 0) return;
      try {
        var raw = decodeState(location.hash.slice(3));
        if (raw && raw.vendors && raw.vendors.sophos && JSON.stringify(M.sanitize(raw, CAT)) !== JSON.stringify(S)) {
          S = M.sanitize(raw, CAT); step = 3; render();
        }
      } catch (e) { /* ignore */ }
    });
  }

  document.addEventListener("keydown", function (e) {
    if (!e.target.matches || !e.target.matches('[role="tab"]')) return;
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    var tabs = $$('[role="tab"]'), i = tabs.indexOf(e.target);
    if (i < 0) return;
    var n = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    n.focus(); n.click();
  });

  S = loadInitial();
  $("#main").addEventListener("input", onInput);
  $("#main").addEventListener("change", onChange);
  document.addEventListener("click", onClick);
  initToolbar();
  render();
  window.__roi = {
    state: function () { return JSON.parse(JSON.stringify(S)); },
    result: function () { return result(); },
    step: function () { return step; }
  };
})();
