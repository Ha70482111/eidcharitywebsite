# Eid Charity website — notes for Claude

Dynamic charity website with an admin dashboard. Owner communicates in Egyptian Arabic; reply in Arabic, keep steps simple (non-technical user).

## Stack
- `client/` — React 19 + Vite. Public site (`src/site/`) and admin dashboard at `/admin` (`src/admin/`).
  - `src/shared/sectionTypes.js` — section types and their admin form fields (single source of truth).
  - `src/site/sections.jsx` — one React component per section type (`SECTION_COMPONENTS`).
- `php/` — backend, plain PHP 7.4+ with PDO/MySQL, no dependencies. `php/api/index.php` holds all routes.
  - Tables are created automatically (`eid_ensure_schema` in `php/api/db.php`); first-run installer at `/admin` writes `api/config.php`.
  - Content is JSON in `sections.content` / `section_items.content` — new fields usually need no schema change.
  - `tools/seed.js` → `php/api/seed.json` (only used for an empty database).
  - Sub-pages: `pages` table + `sections.page_id` (NULL = home page); public at `/page/<slug>`. `tools/pages.js` (old-site content) is imported once into any database by `eid_import_pages` (guarded by the `pages_imported` setting).
- Gift page «أغلى هدية» at `/gift` (`client/src/site/GiftPage.jsx`, card in `GiftCard.jsx`): texts and occasions come from the home page's `gift` section (added once by `eid_add_gift`), projects are the `/donate` campaigns. The recipient opens `/gift/card?g=<base64url JSON>`; nothing is stored server-side.
- Forms («تطوع معنا» `/page/volunteer`, «كن شريكًا» `/page/partnerships`): section type `form`, its items are the fields. Visitors post to `/api/forms/<section id>`; entries go to the `form_entries` table and show in `/admin#/entries` (الطلبات الواردة), with an optional e-mail via `notify_email`.
- Roles (`php/api/access.php`): `admins.role` is `manager` (everything; existing accounts) or `editor`. An editor's `perms.menu` holds menu item ids; each item and everything under it gives the content its link opens (`/page/<slug>` → the whole sub-page; `#anchor`, `/gift`, `/donate` → those home-page sections only). `authorize()` runs before every `/api/admin` route and denies anything not listed for editors; new admin routes are manager-only unless added there. Managers handle accounts in `/admin#/account`.
- Payments (`php/api/payments.php`): SkipCash. Keys are in `api/skipcash.php` on the server (copy of `skipcash.sample.php`, never in git). When ready, sections with no `donate_action_url` get `/pay`; `mode` sandbox shows it only to a browser with the test cookie set from `/admin#/donations`. `/pay` (`client/src/site/PayPage.jsx`) → `POST /api/pay` → SkipCash → `/pay/result`; a donation (`donations` table) turns paid only from the signed `/api/pay/webhook` or SkipCash's own GET answer. QAR and one-time only; monthly needs SkipCash's recurring payments.
- Receipts (`php/api/receipts.php`, سند قبض): a donation that turns paid gets the next gapless number from `receipt_series` (`EID-<year>-000001`, `TEST-…` for sandbox) in `donations.receipt_no`; never renumber or delete it. Donors open `/pay/receipt?ref=<ref>` (`client/src/site/ReceiptPage.jsx`, prints as one A4 page) and get it by e-mail through PHP `mail()`. Signer, stamp, note and e-mail addresses: the `receipt` setting, edited in `/admin#/donations`.
- Donor accounts (`php/api/donors.php`; `/account` in `client/src/site/AccountPage.jsx`, and the guest / new account / sign-in choice on `/pay`): optional, `donors` table, sign-in in the httpOnly cookie `eid_donor` (never an admin token). `donations.donor_id` is set when the donor is signed in, or by `donor_link()` for earlier guest donations: only the same e-mail after the e-mailed link was confirmed inside the account, or the same phone/e-mail from the same browser within 24 hours (`guest_key`). Never link on an unconfirmed e-mail or phone alone. Its e-mails use `eid_mail()` when that exists, else PHP `mail()`.
- Donation reports (`php/api/reports.php`; `/admin#/donations` tabs in `client/src/admin/Donation*.jsx`, charts in `charts.jsx`): `/api/admin/donations/report`, `/list` and `/projects`, all with `from`/`to` (Qatar days) and `test=1` for sandbox payments, which never mix with real ones. A donation counts on `paid_at`, else `created_at`; collected money is status `paid` only. A project's `raised` is typed by the owner and is not changed by payments, so the two are shown apart. `donations.gateway` keeps SkipCash's own answer (no personal data) for the network, finish time and reason; `POST /api/admin/donations/fill` completes older payments before an export. Excel files are real .xlsx written by `client/src/admin/xlsx.js`; the payments file keeps the owner's 17 columns in their order, new ones go at the end. The repository is public: never put real donors' data in code, tests or images.
- Cases «حالات تراحم» (`php/api/cases.php`; `client/src/site/Cases.jsx`; `/admin#/cases` in `client/src/admin/CasesPage.jsx`): items of the one `cases` section, listed on the home page and at `/cases`; each opens `/donate/<id>` and is paid like a campaign (`EID_PROJECT_TYPES`). `case_content()` checks every save and gives the next case number. Editors need the `cases` permission (`admins.perms`), which gives the cases and nothing else. The home page's old campaigns section is marked `until_cases`: it shows only while no case is visible. `raised` is typed by the owner, as for campaigns. Never add sample cases to the seed or a live database, and never put real people's data in the repository.
- Hosting: HostMonster shared cPanel (no Node.js). Site lives at `https://eid.hifzalnaema.com` (document root `/home3/hifzalna/eid.hifzalnaema.com/`).

## Workflow
1. Edit on `main`. Run `npm test` (PHP API tests, SQLite) before pushing.
2. Push to `main` → GitHub Actions tests, builds, and publishes `production` branch (`public/` + `.cpanel.yml`).
3. Owner deploys in cPanel: Git Version Control → Manage → Pull or Deploy → Update from Remote → (F5) → Deploy HEAD Commit.

## Rules
- Content changes (texts, images, menu, sections) are done by the owner in `/admin` — no code needed.
- Placeholder links (empty or `#`) are hidden on the site (`live()` in `client/src/site/lang.jsx`): menu/footer/top-bar links and buttons disappear, cards stay but are not clickable. They show up once the owner sets a link. Labels that have a page or a donations search are filled by `eid_link_pages` (map in `eid_page_link_map`); a new pass needs a new guard setting (e.g. `pages_linked_2`).
- Items with an empty image show a default illustration from `client/public/placeholders/` (topic picked by keywords in `client/src/site/placeholder.jsx`) with a tiny "AI-generated illustrative image" note. The illustrations show no people (keep it that way: content must be Islamically appropriate). A real image set in /admin replaces it.
- Never remove or rename existing JSON content keys without migrating data; the live database already has content.
- Keep API responses and routes backward compatible with the deployed admin.
- Accessibility: gold text on light backgrounds uses `GT` (#7E6124); gold on dark backgrounds uses `G` (#B69D67); keep 44px touch targets and visible focus.
- Receipt e-mails go out through `php/api/mailer.php`: the mailbox in `api/smtp.php` on the server (copy of `smtp.sample.php`, never in git), or PHP `mail()` without it.

## Brand identity
- Source: brand guide PDF ("identty eid charity ENG.pdf"). Palette: Maroon #8A0047, Old Gold #9B782D, White; text navy #003049.
- Logos in `client/public/`: `logo.svg` (main lockup), `logo-light.svg` (white text, for dark backgrounds), `logo-mark.svg` (symbol only, favicon/admin).
- Fonts: brand fonts are Lusail (Arabic) and Neue Regrade (Latin); the site uses `var(--font)` (set in `client/index.html`) with Readex Pro as the web fallback.
