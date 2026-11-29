// Sophos ROI Calculator - email gate + audit log (Cloudflare Worker in front of static assets).
// Every request runs through here first (assets.run_worker_first = true).
import {
  isAllowedEmail, looksLikeEmail, normaliseEmail, createSession, readSession,
  signToken, verifyToken, safeEqual, parseCookies, safeNext,
} from "./auth.js";

const SESSION_COOKIE = "roi_session";
const ADMIN_COOKIE = "roi_admin";
const SESSION_TTL = 7 * 24 * 3600; // 7 days
const ADMIN_TTL = 12 * 3600;        // 12 hours

const SEC_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};
const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (err) {
      console.error("worker error", err && err.stack || err);
      return html(errorPage("Something went wrong. Please try again."), 500);
    }
  },
};

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) return html(errorPage("Sign-in is not configured (SESSION_SECRET missing)."), 503);

  if (path === "/auth/login") {
    if (request.method !== "POST") return redirect("/");
    return login(request, env, ctx, url);
  }
  if (path === "/auth/logout") return logout(request, env, ctx);
  if (path === "/robots.txt") return text("User-agent: *\nDisallow: /\n");

  const cookies = parseCookies(request.headers.get("Cookie"));
  const session = await readSession(cookies[SESSION_COOKIE], secret);

  if (path === "/admin/audit" || path === "/admin/audit/") return adminAudit(request, env, ctx, url, session, cookies);

  if (!session) {
    if (request.method === "GET" || request.method === "HEAD") {
      if (isNavigation(request, path)) return html(signInPage({ next: path + url.search }), 200);
      return text("Sign-in required", 401);
    }
    return text("Sign-in required", 401);
  }

  // Signed in: serve the calculator.
  const res = await env.ASSETS.fetch(request);
  const out = new Response(res.body, res);
  out.headers.set("Cache-Control", "private, no-store");
  for (const [k, v] of Object.entries(SEC_HEADERS)) out.headers.set(k, v);
  const ct = out.headers.get("Content-Type") || "";
  if (ct.includes("text/html")) {
    // Log page views (HTML documents actually served), not every CSS/JS request.
    if (res.status === 200 && request.method === "GET") {
      ctx.waitUntil(audit(env, request, { email: session.email, outcome: "view", path }));
    }
    return injectUser(out, session.email);
  }
  return out;
}

function isNavigation(request, path) {
  const dest = request.headers.get("Sec-Fetch-Dest");
  if (dest) return dest === "document";
  return path === "/" || path.endsWith(".html") || !/\.[a-z0-9]{1,8}$/i.test(path);
}

async function login(request, env, ctx, url) {
  // CSRF: browsers send Origin on POST; reject cross-site submissions.
  const origin = request.headers.get("Origin");
  if (origin && origin !== url.origin) return text("Bad origin", 403);

  let email = "", next = "/";
  try {
    const form = await request.formData();
    email = String(form.get("email") || "");
    next = safeNext(String(form.get("next") || "/"));
  } catch {
    return html(signInPage({ error: "Please enter your work email address." }), 400);
  }
  const norm = normaliseEmail(email).slice(0, 254);

  if (!isAllowedEmail(norm)) {
    const reason = !norm ? "empty" : looksLikeEmail(norm) ? "domain_not_allowed" : "invalid_format";
    ctx.waitUntil(audit(env, request, { email: norm || null, outcome: "denied", path: "/auth/login", detail: reason }));
    const msg = reason === "domain_not_allowed"
      ? "Sorry, this calculator is only available to Sophos colleagues. Please use your @sophos.com email address."
      : "That doesn't look like a valid email address. Please use your @sophos.com work email.";
    return html(signInPage({ error: msg, email: norm, next }), 403);
  }

  const token = await createSession(norm, env.SESSION_SECRET, SESSION_TTL);
  ctx.waitUntil(audit(env, request, { email: norm, outcome: "allowed", path: "/auth/login" }));
  return redirect(next, [cookie(SESSION_COOKIE, token, SESSION_TTL)]);
}

async function logout(request, env, ctx) {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const session = await readSession(cookies[SESSION_COOKIE], env.SESSION_SECRET);
  if (session) ctx.waitUntil(audit(env, request, { email: session.email, outcome: "logout", path: "/auth/logout" }));
  return html(signInPage({ info: "You have been signed out." }), 200, [cookie(SESSION_COOKIE, "", 0), cookie(ADMIN_COOKIE, "", 0, "/admin")]);
}

// ---------------- Admin: audit log viewer + CSV export ----------------
async function adminAudit(request, env, ctx, url, session, cookies) {
  const admins = String(env.ADMIN_EMAILS || "").split(/[,\s]+/).map(normaliseEmail).filter(Boolean);
  let ok = !!(session && admins.includes(session.email));
  const setCookies = [];

  if (!ok) {
    const adminTok = await verifyToken(cookies[ADMIN_COOKIE], env.SESSION_SECRET);
    if (adminTok && adminTok.typ === "a") ok = true;
  }
  const supplied = request.headers.get("X-Admin-Key") || url.searchParams.get("key");
  if (!ok && supplied && env.ADMIN_KEY && (await safeEqual(supplied, env.ADMIN_KEY))) {
    ok = true;
    const now = Math.floor(Date.now() / 1000);
    setCookies.push(cookie(ADMIN_COOKIE, await signToken({ typ: "a", iat: now, exp: now + ADMIN_TTL }, env.SESSION_SECRET), ADMIN_TTL, "/admin"));
    if (url.searchParams.has("key")) {
      // Drop the key from the address bar / history.
      const clean = new URL(url); clean.searchParams.delete("key");
      return redirect(clean.pathname + clean.search, setCookies);
    }
  }
  if (!ok) {
    ctx.waitUntil(audit(env, request, { email: session ? session.email : null, outcome: "admin_denied", path: url.pathname, detail: supplied ? "bad_key" : "no_key" }));
    return html(errorPage("You don't have access to the audit log.", true), 403);
  }

  const days = clampInt(url.searchParams.get("days"), 1, 3650, 30);
  const limit = clampInt(url.searchParams.get("limit"), 1, 50000, 1000);
  const outcome = url.searchParams.get("outcome") || "";
  const emailQ = normaliseEmail(url.searchParams.get("email") || "");
  const hideTests = url.searchParams.get("tests") !== "1";
  const since = new Date(Date.now() - days * 86400000).toISOString();

  let sql = "SELECT id, ts, email, outcome, ip, country, city, user_agent, path, detail, is_test FROM audit_log WHERE ts >= ?";
  const args = [since];
  if (outcome) { sql += " AND outcome = ?"; args.push(outcome); }
  if (emailQ) { sql += " AND email LIKE ?"; args.push("%" + emailQ + "%"); }
  if (hideTests) sql += " AND is_test = 0";
  sql += " ORDER BY id DESC LIMIT ?"; args.push(limit);
  const { results = [] } = await env.DB.prepare(sql).bind(...args).all();

  const fmt = url.searchParams.get("format");
  ctx.waitUntil(audit(env, request, { email: session ? session.email : null, outcome: "admin_view", path: url.pathname, detail: fmt === "csv" ? "csv" : "html" }));

  if (fmt === "csv") {
    const cols = ["id", "ts", "email", "outcome", "ip", "country", "city", "user_agent", "path", "detail", "is_test"];
    const lines = [cols.join(",")].concat(results.map((r) => cols.map((c) => csvCell(r[c])).join(",")));
    return new Response(lines.join("\r\n") + "\r\n", {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="roi-audit-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store", ...SEC_HEADERS },
    });
  }

  const summary = await env.DB.prepare(
    "SELECT outcome, COUNT(*) AS n, COUNT(DISTINCT email) AS users FROM audit_log WHERE ts >= ?" + (hideTests ? " AND is_test = 0" : "") + " GROUP BY outcome ORDER BY n DESC"
  ).bind(since).all();
  return html(adminPage({ rows: results, summary: summary.results || [], days, limit, outcome, emailQ, hideTests, qs: url.search }), 200, setCookies);
}

// ---------------- Audit ----------------
// is_test is never set from a request (so nobody can hide their own rows); mark test rows afterwards with SQL.
async function audit(env, request, { email, outcome, path, detail = null }) {
  if (!env.DB) return;
  const cf = request.cf || {};
  try {
    await env.DB.prepare(
      "INSERT INTO audit_log (ts, email, outcome, ip, country, city, user_agent, path, detail, is_test) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      new Date().toISOString(), email, outcome,
      request.headers.get("CF-Connecting-IP"), cf.country || null, cf.city || null,
      (request.headers.get("User-Agent") || "").slice(0, 512), String(path || "").slice(0, 512), detail, 0
    ).run();
  } catch (err) {
    console.error("audit insert failed", err && err.message);
  }
}

// ---------------- Helpers ----------------
function cookie(name, value, maxAge, path = "/") {
  return `${name}=${value}; Path=${path}; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
function redirect(location, cookies = []) {
  const h = new Headers({ Location: location, "Cache-Control": "no-store" });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(null, { status: 303, headers: h });
}
function html(body, status = 200, cookies = []) {
  const h = new Headers({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": PAGE_CSP, ...SEC_HEADERS });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(body, { status, headers: h });
}
function text(body, status = 200) {
  return new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...SEC_HEADERS } });
}
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function csvCell(v) {
  if (v == null) return "";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralise spreadsheet formula injection
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function clampInt(v, min, max, dflt) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
}

function injectUser(res, email) {
  const initials = email.split("@")[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("") || "S";
  return new HTMLRewriter()
    .on(".who .avatar", { element(el) { el.setInnerContent(initials); el.setAttribute("title", "Signed in as " + email); } })
    .on(".who-t", {
      element(el) {
        el.setInnerContent(`<small>Signed in as</small><b data-signed-in>${esc(email)}</b>`, { html: true });
      },
    })
    .on(".who", {
      element(el) {
        el.after(
          `<a href="/auth/logout" class="signout" style="display:inline-flex;align-items:center;height:34px;padding:0 14px;border-radius:999px;` +
          `border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.06);color:#d6defa;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap">Sign out</a>`,
          { html: true }
        );
      },
    })
    .transform(res);
}

// ---------------- Pages (match the calculator's navy/blue style) ----------------
const BASE_CSS = `
:root{--navy:#0b1640;--blue:#2f46f0;--blue-d:#2434c9;--bg:#eef1f7;--card:#fff;--line:#e2e7f1;--ink:#0f1a3a;--muted:#6a7595;--red:#d6343b;--green:#0a8f5a;--teal:#2dd4bf;
--font:ui-sans-serif,-apple-system,BlinkMacSystemFont,"Segoe UI Variable","Segoe UI",Inter,Roboto,"Helvetica Neue",Arial,sans-serif}
@media (prefers-color-scheme:dark){:root{--bg:#080d28;--card:#111a42;--line:#212c5e;--ink:#e9edfb;--muted:#95a2cb;--red:#ff6b72;--green:#3ddc97}}
*{box-sizing:border-box}body{margin:0;font-family:var(--font);color:var(--ink);background:var(--bg);font-size:14.5px;line-height:1.5;-webkit-font-smoothing:antialiased}
.topbar{background:linear-gradient(90deg,#0a1238,#0f1d5c 60%,#0b1640);color:#fff;border-bottom:1px solid rgba(255,255,255,.08)}
.topbar-in{max-width:1280px;margin:0 auto;padding:0 28px;height:62px;display:flex;align-items:center;justify-content:space-between}
.logo{display:flex;align-items:center;gap:14px}.wm{font-weight:800;font-size:20px;letter-spacing:.2em}.vr{width:1px;height:22px;background:rgba(255,255,255,.25)}.app{font-size:13px;color:#aab6e0}
.topbar a{color:#c9d3f5;font-size:13px}
a{color:var(--blue)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--blue);background:var(--blue);color:#fff;border-radius:999px;padding:11px 20px;font-weight:650;cursor:pointer;font-size:15px;font-family:inherit;box-shadow:0 8px 20px rgba(47,70,240,.35);text-decoration:none}
.btn:hover{background:var(--blue-d)}.btn.ghost{background:var(--card);color:var(--ink);border-color:var(--line);box-shadow:none;font-size:13.5px;padding:7px 14px}
input,select{font:inherit;color:inherit;height:44px;border:1px solid var(--line);border-radius:10px;background:var(--card);padding:8px 12px;width:100%}
input:focus,select:focus{outline:none;border-color:var(--blue);box-shadow:0 0 0 3px rgba(47,70,240,.16)}
`;

function shell(title, inner, extraCss = "", right = "") {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark"><title>${esc(title)}</title><style>${BASE_CSS}${extraCss}</style></head><body>
<header class="topbar"><div class="topbar-in"><div class="logo"><span class="wm">SOPHOS</span><span class="vr"></span><span class="app">ROI Calculator</span></div><div>${right}</div></div></header>
${inner}</body></html>`;
}

function signInPage({ error = "", info = "", email = "", next = "/" } = {}) {
  const css = `
.wrap{min-height:calc(100vh - 62px);display:grid;place-items:center;padding:32px 20px}
.card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:22px;box-shadow:0 10px 30px rgba(11,22,64,.12);overflow:hidden}
.hero{padding:28px 32px 24px;color:#fff;background:radial-gradient(500px 220px at 100% -30%,rgba(47,70,240,.6),transparent 65%),linear-gradient(135deg,#0a1238 0%,#12206a 55%,#0b1640 100%)}
.eyebrow{font-size:11.5px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--teal);margin-bottom:8px}
h1{margin:0;font-size:24px;line-height:1.2;font-weight:760;letter-spacing:-.01em}.hero p{margin:8px 0 0;color:#aeb9e0;font-size:14px}
form{padding:24px 32px 28px;display:grid;gap:14px}label{font-weight:650;font-size:13.5px}
.msg{margin:0;padding:10px 12px;border-radius:10px;font-size:13.5px}.err{background:rgba(214,52,59,.1);color:var(--red);border:1px solid rgba(214,52,59,.25)}
.ok{background:rgba(10,143,90,.1);color:var(--green);border:1px solid rgba(10,143,90,.25)}
.hint{margin:0;color:var(--muted);font-size:12.5px}.btn{width:100%}`;
  return shell("Sign in · Sophos ROI Calculator", `<main class="wrap"><div class="card">
<div class="hero"><div class="eyebrow">Sophos internal</div><h1>Sign in to the ROI Calculator</h1><p>For Sophos Sales and SE teams. Enter your work email to continue.</p></div>
<form method="post" action="/auth/login" autocomplete="on" novalidate>
${error ? `<p class="msg err" role="alert">${esc(error)}</p>` : ""}${info ? `<p class="msg ok" role="status">${esc(info)}</p>` : ""}
<label for="email">Work email</label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="firstname.lastname@sophos.com" value="${esc(email)}" required autofocus maxlength="254">
<input type="hidden" name="next" value="${esc(safeNext(next))}">
<button class="btn" type="submit">Continue</button>
<p class="hint">Only @sophos.com addresses can sign in. Sign-ins and page views are recorded in an audit log (email, time, IP address, approximate location and browser).</p>
</form></div></main>`, css);
}

function errorPage(message, showSignIn = false) {
  const css = `.wrap{max-width:560px;margin:60px auto;padding:0 20px}.card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:28px}`;
  return shell("Sophos ROI Calculator", `<main class="wrap"><div class="card"><h1 style="margin:0 0 8px;font-size:22px">${esc(message)}</h1>${showSignIn ? `<p><a href="/">Back to the calculator</a></p>` : ""}</div></main>`, css);
}

function adminPage({ rows, summary, days, limit, outcome, emailQ, hideTests, qs }) {
  const css = `.page{max-width:1280px;margin:0 auto;padding:22px 28px 40px}h1{font-size:22px;margin:0 0 4px}.sub{color:var(--muted);margin:0 0 16px}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:end;background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-bottom:14px}
.bar label{display:grid;gap:4px;font-size:12px;font-weight:650;color:var(--muted)}.bar input,.bar select{height:36px;width:auto;min-width:120px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.chip{background:var(--card);border:1px solid var(--line);border-radius:999px;padding:5px 12px;font-size:13px}
.tbl{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:auto}table{border-collapse:collapse;width:100%;font-size:13px}
th,td{padding:8px 10px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{position:sticky;top:0;background:var(--card);font-size:11.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}
td.ua{max-width:320px;color:var(--muted);font-size:12px;word-break:break-word}.o{font-weight:650}.o-denied,.o-admin_denied{color:var(--red)}.o-allowed{color:var(--green)}
.test{font-size:11px;background:rgba(184,110,0,.12);color:#b86e00;border-radius:6px;padding:1px 6px;margin-left:4px}.btn{padding:8px 16px;font-size:13.5px;box-shadow:none}`;
  const params = new URLSearchParams(qs); params.set("format", "csv");
  const opts = ["", "allowed", "denied", "view", "logout", "admin_view", "admin_denied"]
    .map((o) => `<option value="${o}"${o === outcome ? " selected" : ""}>${o || "All outcomes"}</option>`).join("");
  const body = rows.map((r) => `<tr><td>${esc(r.ts)}</td><td>${esc(r.email || "")}${r.is_test ? '<span class="test">test</span>' : ""}</td><td class="o o-${esc(r.outcome)}">${esc(r.outcome)}</td>
<td>${esc(r.ip || "")}</td><td>${esc([r.city, r.country].filter(Boolean).join(", "))}</td><td>${esc(r.path || "")}</td><td>${esc(r.detail || "")}</td><td class="ua">${esc(r.user_agent || "")}</td></tr>`).join("");
  const chips = summary.map((s) => `<span class="chip"><b>${esc(s.outcome)}</b> ${s.n} · ${s.users} user${s.users === 1 ? "" : "s"}</span>`).join("");
  return shell("Audit log · Sophos ROI Calculator", `<div class="page"><h1>Audit log</h1><p class="sub">Last ${days} day${days === 1 ? "" : "s"} · newest first · times in UTC · showing ${rows.length} of max ${limit}</p>
<form class="bar" method="get"><label>Days<input type="number" name="days" min="1" max="3650" value="${days}"></label>
<label>Outcome<select name="outcome">${opts}</select></label><label>Email contains<input type="text" name="email" value="${esc(emailQ)}" placeholder="name@sophos.com"></label>
<label>Max rows<input type="number" name="limit" min="1" max="50000" value="${limit}"></label>
<label style="flex-direction:row;display:flex;align-items:center;gap:6px;height:36px"><input type="checkbox" name="tests" value="1" style="width:16px;height:16px;min-width:0"${hideTests ? "" : " checked"}>Include test rows</label>
<button class="btn" type="submit">Apply</button><a class="btn ghost" href="?${esc(params.toString())}">Download CSV</a></form>
<div class="chips">${chips || '<span class="chip">No events in this range</span>'}</div>
<div class="tbl"><table><thead><tr><th>Time (UTC)</th><th>Email</th><th>Outcome</th><th>IP</th><th>Location</th><th>Path</th><th>Detail</th><th>User agent</th></tr></thead><tbody>${body || '<tr><td colspan="8">No rows.</td></tr>'}</tbody></table></div></div>`,
    css, `<a href="/">Calculator</a>`);
}
