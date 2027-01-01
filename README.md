# Momty marketplace

Momty is an Arabic and English marketplace for baby essentials. Syrian sellers apply to open shops, manage their own products, and fulfill order requests. Momty reviews shops and moderates listings. The public catalog shows published listings from approved shops and a separately labeled sample gallery. Sample shops and products are browser fixtures with no purchasing or fulfilment actions.

## Workflow

- Buyers can start at `/signup` and sign in via ChatGPT to reach `/account`. Customers browse shop pages and listings, open an individual product page, add products to a bag, and submit an order request after signing in.
- Sellers sign in at `/seller`, apply for a store at `/seller/signup`, and wait for Momty approval. Approved sellers can edit products, publish or unpublish listings, manage stock and prices, and accept, complete or decline incoming requests.
- Staff visit `/admin` and sign in with the configured admin account to approve or suspend stores, moderate listings, and review orders. Stock reservations are atomic and declining a request restores stock.

## Build and deploy

Run `npm test` and `npm run build` with Node 22. Sites hosts the generated Worker at `dist/server/index.js` and provisions the Cloudflare D1 binding declared in `.openai/hosting.json`. The deployment archive includes `drizzle/` so Sites can apply the schema. Configure the secret `MOMTY_ADMIN_EMAIL` in the hosting environment before deployment. For Sites, use its built-in ChatGPT sign-in and trusted identity headers.

The current marketplace uses TRY. Order requests reserve inventory and expose the signed-in customer's email to the relevant seller for fulfilment coordination. Payments, seller payouts, delivery addresses, shipping labels, refunds, and tax handling are outside this release.

## Marketplace workspaces

- Admin tabs cover shop applications, product review, agreements, order counts and commission. Commission is saved per order item at request time and reported on completed items. The pilot does not collect commission or settle payouts.
- Sellers manage their storefront, listing submissions, inventory, prices, order requests and agreements. Description or photo changes return a listing to draft. Inventory and price changes keep its review status.
- Buyers manage favorites and order history. The current checkout creates an order request with stock reservation. Payment remains a separate flow.
- E-signatures record the exact agreement, typed name, verified session identity and timestamp. Staff supplies the agreement text for review, and sellers sign from their own account.

## Momty sign-in configuration

Set these secrets on the Sites deployment to enable the Momty login methods:

- `MOMTY_GOOGLE_CLIENT_ID` and `MOMTY_GOOGLE_CLIENT_SECRET`: Google OAuth Web application credentials. Register the exact redirect URI `https://momty-baby-shop.resolve53.chatgpt.site/api/auth/google/callback`.
- `MOMTY_EMAIL_API_KEY` and `MOMTY_EMAIL_FROM`: Resend API key and sender address from a verified sending domain. The one-time sign-in links expire after 15 minutes.
- `MOMTY_ADMIN_EMAIL`: the email allowed to access Admin. Test that address with custom sign-in before setting `MOMTY_REQUIRE_NATIVE_AUTH=1` to disable legacy Sites access. Existing seller and buyer records can be associated with a single matching verified email. Ambiguous legacy identities require a reviewed migration.

## Syria pilot and Vercel

New listings and checkout use SYP. Existing TRY listings keep their original currency and require re-listing with an explicit SYP price before they can be ordered. Use a clean sandbox database and distinct accounts for buyer, two sellers, and administrator. The repository integration test exercises the checkout through dispatch, delivery, cancellation, return, and inventory restoration.

- For Supabase, apply the SQL in `supabase/migrations` to a dedicated Momty database. The migration must run in a transaction. When using the SQL Editor directly, wrap the migration in `BEGIN;` and `COMMIT;` and execute it once. It creates a private `momty` schema. The migration starts with empty tables; moving existing records requires a separate data import.
- In the Supabase **Connect** dialog, get the **Transaction pooler** Postgres connection string. Set it as the server-only `MOMTY_POSTGRES_URL` in the Vercel **Preview** environment. Redeploy the pilot and check `/api/health` and `/api/products` before testing checkout. The health endpoint must return `status: ok` and `database: connected`; the products endpoint should return an empty array until approved Momty listings exist. Keep the database password in Vercel, outside Git.
- Existing libSQL deployments can use `MOMTY_DATABASE_URL`, `MOMTY_DATABASE_TOKEN` and `npm run migrate:vercel`. The server selects Postgres when `MOMTY_POSTGRES_URL` is set.
- Run `npm test` for SQLite and `npm run test:postgres` for the same marketplace tests against embedded Postgres.
- Set `MOMTY_CHECKOUT_MODE=test` only on sandbox deployments. Set `MOMTY_PILOT_SHIPPING_SYP` to a whole SYP amount per shop. The default test quote uses zero. Other deployments create order requests with delivery and payment confirmed by sellers.
- Configure cash-on-delivery tariffs in **Admin → Delivery rates**. Damascus and Rif Dimashq start blank. A blank disables checkout for that governorate in COD mode and an explicit zero means free delivery. The trial uses one fee per seller shipment and stores the quoted fee with the order.
- Run `npm run pilot -- --delivery-demo` for an in-memory demo with a prepared shop, buyer and staff accounts. Enter fictional rates as staff, confirm a checkout as buyer, and acknowledge the order and mark it ready in Seller Center. In Admin → Shipments, apply simulated Joud updates from pickup to delivery and cash collection. The adapter uses a mock transport in this demo.
- Open `/admin?tab=delivery&delivery-demo=1` for the browser-only rehearsal in the normal Momty UI. It uses fictional data isolated to the current tab. The seller receives an in-app order notification, acknowledges the order, and marks it ready. Buyers can then track pickup, delivery, and recorded cash collection. After acknowledgment, buyers can submit a support cancellation request, which appears in Admin → Shipments. Staff can inspect the shipment items and event timeline. To allow staff to manage real tariffs and shipment records before enabling COD, apply the shipment migration and set `MOMTY_DELIVERY_OPERATIONS=1`.
- `server/joud.js` provides the server-side JSON-RPC requests for shipment creation and lookup. Enable COD on a supported deployment through `MOMTY_CHECKOUT_MODE=cod` only after applying the migrations and confirming carrier coverage and the pricing unit. Live carrier dispatch and status updates require confirmed credentials, response payloads, area mapping and the meaning of `cost` and payment flags.
- Configure the native sign-in secrets above and register `https://<your-vercel-host>/api/auth/google/callback` on the Google OAuth client. Vercel uses Momty's native authentication because it has no Sites identity headers.
- The intended test release gate is one multi-seller order with confirmed delivery, return, and settlement math. No provider is authorized to move money in the sandbox.


### Manual cash on delivery

Apply the database migrations before enabling the new checkout. Production defaults to paused.
Administrators can prepare **Delivery rates** before enabling checkout. Set the SYP fee
per shop and enable each covered zone. Zero means free delivery. New configurations start disabled with the 79 Damascus-origin
rows from the 27 Dec Joud workbook. Confirm denomination and validity before enabling.
Existing rates stay intact. The Joud preset restores the three rates and town assignments
only after Save. It does not change switches, custom areas or the carrier API tariff. Add a governorate or individual towns initially disabled.
Publishing zones alone never opens production checkout. With `MOMTY_CHECKOUT_MODE=cod`, production also requires the founder's explicit server-only `MOMTY_LIVE_CHECKOUT_APPROVED=1`, a valid public support channel (`MOMTY_SUPPORT_EMAIL` or `MOMTY_SUPPORT_WHATSAPP`), and approved public HTTPS documents (`MOMTY_TERMS_URL`, `MOMTY_PRIVACY_URL`, `MOMTY_POLICY_VERSION`). Use distinct, immutable versioned document URLs and change the version when either document changes. Set approval only after operational sign-off. New orders require affirmative confirmation of the exact quoted policy revision; the acceptance is recorded transactionally with the order. Clearing approval, removing required configuration or disabling a zone pauses new orders while preserving existing fulfilment. Never publish draft legal text as approved.

The seller accepts and prepares each shipment. Staff arrange delivery with the selected
carrier, enter tracking and record updates in **Shipments**. Delivery and confirmation of
cash collection are separate actions. This mode sends no automated carrier bookings.

### Momty-owned inventory

Staff open Admin → Momty Shop → Our products to create the store once. The reserved
stock owner `momty:owned` reuses the marketplace's store, listing, inventory, COD and
shipment relations. It has no login, seller application or agreement. No database
migration or real shop is created by the build. Only staff can create the store or
operate its allowlisted `/api/admin/own/` resources. The signed-in administrator's own
seller account, if any, remains separate.

Save a product with its photos and inventory, then select Publish. Edits to product
content or pricing return it to draft. Stock-only updates preserve a published listing.
Customers use normal checkout. Mixed orders create one shipment and fee per shop.
Staff prepare the Momty portion under Our orders. Delivery and cash confirmation
remain separate. Confirmed house sales are shown in Our sales and excluded from
merchant payables and commission. Global checkout and delivery settings are unchanged.
