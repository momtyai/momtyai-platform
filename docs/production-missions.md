# Momty production backlog

Use this list for sequencing. The audit, soft-launch, pilot release, V3 and launch operations notes remain supporting evidence. The owner’s production-only instructions supersede earlier preview, demo, sample catalog and dated launch plans. Work on existing main only. For each increment run `npm run build`, push the tested commit to main, and verify the production alias before proceeding. Compare the full GitHub main SHA with `GET /api/version`, require healthy database status at `/api/health`, and check the affected routes. A missing SHA or a successful Git push alone leaves release verification open.

## 00 · Reconciliation and first release

- Baseline `21fbad7028ccb8082112659771b3a8f7b496ae77` matched GitHub main and the clean cloud checkout. Evidence covers this conversation, repository history and mission documents. Separate private task histories have not been provided.
- Retain main’s bilingual navigation, managed taxonomy, requests and archival behavior. The older `de9c8b16b375cc4d4aeeb751ba143b8f621d3174` uses a different category schema and predates current moderation and department rules. Do not replay its migration. Confirm whether nested categories and independent navigation visibility are still wanted.
- Adapt `4120c2a78627469eda488bd0de3fb74669cd52fc` for optional moderated videos on merchant and Momty products. Keep the current Event Services restrictions and staff review. Apply the appropriate migration once after checking the target and migration history. For Supabase run `20261231120000_product_videos.sql` in a transaction. For SQLite use `0025_product_videos.sql`. Confirm the application role can read and write the private table. Upload controls appear when the table exists. Check playback, replacement, moderation and removal with authorized listings.
- Record deployment SHA and production checks in the release report. Never seed production.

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
