# Momty UX V3 — 2026-12-29

Owner approved the private V3 review for implementation on the existing main branch and production Vercel. The production storefront never imports prices, products, or roles from that mockup.

- Home: compact brand/search/navigation, aligned RTL headings, four illustrated curated active departments, actual newest published catalog listings, and event directory entry. The four featured categories are not a most-visited ranking or new admin merchandising feature; archived/inactive department groups are excluded. Admin pinning and measured popularity are follow-up product decisions.
- Mobile: responsive catalog, buyer-only bottom navigation, working existing routes, and no seller/admin navigation in the buyer footer.
- Buyer: saved default account address is displayed and exact matching districts are estimated automatically. A single Change address action opens the existing private account editor and returns to the originating product/bag on save. An unmatched saved address is not silently mapped to a different district; missing/read-failed addresses retain manual estimate fallback. Live checkout remains paused as before. Address return links accept only the bag or one product path.
- Seller and admin: existing authorized tabs presented in a desktop sidebar and mobile scrollable tab row. The public event directory and seller overview link directly to the real event service editor; submissions retain existing two-photo minimum and exact-revision review. No booking, payment, commission, new order, or messaging system for services is enabled; commercial model awaits Mira.
- No database migration, tariff, delivery account, payment, status, agreement or role-permission change.

Validation: full Node and disposable Postgres test suites; actual app entry points exercised in Chromium with synthetic intercepted APIs for category navigation, saved address auto-estimate and edit/return, unsupported/missing/read-failed addresses, bag price unavailable, seller service form and mock submission of two photos, admin overview, and desktop/mobile layouts. No production records were written by these tests.
