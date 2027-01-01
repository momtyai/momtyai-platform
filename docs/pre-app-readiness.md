# Pre-app release and operations gates
**Scope:** existing Momty production on main, using the same private PostgreSQL schema and API. This is a pre-launch checklist, not approval to accept orders or a claim that native clients are ready.

## Repeatable technical verification (engineering)
- Run `npm run build` (SQLite and disposable PostgreSQL), and the documented isolated browser journey. Preserve the exact test results and deployed main SHA.
- After Vercel reports READY for the exact main commit, run `node scripts/pre-app-smoke.mjs <40-character-main-sha>` from a machine with access to the canonical HTTPS site. Optional second argument: an explicitly authorized HTTPS origin (no path). The gate checks 18 anonymous GET responses including exact deployed SHA before/after, DB connectivity, categories, home/category card feeds, storefronts, authentication options, published support/policies, checkout pause and protected routes. It rejects legacy/spoofed anonymous identity, private catalog fields and inline card images; it sends no credentials, creates no fixtures/shipments/orders, and logs only path, status and timing. An empty public inventory is permitted technically, not commercially. Run only before authorization to open orders; once live, replace the pause expectation with an explicitly agreed live-release policy rather than bypassing a failure.
- Production advisor: RLS-without-policy information for private tables is intentional (server access only); don't create public policies to silence it. Security warnings, DB health and Vercel errors need review. Treat unused-index advice as inconclusive for a low-traffic system; do not remove indexes speculatively.
- The 10 production advisor FK findings are addressed with narrow leading-column B-tree indexes, no data or grants changed. This avoids full-table scans during relevant references/joins as data grows; the small production catalog cannot establish a real-world latency improvement. Confirm all are valid and recheck advisor after applying migration. Re-evaluate index usage and execution plans with a realistic, independently generated local catalog before launch.
- Preserve checkout paused, no live carrier booking, no real payments or test products. An operational incident needs rollback/pause, investigation, and reconciliation; do not re-enable automatically merely because smoke passes.

## Native API contract baseline
All current paths are relative to the same HTTPS origin. JSON responses set no-store. Prices and monetary values are integer minor units (100 units per displayed SYP); clients must not calculate authoritative totals or invent currency denominations. Use the backend for variant stock, offers, COD delivery fees, settlement and order state. Errors have a stable `error` code; treat unknown errors safely.

| Scope | Existing API | What is not yet proven |
|---|---|---|
| Public | GET /api/categories, /api/products?view=cards, /api/products/:id, /api/products/:id/recommendations, /api/stores, /api/support, /api/policies | Real catalog quality, photo/video coverage, large-catalog pagination and latency |
| Identity | GET /api/auth/options, GET /api/me; existing email/password and OAuth flows | Real provider delivery/recovery/Google; native secure credential handling and callback/deep-link lifecycle |
| Buyer | /api/favorites, /api/orders, /api/checkout/quote, /api/notifications | Native transport/session design, real COD and return receipt evidence |
| Seller | /api/seller/dashboard, /api/seller/products, agreements, shipments and finance | Consenting real merchants, pickup activation and reconciliation |
| Staff | /api/admin/readiness, sellers, products, shipments, reconciliation | Independent operational sign-off |

Current web identity is a secure HttpOnly cookie; mutating routes enforce same-origin and JSON. Do not embed a service-role key, database credential, staff token, or an admin impersonation workaround into a mobile application. Before native implementation, establish a versioned API compatibility strategy, secure native session storage/refresh/revocation/callbacks (or approved same-origin transport), explicit paginated catalog contract, device notifications with consent, and mobile network/retry and offline behavior. Reuse existing server-side authorization. Do not assume the current 120-listing cap is complete inventory. Existing web notification inbox is not proof of APNs/FCM delivery.

## Production recovery evidence still missing
The disposable browser recovery test restored 30 tables and verified checksums; it does not prove availability or recoverability of a live provider backup. Engineering can prepare and run a restore drill once a separate authorized recovery target and backup access exist:
1. Record backup schedule, most recent successful recovery point, retention, encryption, restore permissions, expected recovery time and maximum tolerable data loss; verify in the actual Momty provider project, not IQzone or the isolated pilot. Include object-storage/media, external configuration/secrets and Auth recovery scope without exposing credentials.
2. Arrange an isolated, access-restricted recovery target with owner approval, no live checkout, carrier, email, or payment effects. Do not restore over the live database. Use the provider's supported snapshot/PITR export and restore workflow.
3. Verify schema/migrations, aggregate counts and integrity, table-level checksums within the approved secure environment, media access, session/security posture, and representative buyer/seller/staff journeys. Record the recovery timestamp and elapsed time; investigate all differences. Securely dispose of the recovery copy as agreed.
4. Record the next drill date, evidence location, named responsible operator and escalation path. Verify backup and restore evidence before authorizing real orders.

## Founder / partner decisions, separate from engineering
- Omar: confirm later provisioning of three separate real QA identities in the correct Momty Auth project; no existing staff role changes. Confirm real Auth email/Google setup, leaked-password protection availability, and recovery target/access/retention (any plan change needs approval).
- Marketplace/operations: signed actual shops, pickup contacts, real reviewed inventory/photos/videos, onboarding and service terms, order limit, operating hours and support owner/channel.
- Commercial/finance: agreed commission, Syrian currency denomination, final customer price, delivery/refusal/return policies, weekly payout timing, independent receipts and reconciliation owner. Confirm applicable legal documents, privacy policy and versioned public HTTPS links.
- Joud (Laith) and B Logistics: obtain test API access/contract and compare coverage, written tariffs, pickup-account activation, tracking, cancellation/return and COD remittance integration. Separate approved carrier test from live-order authorization.
- Founder + nominated QA: authorize and witness the first genuine COD order/return/reconciliation when all prior evidence is available. No activation without this approval.

See [production missions](production-missions.md) and [launch operations](launch-operations.md) for completed browser acceptance and the detailed commercial handoffs.
