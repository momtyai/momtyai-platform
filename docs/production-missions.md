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
