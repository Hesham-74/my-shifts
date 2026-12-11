# My Shifts: project guide

## The owner
- Runs Pizza King restaurants in Ireland (Tralee and Drogheda).
- Speaks Egyptian Arabic: reply in simple Egyptian Arabic.
- Uses an **iPhone only**, with no computer and no terminal. Do every technical step yourself. Explain anything he must do as iPhone steps.
- The product is being sold to other restaurants as a monthly-subscription SaaS. Pizza King is the first customer (company id `legacy`).

## What this repo is
- **One product with two front ends**, on Netlify site `my-shifts-app` (https://my-shifts-app.netlify.app). The domain `myshifts.ie` is being connected.
- **Every push to `main` deploys live.**

| Path | What |
|---|---|
| `site/index.html` | **Staff app "My Shifts"** (`/`): employees sign in with phone + own code. Edit this file directly |
| `site/manager/index.html` | **Manager app** (`/manager/`, internal name "Weekly Staff Pay"): owner / manager / supervisor accounts. **Built file. Do not edit by hand** |
| `src/manager/` | Sources of the manager app: `weekly-staff-pay.html` (base), `fb_sync.js` (sync, accounts, roles, payslips, report, salary, hour requests…), `premium.css` (theme), `tt_rows.js` (timetable), `build.py` |
| `netlify/functions/api.mjs` | All endpoints at `/api/*` |
| `netlify/functions/remind.mjs` | Hourly: payslip repeat / notice / release + email, daily "record hours" reminder |
| `netlify/functions/notify.mjs` | Every 5 min: batched "your times changed" pushes |
| `netlify/lib/` | `tenant.mjs` (Blobs per business), `payslip-pdf.mjs`, `payslip-roll.mjs`, `report-pdf.mjs` |
| `site/privacy`, `terms`, `support`, `delete-account` | Static legal pages |

**Rebuild the manager app after editing `src/manager/*`:** `python3 src/manager/build.py` (writes `site/manager/index.html`). `build.py` applies text replacements to the base file and asserts each one matches exactly once.

When you change a front end, bump the service worker cache name so phones pick up the new version: `site/sw.js` (`my-shifts-vN`) or `site/manager/sw.js` (`staff-pay-vN`).

## Architecture in one breath
- **Storage:** Netlify Blobs.
  - Global stores: `accounts`, `sessions`, `companies`, `phones`, `config/vapid`.
  - Per-business stores, key prefix `<cid>/` (`legacy` uses no prefix): `backup/latest` (the whole records document: staff, weeks, branches, settings), `schedules`, `pins`, `subs`, `seen`, `asks`, `payslips`, `fixes`, `config`.
- **Manager app:**
  - Saves locally first, then `PUT /api/sync` with `baseRev` (409 = stale, adopt and retry).
  - Polls `GET /api/data` every 20 s.
  - Pay is computed in the browser (`rowsFor`, `shiftMin`, `monthStats`).
- **Roles:** owner > manager > supervisor.
  - Supervisors never see or change money: the server strips it with `noMoney()` and merges their saves.
  - Employees are not accounts: their login is phone (last 9 digits) + code.
- **Notifications:** Web Push (VAPID). **Email:** Resend (env `RESEND_API_KEY`, domain `mail.myshifts.info`). **PDFs:** pdf-lib.

## Rules that must hold
- No secrets in the repo. The repo is public; keys only go in Netlify env vars.
- Supervisors never see rates, pay, bank, cash or salary. Employees never see other people's hours or pay; coworker **names** only.
- PPS numbers are masked in emailed PDFs.
- Never use real staff data in screenshots or tests; use fictional demo data.
- Don't drop features. A full audit (screens, API, data model, role matrix, known issues) was written on 9 Dec 2026; ask the owner for `MYSHIFTS_STAFFPAY_AUDIT.zip` if you need it.

## Where things stand (Dec 2026)
- **Done:**
  - Accounts and roles, branches, long leave, weekly salary option.
  - Batched shift-change notifications, read receipts.
  - Hour-correction requests from staff, coworker names on shifts, staff hours per shift/week/month.
  - Payslips: editor, weekly auto-repeat, email PDF, import.
  - Weekly report (PDF/Excel), month CSV.
  - Store-ready manifest with screenshots.
- **Next:**
  1. Connect `myshifts.ie`: Netlify Domain management + GoDaddy DNS (A `@` 75.2.60.5, CNAME `www` → my-shifts-app.netlify.app) + `support@myshifts.ie` forwarding.
  2. Google Play: PWABuilder Android package, package id `ie.myshifts.app`; put the generated `assetlinks.json` at `site/.well-known/assetlinks.json`; closed test with 12 testers for 14 days.
  3. Create demo accounts for store reviewers (a fake business and a fake employee).
  4. iOS: needs a cloud Mac build (e.g. Codemagic) and native push. Apple rejects plain website wrappers.
- **Open:**
  - Help chat (AI or contact form): not decided.
  - Stripe subscriptions: not built; `companies.plan` is unused.
  - Legal pages need the business's legal name and address.
- **Known issues still open** (from the audit):
  - All records in one growing document (daily backup copies are now pruned after 90 days by `remind.mjs`, 03:00 UTC).
  - `POST /api/enter` still names the employers when one phone is with several businesses (needed for the choice); it is limited to 30 lookups an hour per connection.
  - PDFs can't print Arabic names.
- **Fixed 11 Dec 2026:** `enter` no longer gives the employer's name before the code (it comes with `/api/schedule`); bank is capped at the week's pay so cash never goes below zero (`bankSet` keeps what was typed); the daily reminder lists only the branch the phone had selected when it was turned on (all branches: grouped by branch).
