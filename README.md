# Momty marketplace

Momty is an Arabic and English marketplace for baby essentials. The storefront includes supplier listings from the original concept and can list products sold by approved Momty sellers.

## Workflow

- Customers browse listings, open an individual product page, add Momty products to a bag, and submit an order request after signing in. Supplier listings open their external merchant page.
- Sellers sign in with ChatGPT, register a store, and wait for Momty approval. Approved sellers can edit products, publish or unpublish listings, manage stock and prices, and accept, complete or decline incoming requests.
- Staff sign in with the configured admin account to approve or suspend stores, moderate listings, and review orders. Stock reservations are atomic and declining a request restores stock.

## Build and deploy

Run `npm test` and `npm run build` with Node 22. Sites hosts the generated Worker at `dist/server/index.js` and provisions the Cloudflare D1 binding declared in `.openai/hosting.json`. The deployment archive includes `drizzle/` so Sites can apply the schema. Configure the secret `MOMTY_ADMIN_EMAIL` in the hosting environment before deployment. For Sites, use its built-in ChatGPT sign-in and trusted identity headers.

The current marketplace uses TRY. Order requests reserve inventory and expose the signed-in customer's email to the relevant seller for fulfilment coordination. Payments, seller payouts, delivery addresses, shipping labels, refunds, and tax handling are outside this release.
