# Sophos TCO Calculator

A multi-year total-cost calculator for **Sophos Sales and SE teams**. It compares a Sophos proposal with two alternatives (Microsoft and CrowdStrike by default; rename either one) for any customer.

- **Three steps:** 1) Estate, log volume, legacy tooling and people rates, 2) Vendor licences and SIEM, 3) Results.
- **Results:** cost per vendor for each year and over the term (1–5 years), the saving versus each alternative, a bar chart, a year-1 breakdown, a seller summary (copy, print, share link, JSON export).
- **Generic.** Endpoint and server counts are separate. Each licence line is per endpoint, per server, per user, per device (endpoints + servers), or one annual amount. Already-owned licences can be sunk (left out) or renewed. SIEM is either included or consumption-priced from GB/day and retention.
- **Load example → University of Oxford** fills the scenario below. Every price, the GB/day figure and the FTE counts in that preset are **placeholders**, not list prices.
- **Offline.** No CDNs and no build step. Open `index.html`, or use the Cloudflare deploy. `node tools/build-single-file.js` still bundles one HTML file.
- **Same theme.** Navy hero, white cards, light/dark, inline SVG only.

> **Important:** nothing in this tool is a Sophos quote or another vendor’s price list. Replace the placeholders with the quote, the customer’s agreements and a measured ingest volume before you share the numbers. The currency symbol does not convert money.

## Quick start

1. Open `index.html`.
2. Choose **University of Oxford** from **Load example**, or type an estate in step 1.
3. On **Vendors**, edit unit prices, owned licences, SIEM charging, analyst FTE, the IR retainer (or ad-hoc), and whether that option retires the legacy tooling.
4. On **Results**, read the summary, copy it, or use **Download report** / **Share link** / **Export**.

## Project structure

```
index.html          App shell (no inline scripts)
css/styles.css      Theme, layout, print
js/catalog.js       Currencies, starter defaults, Oxford preset, sources  ← edit prices here
js/model.js         TCO maths (also runs in Node)
js/app.js           Steps, persistence, share link, print summary
tests/model.test.js Node test for the model
tools/build-single-file.js  Bundle one offline HTML file
src/worker.js       Cloudflare email gate (unchanged)
wrangler.jsonc      Worker + assets config (unchanged)
```

## How a year is costed

For each vendor, for each year of the term:

| Piece | Rule |
|---|---|
| Licences | Billed quantity × unit price. **Additional** follows the estate minus **owned**, until you type a quantity. Owned licences are excluded (sunk) unless **Also charge for renewing already-owned licences** is on. |
| SIEM | **Included:** £0, whatever the GB/day figure is. **Consumption:** GB/day × 365 × £/GB, plus retention on the days beyond the included window (GB/day × extra days × £/GB-month × 12). That retention figure is a steady state. Ingest grows after year 1; licences do not. Commitment discounts are not a separate tier — lower the £/GB rate to approximate one. **None:** £0. |
| Incident response | An annual retainer, or incidents × the ad-hoc cost from step 1. |
| Analysts | FTE × the shared loaded cost. This is a cost of running the option, not a headcount saving. |
| Legacy tooling | Systems × cost per system + subscription + FTE × cost. Added only when that vendor does **not** replace the tooling. |
| One-time | Year 1 only (migration / onboarding). |

**Saving vs an alternative** = that option’s term total − the Sophos term total. Positive means Sophos costs less.

Sophos stays in the comparison. Either alternative can be switched off. Rename an alternative if the bid is a different vendor and edit its lines.

## University of Oxford preset

Facts from the scenario (edit them if the estate differs):

- 50,000 endpoints and 10,000 servers, 3-year term, GBP.
- Users are set **equal to endpoints (50,000)** so ITDR has a quantity. Change this if the identity count is different.
- Sophos proposal: XDR (endpoints and servers priced apart), Next-Gen SIEM, ITDR, and an IR retainer. Ingest is **included** (no £/GB).
- Microsoft: 20,000 Microsoft 365 A5 licences already owned. The line is priced on **endpoints + servers (60,000)**, so **40,000 additional** licences are costed and the 20,000 owned are excluded. Sentinel is consumption-priced. Incident response is ad-hoc. Legacy tooling stays.
- CrowdStrike: per-endpoint, per-server and identity lines, plus a consumption SIEM and a retainer. Legacy tooling stays.
- Legacy estate: custom NetFlow on **120** systems, plus Elastic. Sophos replaces it; the others do not, until you tick the box.

### Placeholder assumptions to validate

These are the Oxford starting numbers. They are **not** list prices, education agreement prices, or a measured ingest volume. Change them in the form (or in `presets` in `js/catalog.js`) before anyone treats the totals as a case.

| Input | Oxford starting value |
|---|---|
| Sophos XDR | £42 / endpoint / year |
| Sophos XDR servers | £75 / server / year |
| Sophos Next-Gen SIEM | £10 / endpoint-or-server / year, ingest included |
| Sophos included window | 365 days (published Next-Gen SIEM default is 13 months — the field is editable and does not add a £/GB charge) |
| Sophos ITDR | £6 / user / year |
| Sophos IR retainer | £50,000 / year |
| Sophos analyst effort | 3.0 FTE |
| Loaded cost | £70,000 / FTE / year (analysts and legacy staff) |
| Microsoft 365 A5 | £48 / additional licence / year |
| A5 renewals | Off — 20,000 owned licences are sunk and excluded |
| Microsoft Sentinel | £3.00 / GB ingested, 90 days included, then £0.08 / GB-month |
| Daily ingest | 250 GB/day, retention target 365 days, volume +10% / year |
| Ad-hoc IR | 6 incidents × £35,000 (used for Microsoft) |
| Microsoft analyst effort | 5.0 FTE |
| Microsoft replaces NetFlow/Elastic | No |
| CrowdStrike endpoint / server / identity | £55 / £100 / £8 per year |
| Falcon Next-Gen SIEM | £2.20 / GB, 7 days included, then £0.10 / GB-month |
| CrowdStrike IR retainer | £70,000 / year |
| CrowdStrike analyst effort | 4.0 FTE |
| CrowdStrike replaces NetFlow/Elastic | No |
| Legacy cost per system | £2,500 / year × 120 systems |
| Elastic (or other) subscription | £80,000 / year |
| Legacy operations | 2.0 FTE |

On these placeholders the 3-year totals are about **Sophos £12.03m**, **Microsoft £10.12m** (Sophos higher, because the A5 placeholder is low and 20k licences are excluded) and **CrowdStrike £16.08m** (Sophos lower). Sentinel year 1 is about **£340k** of ingest plus retention at 250 GB/day, and the legacy estate is **£520k/year** inside Microsoft and CrowdStrike only. Move GB/day, the A5 rate, or the Sophos unit prices and the ranking changes. That is the point of the placeholders.

## Test

```bash
node tests/model.test.js
node tests/auth.test.mjs   # email gate: unchanged
```

`tests/model.test.js` locks the Oxford quantities (40,000 additional A5, Sophos ingest at £0, legacy only on the options that keep it) and the consumption formula.

Scenarios saved by the previous product-line calculator do not load. Share links and browser saves use a new key (`sophosRoi.current.v2`).

## Sign-in gate and audit log (Cloudflare deployment)

The hosted copy at **https://roi.thinkhub.dev** runs behind a small Cloudflare Worker (`src/worker.js`). Every request, including CSS and JS, goes through the Worker first (`assets.run_worker_first: true`).

**How sign-in works**
- Visitors without a session see a sign-in page that asks for a work email.
- Only addresses ending in exactly `@sophos.com` are accepted (case-insensitive, trimmed). Lookalikes such as `@sophos.com.evil`, `@uk.sophos.com` or `@evilsophos.com` are rejected with a friendly message, and the attempt is logged.
- On success the Worker sets `roi_session`, an **HMAC-SHA256 signed** cookie (`HttpOnly; Secure; SameSite=Lax`, **7 days**) carrying the email and expiry. The signing key is the `SESSION_SECRET` Worker secret.
- The calculator header shows **"Signed in as name@sophos.com"** with a **Sign out** button (injected server-side with HTMLRewriter). Sign out is `/auth/logout`.
- Rotating `SESSION_SECRET` signs everyone out.

> **Limitation:** there is no email verification. Anyone who types any `@sophos.com` address gets in, and the log records what they typed. Treat this as a "speed bump + audit trail", not strong authentication. For real identity, put **Cloudflare Access** (one-time PIN to @sophos.com addresses, or Sophos' SSO/IdP) in front of `roi.thinkhub.dev`, or add an emailed one-time code to this Worker.

**What is logged** (D1 database `roi-audit`, table `audit_log`, times in UTC)

| outcome | when |
|---|---|
| `allowed` | successful sign-in |
| `denied` | rejected sign-in (`detail`: `domain_not_allowed`, `invalid_format`, `empty`) |
| `view` | a signed-in user loads a calculator page (HTML only, not every asset) |
| `logout` | sign out |
| `admin_view` / `admin_denied` | audit log opened / refused |

Each row has `ts`, `email`, `outcome`, `ip` (CF-Connecting-IP), `country`, `city`, `user_agent`, `path`, `detail` and `is_test`. The sign-in page tells users that this is recorded.

**Viewing and exporting the log**
- Open **https://roi.thinkhub.dev/admin/audit?key=ADMIN_KEY** once. The key is swapped for a 12-hour admin cookie and removed from the address bar. Or send it as an `X-Admin-Key` header.
- Alternatively, list admin addresses in the `ADMIN_EMAILS` var in `wrangler.jsonc` (comma-separated); those users can open `/admin/audit` when signed in. It is empty by default.
- Filters: `?days=30` (default), `&outcome=denied`, `&email=jane`, `&limit=1000`, `&tests=1` to include rows marked as tests.
- **Download CSV** button, or `/admin/audit?format=csv` with the same filters. Cells that start with `= + - @` are prefixed with `'` so spreadsheets don't run them as formulas.
- From the CLI: `npx wrangler d1 execute roi-audit --remote --command "SELECT * FROM audit_log ORDER BY id DESC LIMIT 50"`.
- Rows are kept until you delete them, for example: `DELETE FROM audit_log WHERE ts < date('now','-365 days')`.

**Deploying with Wrangler**
```bash
npx wrangler d1 migrations apply roi-audit --remote   # first time only (already applied)
npx wrangler secret put SESSION_SECRET                # long random string, e.g. `openssl rand -base64 48`
npx wrangler secret put ADMIN_KEY                     # key for /admin/audit
npx wrangler deploy
```
Secrets are never committed. `wrangler deploy` keeps existing secrets.

## Host on GitHub Pages

1. Push this repo to GitHub, for example `github.com/Ritssin/sophos-roi-calculator`:
   ```bash
   git remote add origin https://github.com/Ritssin/sophos-roi-calculator.git
   git push -u origin main
   ```
2. On GitHub, go to **Settings → Pages → Build and deployment**. Set **Source: Deploy from a branch**, **Branch: `main` / `(root)`**, then click **Save**.
3. After about a minute the app is live at `https://ritssin.github.io/sophos-roi-calculator/`. Share links work there too, because the state is in the URL `#hash`.

> Consider making the repository **private** (GitHub Pages on private repos needs a paid plan). GitHub Pages has **no sign-in gate**; use the Cloudflare deployment for gated access.

## Privacy

The calculator itself sends nothing to a server: all inputs stay in the browser. The hosted copy logs sign-ins and page views (see *Sign-in gate and audit log*). Otherwise, nothing leaves the browser. Saved scenarios use `localStorage`, and share links carry the inputs in the URL fragment, which browsers do not send to servers. Avoid putting sensitive customer data in links you share publicly.

## Disclaimer

This is an internal sales-enablement estimate tool, not an official Sophos price list or quote. Third-party product names and trademarks belong to their owners. No Sophos logos are included.
