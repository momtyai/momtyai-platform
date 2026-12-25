# Momty Syria pilot release

The release goal is one bilingual, mobile-friendly transaction from a Syrian buyer through two approved sellers and Momty staff. The same order must survive reloads and reconcile after both shipments deliver and one item is returned.

| Goal | Acceptance evidence |
| --- | --- |
| Isolated app and roles | The local runner uses temporary Postgres data. Native sessions for buyer A, buyer B, seller A, seller B and staff. Buyer A cannot access staff and each merchant sees only its own order lines. |
| Seller to buyable catalog | Two applications are reviewed, agreements signed and one in-stock SYP variant per shop approved. A guest can find both in Arabic and English. The bag and navigation fit at 360 and 390 CSS px. |
| Bag to checkout | One SYP order has one delivery fee per shop. An outside-zone address is rejected, repeating a submission yields the same order and only one concurrent buyer reserves the last units. |
| Fulfillment | Both sellers accept, dispatch and deliver. Staff can record a failed delivery and send it back for retry or confirm return to sender. |
| Return and reconciliation | One line is inspected and refunded in simulation. A sellable unit returns to stock once, commission is reversed for that line and the other seller’s amounts remain intact. Verify the audit, both seller totals and zero unexplained SYP difference. |

## Local rehearsal

With Node 22 or newer, run `npm ci` and `npm run pilot`. It opens http://localhost:4173 with a temporary embedded Postgres database and prints one-time sign-in URLs for the five test roles. Open each in a separate browser profile. Create both seller applications, issue and sign the agreements, approve the shops, add and moderate the listings, then place the order with a Damascus fixture address. The simulated delivery fee is 500 SYP per shop. Restarting the server clears the test records and gives you fresh sign-in links.

Run `npm run pilot -- --ready-to-buy` to automatically register two fictional
shops, issue and sign synthetic agreements, approve both shops and publish ten
fictional bilingual listings (five per shop) with variants through the application
APIs. The sample prices and recycled preview photos are fixtures, not real seller
inventory. Open each role's one-time sign-in URL in a separate browser profile.

For the current COD flow run `npm run pilot -- --delivery-demo`. This uses a
temporary database, a synthetic carrier response, example rates of 5,000 SYP
Damascus / 7,000 SYP Rif Dimashq and a fictional 10% commission.

Run `npm run pilot -- --rehearse` for the non-interactive end-to-end verification.
It builds through SQLite and embedded PostgreSQL tests, seeds the same catalog using
native one-time test sessions, orders one variant from each shop, simulates two
deliveries, records one refund and a 2,500 SYP return charge, verifies restocked
inventory and independent seller balances, then exits. No real carrier is called.
All records in this runner vanish when it exits.

## Release

All code remains on main. Never set pilot checkout credentials or test flags on a
production deployment. Use the existing separately maintained Momty Pilot Supabase
project for persistent fictional records only. A hosted preview must use its own
restricted database connection and must not fall back to any production connection.

The simulation refunds product value. It retains outbound shipping and excludes that fee from seller net. Neither the refund record nor the displayed balance moves money. Before real orders, validate coverage and rates with the carrier, sign off refund and cash handling rules, approve real inventory, assign fulfilment and support owners, and rehearse seller payouts. Google Login and public signup improvements follow the preview rehearsal.



## Staff launch readiness and COD return rehearsal

Use Admin → Launch readiness to review live database counts of approved sellers with
active signed agreements, buyable products and distinct shops, saved delivery rates,
commission and unconfirmed collections. A configured tariff or commission is not
proof of business sign-off. Live Joud integration and payout approval remain explicit
blockers until provider sandbox evidence and agreed settlement procedures exist.

For a delivered COD line, the buyer must provide a return reason. Staff approve
pickup or reject the request; approval is an instruction to coordinate pickup
manually, not a carrier booking. When the seller confirms physical receipt, staff
record the actual carrier return fee in whole SYP and the receipt evidence. This
fee is charged to that seller for every newly approved return, including change
of mind. Previously recorded buyer-paid approvals retain the original payer for
financial history. A refund can be recorded only after
receipt, full outbound COD collection, and explicit confirmation of actual product
refund. Restock is optional and only for inspected resellable goods. Each stage is
protected against duplicate submissions and logged; seller users cannot finalize
COD returns. This is a manual record of externally performed steps, not a refund,
carrier pickup, or payout API. The existing simulated pilot stays separate.

Before enabling COD production, obtain Joud sandbox credentials securely and
confirm Joud's actual area/order-type identifiers, order-status response schema,
cash collection semantics and currency units, timeout/duplicate booking recovery,
return pickup protocol and charge confirmation. Never place real shipments during
rehearsal. Obtain actual seller agreements, inventory and commercial rates; do not
fabricate these records or use live customer data for the rehearsal.


### Hosted rehearsal (protected Vercel Preview)

Deploy the same `main` commit to Preview, not to a new branch. Keep deployment
protection enabled. Preview accepts only the restricted `momty_pilot_preview`
Postgres role on the isolated Pilot project. Store its expiring connection
string as the sensitive, Preview-only `MOMTY_PILOT_POSTGRES_URL`; optionally
configure the Pilot-specific `MOMTY_PILOT_POSTGRES_CA`. The application fails
closed if the database is absent or mismatched and never falls back to the
production database, real authentication credentials or live carrier. Sign-in
uses individually issued short-lived, one-time links for existing fictional
accounts. The bilingual banner marks the rehearsal and Joud updates are simulated.
Do not share login links publicly or collect actual buyer information.
