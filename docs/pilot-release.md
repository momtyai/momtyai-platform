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

### Sizes, colors and photos at checkout

New options can record size and color separately in Arabic and English. A missing
translation uses the value supplied in the other language. Existing options keep
their labels and can be converted from Inventory through listing review. Each
purchase saves the size and color as ordered alongside its label, price and photo.

In Seller Center → Inventory, assign any existing gallery photo to an option.
Assignments go through the same listing review as other option edits. Reordering
the gallery keeps assignments attached to the same images. Removing an assigned
image returns that option to the listing cover. The product page and bag show
the selected photo. Each order saves the image selected at checkout. Uploaded
images retain their original bytes in order history and linked images retain
their original HTTPS address.

## Release

Event Services defaults to paused. Old directory and event-category URLs take
buyers to the product shop in their selected language. The seller submission
tab and buyer and seller service APIs are blocked, including listing photos.
Authorized staff can open Admin → Event service review to inspect existing
submissions and record decisions against the saved revision. The pause preserves
listing records and moderation information and requires no database migration.

To resume the directory after owner approval, set
`MOMTY_EVENT_SERVICES_ENABLED=1` on the existing deployment and redeploy
`main`. Remove the variable or set it to `0` and redeploy to pause it again.
This setting controls only the browse-only service directory and seller
submissions. Commerce and delivery gates have their own configuration.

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
pickup or reject the request. After arranging pickup externally, staff can
record the separate return carrier reference, failed attempts, retries, pickup
and transit. The buyer and owning seller see those updates in the order.
For a tracked return, record pickup before confirming seller receipt. Direct
receipt remains available when no carrier timeline was started. When the
seller confirms physical receipt, staff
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

## Joud controlled integration and dated estimate (27 December 2026)

The carrier accepted a controlled, unpaid sub-shop API order on 27 December using
the registered phone login, and showed that test order pending in its dashboard.
This is evidence for **API test passed**, not for an enabled production connection,
a real shipping fee, cancellation/returns, cash collection, or settlement. No
credentials or provider-side test identifiers belong in the public client.

Momty's read-only buyer bag estimate uses Laith's owner-approved workbook
قائمة اسعار momty.xls, received 27 December 2026, as the source of exact district
rows. The workbook does not state an effective date or expiry. The prior quotation
DJ-Q-2026-002 (issued 25 December) gives a conservative validity cap through
30 December 2026, Damascus date. No new validity or origin is inferred. The
selected seller's recorded pickup origin must still be supported. It estimates once
per shop: 25,000 SYP for Damascus → listed Damascus, 40,000 for Damascus →
listed near countryside, 50,000 for Damascus → listed far countryside. The
quoted 40 × 40 cm box requirement still needs operational confirmation. A separate
pickup address, unknown origin/destination, or expired date gives no price;
if any shop is unpriced the combined amount is unavailable. The separate
$150/month warehouse service is not customer delivery. These estimates never
call the carrier, reserve stock, create an order, or activate COD. The old
two-rate checkout configuration is only usable in the isolated pilot while
production stays hard paused.

Remaining operational increments, in order:
1. Persist a per-shop carrier link with a private provider ID, link state and
   audited verification. Approved active agreement → pending setup; create and
   verify sub-shop only after operator authorization, no automatic dispatch on
   shop approval. Separate states: not linked, pending setup, API verified,
   operational approval pending, active; suspend and invalidate links on
   withdrawal, suspension, or pickup-address change. Keep credentials server
   side only and prevent duplicate sender creation.
2. Confirm and version tariffs for other origins, package fit, date validity,
   and fallback quotes before real checkout. Fail closed when no agreed tariff.
3. Add idempotent shipment booking after seller acknowledges and prepares order,
   stable numeric reference, raw provider-state validation, status polling or
   authenticated webhook, retries without duplicate order creation, and
   operator-controlled dispatch gate. Map pending, picked up, out for delivery,
   delivered, delivery failed and returned; never infer a carrier state.
4. Record delivered separately from reported COD cash. When Joud delivers without
   explicit cash evidence, store collected as null (not zero or full invoice),
   display delivery with cash awaiting verification, and reject remittance or
   payout until actual collection evidence is recorded. Replay verified status
   and collection events without double counting. Existing manual pilot requires
   explicit cash evidence at delivered and has no live Joud updates.
5. Verify return pickup/cancellation contracts separately; staff records manual
   receipt and actual seller-paid fee/refund today. Live dispatch only after
   provider and settlement gates are signed off.

### Buyer default delivery address

My account allows a signed-in buyer to opt in and save one private recipient,
phone, governorate, exact district and street/building address. Nothing is
backfilled from their order history, and merely estimating shipping does not
save personal information. Address access is scoped to the current account
(/api/account/address, never to a caller-supplied account ID; not attached to
public catalog, seller or admin responses). The private Postgres table has RLS
enabled, no public grants and an account foreign key; it is used by the
existing server-side account session, not exposed via the client Data API.

On opening a bag, the saved district is matched against the exact quoted Joud
coverage list and the server calculates the estimate automatically, once per
shop. If the saved address is absent, unavailable, has no exact coverage match,
or has an expired tariff, the bag cannot guess a fee; choose another district
for that estimate only, or edit the default address. Users may update or remove
their saved address. No address changes, order creation, payment or dispatch
occur when calculating a fee. The production checkout gate stays closed.

### Shop carrier accounts (administrative readiness only)

The Command Center Delivery accounts tab records per-shop Joud sender
references and staff evidence after an independently verified sub-shop setup.
Shop approval and signed agreements give pending setup; staff starts verification,
records an externally verified numeric sender ID, and separately records
operational approval or suspension. This is not a live activation: the global
checkout/dispatch gate remains closed. The controlled Joud test is separate from
all per-shop links. Duplicate sender references are rejected. The per-shop
revision, profile snapshot, agreement and moderation history invalidate outdated
verification; seller sign-in shows status only, not sender ID or staff notes.
Decisions use the audited actor, reason and revision; no Joud request or real
order is created by these actions. No existing shops are backfilled.

Next: verified provider booking/status contracts, operator-controlled global
dispatch gate, idempotent booking and delivery events, COD confirmation separate
from Delivered, returns and settlement. Provider quote remains time-limited.

### Delivered and COD independently confirmed

Staff now records manual delivery with a tracking update and reason, not an
assumed payment. The shipment and buyer order move to Delivered while cash is
null and the buyer/staff view says collection awaits verification. Staff can
record the actual collected amount (including verified zero or shortfall),
reference, evidence note and confirmation as a separate operation. One evidence
record per shipment is written with the cash value atomically. Exact replay is
idempotent; a conflicting replay is rejected, not overwritten. The buyer's
shipment timeline remains a physical delivery timeline. Collection evidence is
admin-only; finance and ledger entries are held until confirmed for the shipment,
and remittance/payout protections continue to enforce confirmed cash received.
No new production records, provider calls, refunds, payments, or dispatch were
made. The production checkout gate stays paused; shipments can be reviewed even
when operations are disabled, with existing mutation controls gated. Simulated
Joud events remain explicitly isolated.

The remaining external work requires Joud's verified per-shop provisioning,
booking and status mapping, authenticated event delivery or polling, and return
contract verification; do not infer either delivery or cash from undocumented
provider response fields.

### One versioned Joud quote for bag, confirmation and shipment

The shared tariff engine calculates exact listed destinations from Damascus,
with one fee per seller. An otherwise supported shop without a current linked
verified sender and exact pickup district may show a clearly marked indicative
non-payable estimate, never a confirmation token. Unsupported routes and
expired tariffs have no price. Expiry is derived from the quote validity date.
The future non-simulated COD review and order confirmation use the same engine
and require the current verified pickup snapshot, exact canonical destination,
matching item prices/quantities and per-shop fees, current tariff version and
review token; inaccurate/stale quotes must be reviewed again. Shipment creation
and private per-shipment tariff, route, fee and link revision evidence are
atomic; existing order records and replay behavior are unchanged. Seller
contact/verification changes invalidate previous quotes. No Joud calls or new
production orders, dispatch, charges or schema changes are made. Checkout is
still paused in production. Isolated simulated/hosted pilot flat rates remain
simulation only, never a fallback for production checkout. Box fit (40x40 cm),
physical parcel validation and other origin tariffs remain operational launch
gates.

### Non-negotiable seller delivery activation invariant (owner directive)

Approving a seller/shop or signing its agreement NEVER makes delivery active.
The Command Center must wait for Joud/Laith to expressly accept and activate
the exact sender ID and pickup address. Staff records the external acceptance
reference, confirms they checked the evidence, and records the specific
structured pickup address; the attestation is tied to the exact profile hash
and link revision. Merely verifying a sender ID, a successful platform API
test, a historical approval without this evidence, or seller approval cannot
activate delivery. Pickup activation is separate from staff operational
approval, required before a confirmable quote. Both are still separate from
the global live dispatch/checkout safety gate, which remains paused in
production. Address, identity, agreement or moderation changes invalidate the
attestation; status returns to pending and checkout cannot confirm until
Joud acceptance is recorded again. No automatic Joud requests or seller
activation is performed on approval, including during development.

### Laith price-sheet import (27 December 2026)

Source: owner-approved قائمة اسعار momty.xls, Sheet 1, 79 Damascus-origin
district rows. 48 rows at 25,000 SYP (Damascus), 12 at 40,000 SYP (near Rif
Damascus), 19 at 50,000 SYP (far Rif Damascus). Version
MOMTY-XLS-2026-12-27-feb03fa13a89 (deterministic SHA-256 of canonical
source district rows). New exact coverage: زاهرة جديدة، زاهرة قديمة، شارع خالد
ابن الوليد، عرنوس، مساكن الحرس، قطنا، دوما. Prior-only areas removed:
زاهرة، باب شرقي، حلبوني، حي الورود، بيت سحم، جمرايا. The spelling سبينة is
canonical; السبينة is an unambiguous previous spelling, not another district.
The new source version is bound into quote fingerprints and accepted shipment
audit evidence. Receipt date bounds our use of the workbook, not a claimed
provider effective date. Validity still fails closed at 31 Dec 00:00 Damascus
(30 Dec 21:00 UTC), pending renewed written validity; no new price for any
Rif-origin route. The 40 × 40 cm package condition, actual external pickup
activation evidence, operational approval, and independent global dispatch gate
remain mandatory. No carrier calls or real order changes.
