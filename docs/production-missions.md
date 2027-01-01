# Momty production backlog

Use this list for sequencing. The audit, soft-launch, pilot release, V3 and launch operations notes remain supporting evidence. The owner’s production-only instructions supersede earlier preview, demo, sample catalog and dated launch plans. Work on existing main only. For each increment run `npm run build`, push the tested commit to main, and verify the production alias before proceeding. Compare the full GitHub main SHA with `GET /api/version`, require healthy database status at `/api/health`, and check the affected routes. A missing SHA or a successful Git push alone leaves release verification open.

## 00 · Reconciliation and first release

- Baseline `21fbad7028ccb8082112659771b3a8f7b496ae77` matched GitHub main and the clean cloud checkout. Evidence covers this conversation, repository history and mission documents. Separate private task histories have not been provided.
- Retain main’s bilingual navigation, managed taxonomy, requests and archival behavior. The older `de9c8b16b375cc4d4aeeb751ba143b8f621d3174` uses a different category schema and predates current moderation and department rules. Do not replay its migration. Confirm whether nested categories and independent navigation visibility are still wanted.
- Adapt `4120c2a78627469eda488bd0de3fb74669cd52fc` for optional moderated videos on merchant and Momty products. Keep the current Event Services restrictions and staff review. Apply the appropriate migration once after checking the target and migration history. For Supabase run `20261231120000_product_videos.sql` in a transaction. For SQLite use `0025_product_videos.sql`. Confirm the application role can read and write the private table. Upload controls appear when the table exists. Check playback, replacement, moderation and removal with authorized listings.
- Record deployment SHA and production checks in the release report. Never seed production.

## Buyer experience · release order

GitHub main and production matched at `46d2b522d769546a15e529b20b42791ab0fef9f6` before this sequence. The public health check reported a connected database. Keep the existing marketplace, Arabic default, visual identity, merchant and staff tools, account boundaries, and finance controls. The transaction and readiness checks below apply to each affected release.

1. **Performance.** Existing bag storage, scroll restoration, parallel catalog reads and lazy product images remain. This increment limits home and related queries to eight and four cards, prioritizes the mobile hero, defers fixture scripts, overlaps review and product requests and revalidates static assets. Account, stock, prices and quotes stay uncached. Follow up on repeated bag reads, slow account lookups and loading transitions with populated catalog measurements.
2. **Smart basket.** Admin → Settings → Smart basket (`/admin?tab=basket`) sets a single minimum in whole SYP applied independently to each shop, including Momty stock. Zero is the default and turns it off. Preview an arbitrary subtotal locally, then explicitly confirm before saving. Every change appends a revision to the existing marketplace audit history. Conflicting edits require review. Saving never enables checkout. The bag shows live progress after saving quantity changes, based on current offer prices before delivery. Quotes and new orders enforce the rule, including previously saved bags. Accepted orders retain their original terms. Next, add delivery benefits with an explicit funder per shipment, relevant in-budget suggestions and quick additions with variant selection. Preserve the actual carrier fee and account for the subsidy separately in receipts, returns and seller balances.
3. **Discovery.** Reuse the newest-first catalog, department, age, budget and stock filters, variant information, active offers and related cards. Add explicit new arrivals and campaign views, brand, size and gender filters, opt-in preferences, recently viewed and complementary products. Rank best sellers using actual fulfilled sales adjusted for returns. Hide unsupported claims when evidence is sparse.
4. **Checkout.** Reuse saved addresses, exact area selection, per-shop fees and manual COD. Show item subtotal, savings, delivery and payable total before confirmation. Add server-validated promotion codes with funding, expiry, eligibility, redemption limits and replay protection. Evaluate verified phone checkout with expiring codes, abuse limits, account linking and private order retrieval before enabling guest access. Preserve cancellation and return rules.
5. **Engagement.** Keep favorites, purchase-verified reviews, scoped notifications and tracking. Add public product sharing without session data, consent and opt-out for reminders, and explainable recommendations using current catalog facts.
6. **Analytics.** Define denominators and retention before collection. Deduplicate cart and checkout events and associate recommendations and qualifying delivery offers with confirmed orders. Track add-to-basket, conversion, abandonment after a defined window, average order value by currency, recommendation and delivery benefit conversion, and field page performance. Exclude staff, tests and replays. Never substitute benchmark results for real buyer metrics.

Future assistant integration should consume the same structured search inputs (budget, age, needs), live availability, exact variant prices and authoritative shipment quotes. Any basket proposal needs buyer confirmation and revalidation. No AI calls or automatic orders.

### Performance evidence

Run `npm run build` then `node scripts/measure-home.cjs` from the repository with Playwright available to Node and system Chromium (override with `CHROMIUM_PATH`). Five cold Arabic loads use an empty disposable SQLite database, 390 × 844 CSS pixels at DPR 2, gzip text responses, 150 ms latency and 1.6 Mbps download. Compare under similar machine load.

| Local measurement | Baseline | Optimized |
| --- | ---: | ---: |
| Subresource requests | 22 | 19 |
| Encoded subresource bodies, bytes | 600,662 | 392,808 |
| Hero response body, bytes | 213,512 | 56,860 |
| Median hero response end from navigation, ms | 3,588 | 989 |

The timing measures the image response only. Actual production LCP, real-device performance and conversion remain unmeasured. The build checks HTML flag isolation and script revalidation. The marketplace tests exercise both feed limits and unchanged catalog search on SQLite and embedded PostgreSQL.

## 01 · Marketplace

- Existing tests exercise seller agreements, approval, rejection and correction, listings, photos, variants, stock, buyer search, favorites, verified reviews, notifications, campaigns, offers and financial statements. Verify these in the three authorized accounts, including bag persistence after login, cross-shop isolation and bilingual error recovery. Resolve specific failures once reproduced.
- Verify registration, email verification, Google sign-in and password recovery. Obtain approved bilingual terms and privacy text and implement versioned buyer acceptance with timestamp and account evidence. Seller agreement signatures are separate.
- Retain the two-photo minimum, existing listing assistance and Arabic filters. Verify real merchant inventory only after owner clearance. Confirm assisted editing and search quality with actual seller feedback.

## 02 · Transaction acceptance

- Run one connected disposable manual COD journey with two sellers from order and reservation through acceptance, preparation, pickup, delivery, independent cash confirmation, receipt allocation, partial return, inspection, refund, restock and settlement. Existing suites cover these operations across multiple cases. Capture one order’s complete ledger, both seller balances, fees, commission and zero unexplained variance.
- Verify cancellation before acceptance and support escalation afterwards, last-unit races, replay conflicts, immutable receipt caps, authorization and exactly-once stock changes. Separate delivery from cash. Keep real refunds, payouts and carrier operations subject to independently verified receipts and approval.

## 03 · Production readiness

- Verify Arabic RTL and English at 360 and 390 px including signed-in journeys, forms, media, navigation, errors and empty states. Confirm production hides fixtures. Keep Event Services paused with staff review available.
- Verify migrations and private schema permissions, session revocation, recovery, admin access, alert delivery, redacted logs, backups and a documented restore test. Confirm support ownership, two real approved shops with active agreements, reviewed stock, daily order limits, staffed escalation, settlement and refusal policies. Keep checkout controlled until commercial and operational sign-off.

## 04 · Joud

- Preserve manual operations, seller pickup attestation and invalidation, dated quotes, separate cash evidence and the existing server client. Seller approval alone cannot activate pickup. Obtain written API contracts for sender activation, area IDs, package limits, currency, current tariff validity, cancellation, returns, statuses and COD remittance.
- Complete durable booking identities, ambiguous timeout reconciliation, authenticated updates, duplicate handling, cancellation, reverse pickup and receipt matching against documented provider behavior. Test offline. Keep live calls disabled and credentials server-side until explicitly authorized.

### 1 January 2027 · connected transaction acceptance

The staff **Launch readiness** workspace (Operations → Launch readiness) is read-only and bilingual. It exposes existing readiness counts, the actual checkout state, configured manual rates even while checkout is paused, outstanding collection, support/commission configuration, and Joud tariff/settlement verification. A configured rate, count or code deployment is not commercial authorization. Manual shipments that are ready for pickup no longer imply an automatic carrier booking. No change to production checkout configuration, delivery activation, payments, inventory or role permissions.

To repeat the human-facing acceptance journey locally after a clean build:
```sh
npm run build
npm install --prefix /tmp/momty-qa playwright-core @sparticuz/chromium
MOMTY_BROWSER_MODULES=/tmp/momty-qa node scripts/manual-journey-smoke.mjs
```
Alternatively provide an installed Chromium executable in `CHROMIUM_PATH` plus Playwright Core in the optional module directory. The script starts a disposable localhost PGlite instance, uses one-time native sign-in links for independent accounts, blocks external browser requests, and discards all state when finished. No production environment variables are read or passed to the worker. It exercises the same **manual COD** route logic with fictional published rates and never invokes a carrier or moves money. The separate, legacy `node scripts/pilot.mjs --rehearse` simulated-carrier rehearsal is retained.

The browser test covers seller onboarding and agreement approval, listing submission/correction/moderation, favorites and a persistent variant bag, a single order split by shop, staff and seller access boundaries, notifications, physical delivery distinct from cash collection, partial return/refund/restock, one independently recorded receipt allocated across shops, seller payouts and both ledgers, verified review, and cancellation before and after acceptance. It checks populated Arabic/English views at 360/390 CSS px and asserts zero remaining receipt and seller balances for the fictional scenario. The existing unit and PostgreSQL suites additionally exercise replay, stock races, approval revisions and other failure paths.

This evidence is **isolated application acceptance**, not verification of personal production account passwords, Google OAuth, SMTP, real sellers, real carrier API, a genuine refund or external bank payment. Production gates in missions 03–04 remain in place.

Observed on 1 January: five native sessions, 11 browser checkpoints passed. One fictional order with two shipments: 107,000 SYP merchandise + 10,000 SYP delivery = 117,000 SYP independently confirmed and allocated. One partial refund of 24,000 SYP, seller-paid return freight 2,500 SYP, commission 8,300 SYP, simulated externally confirmed payout receipts 72,200 SYP. Remaining balances 0 SYP. These are test amounts only.

### Smart Recommendations · before native apps

Product detail now reads `GET /api/products/:id/recommendations`, an app-ready public endpoint returning up to four genuine in-stock SYP listings from approved, signed shops (or Momty's approved owned stock). Recommendations match recognized Arabic/English product families within the same category, or exact normalized bilingual titles; accessory phrases override broader parent terms. No cross-category filler, customer profiling, generated products, or claim of equivalent safety/compatibility. Rank exact titles, matching listed age, different actual brands/shops and nearby price deterministically. Conservative unknown/ambiguous titles may have no suggestions; expand the product-type taxonomy against real seller catalog data before large-scale launch. Brand is optional seller-entered metadata and follows normal listing review. No schema migration is needed.

Product-page colors/sizes are the current in-stock variants with exact prices and only existing assigned images. They synchronize with the purchase selector and quantity, and remain browsable when checkout is paused. Recommendations are loaded independently of product details and absent when empty or unavailable. The legacy related feed shares these rules. No change to checkout, Joud, payout, terms or publication permissions.

Local acceptance: `npm run build` plus `MOMTY_BROWSER_MODULES=/tmp/momty-qa node scripts/recommendations-smoke.mjs` (same local Chromium prerequisites as the full journey smoke). Tests use disposable PGlite, block outside browser traffic and verify cross-shop recommendations, no category filler, hidden/pending/paused/unavailable listings excluded, Arabic/English 360/390px, and variant selection with checkout open and paused.

**Native-app gate:** finish real seller/catalog and operational sign-off (M-SL01–06), validate business configuration and secure production notifications/recovery, complete first genuine COD order and return/settlement evidence, and verify mobile accessibility/performance. Build iOS and Android against the same backend and API contracts, not a duplicate marketplace. Do not unblock checkout or carrier activity based on synthetic tests.

### Pre-app launch readiness · 1 January 2027

**Application fixes.** Live COD remains paused by default and now requires explicit owner deployment authorization (`MOMTY_LIVE_CHECKOUT_APPROVED=1`), valid support contact, approved HTTPS terms and privacy documents and version, plus enabled delivery zones. The buyer must affirmatively accept the exact current quoted policy revision. Version, document URLs, authenticated account, order, actor and time are recorded in the same transaction; stale/missing consent fails closed and repeat orders do not duplicate evidence. No legal text or approval is invented. Staff readiness shows configuration, not claims of delivery or compliance. For security, users can revoke all of their own Momty sessions; recovery invalidates existing sessions. Provider requests have a bounded timeout. Public catalog visibility excludes untranslated legacy listings; seller records remain available for correction and re-review. List/card endpoints use the visibility-protected photo route for inline covers instead of embedding large base64 bodies. Product details/history retain authoritative photos.

**Verified database operations.** Matched the previously visible legacy listing ID to the real Momty.ai Supabase instance, not Momty Pilot. Read-only checks found the private schema inaccessible to both `anon` and `authenticated` in both projects (no schema usage or table grants). Production contained two product records, two approved non-house shop records (not independent proof of real merchants), and no COD orders. Applied two existing, unapplied repo migrations to production: `review_placeholder_listing` (one known invalid legacy listing moved back to draft/pending, not deleted; revision incremented), and `product_videos` (missing storage table created; RLS enabled, zero public-role table grants). The product video feature now has its required storage. Applied `restrict_rls_event_trigger_execute` revoking EXECUTE only from PUBLIC, anon and authenticated on the provider-owned event-trigger function `public.rls_auto_enable()`; confirmed those roles cannot execute it and the trigger remains attached. Provider security linter no longer reported either public execution warning. RLS-without-public-policies INFO findings are expected for this private server-managed schema. Remaining leaked-password protection warning requires enabling and verifying the Supabase Auth setting. No user credentials, payment, shipments, or real seller agreements were changed. The hosted pilot was read-only during these database checks.

**Acceptance.** Tested the complete buyer/two sellers/staff journey with independent native accounts and a second buyer who applies as a seller, in disposable PostgreSQL. The browser confirms policy consent, bag persistence, two-shop split, scoped approvals, inventory, notifications, cancellation/replay, delivery, actual separate cash-confirmation workflow, partial return/refund, receipt allocations, payout evidence and zero unexplained balance. Arabic 360px and English 390px, including checkout-paused recommendation browsing, were checked. Tested all-device revocation and mocked email password signup/recovery; real OTP/email delivery and Google still need consenting live testers and working provider configuration. The local browser journey also creates an in-memory compressed PostgreSQL snapshot after the order/return/settlement rehearsal, restores to a second disposable engine, and compares row counts and checksums for every Momty table. Thirty table checksums and 184 fictional rows matched. This does **not** establish a real production Supabase backup exists or is recoverable; verify provider retention/PITR, encrypted offsite copies if required and restore into a separate approved target before launch.

**Founder/team obligations (blocked; do not switch approval on):**
1. Confirm two actual shops, signed current agreements, pickup contacts, real reviewed and in-stock inventory. Public catalog must not show test stock; existing draft awaits seller correction. Confirm operating schedule/order cap and ownership.
2. Provide the approved bilingual terms of purchase and privacy documents (public immutable HTTPS URLs and version), and confirm delivery, returns, refusals, payout/commission schedules and disputes.
3. Provide a dedicated public support email or WhatsApp with responsible operator. Verify a real inbound response. Configure Google OAuth for the canonical host, verify Supabase email confirmation/password recovery with consenting testers, and address Supabase leaked-password protection.
4. Joud/Anas: written current tariffs/denomination and coverage; exact seller pickup activation, booking/status/cancellation/return and COD-remittance contracts; supervised live carrier validation with explicit approval. Carrier automation remains disabled.
5. Confirm settlement owner and independent receipts; supervised first genuine order through actual collection, return/refund if authorized and reconciliation. Approve launch, invitations, caps and support escalation; don't use test balances as financial evidence.
6. Confirm production backup retention/restore, privacy and monitoring; after all gates pass authorize the production settings. Only then begin native iOS/Android against the same API/backend.
