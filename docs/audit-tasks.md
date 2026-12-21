# Momty Syria marketplace audit backlog

Source: Momty-Marketplace-Audit.pdf, 18 December 2026. Pilot prices are in Syrian pounds (SYP). Historical TRY records retain their currency. Pilot addresses and payments are test data and are isolated from live commerce.

## Vercel follow-up · 21 December 2026

- **P0 · Public purchase blocked.** The public catalog showed four display samples and no buyable listing. The selected Supabase production project had one approved seller and one listing, marked draft and rejected. Ask the seller to resolve the moderation feedback and resubmit, or onboard a new eligible listing. Verify the approved SYP listing from a fresh session through a saved order request and matching status in all three roles.
- **Sandbox.** The Vercel role tour created a simulated order, showed the same reference in Buyer, Seller, and Admin, and reflected the seller's acceptance in purchase history. The local ready-to-buy runner exercises these roles with real application sessions and temporary Postgres data.
- **Still open.** Verify signed-in production permissions, persistence, and fulfillment with authorized accounts and inventory. The production admin navigation reviewed for this audit did not expose category management. The tour also displayed two seed orders with the same shortened reference.

### Storefront launch and cancellation

| Role | Checked in isolated application tests | Production verification pending |
| --- | --- | --- |
| Buyer | Checkout, stock reservation, direct cancellation before seller acceptance, cancellation request after acceptance, and order status. The bag refresh is offered on product conflicts. | One real approved SYP listing, sign-in, and a persisted request from the public catalog. |
| Seller | Application and approval, product submission, seller-scoped orders, acceptance, dispatch and delivery. | Receive and fulfill a real order using the intended seller account. |
| Admin | Listing moderation, role checks, cancellation requests in the orders workspace, pre-dispatch cancellation, and one-time stock restoration. | Review an actual support request with the production staff account. A shipped cancellation needs manual fulfillment follow-up. |

Production had one approved seller, zero buyable listings, and zero live orders at the catalog check. Public demo routes and samples are disabled by the Vercel production adapter. This leaves the public catalog empty until an approved shop publishes in-stock SYP inventory. Test data remains available in the isolated rehearsal.

| Task | Priority | Acceptance |
|---|---|---|
| MOMTY-01 · Publish a purchasable Syrian pilot listing | P0 | Two sellers submit real checkout-enabled test products. An admin approves them. The buyer sees shop, SYP price, stock and Add to bag. Browsing samples stay out of checkout. |
| MOMTY-02 · Syrian checkout, tracking and returns | P0 | Show Syrian governorate/city/address, delivery fee and total before one test confirmation. Show shipment status and a per-item return path. No test payment moves money. |
| MOMTY-03 · Arabic catalog filters and product facts | P1 | Combine Arabic search with age, SYP price and in-stock filters. Display seller-entered material, sizing, care, shipping and return information by price. Verify RTL on a narrow viewport. |
| MOMTY-04 · Momty account activation | P1 | Activate direct Google sign-in and verified email links using production secrets. Verify recovery/sign-in and safe return to the bag or seller center with different accounts. |
| MOMTY-05 · Seller images, variants and stock | P0 | Upload a product photo and give every size/color option its own price and stock. Save and reload, show low-stock and review status, and reserve only the purchased option. |
| MOMTY-06 · Seller order fulfillment and isolation | P0 | In a two-store order, each seller gets only their own lines. Seller progresses from preparation to dispatch to delivery. Buyer sees both. Cancellation restores stock once. |
| MOMTY-07 · Role controls and administrative audit | P0 | Buyer, two sellers and admin use distinct identities. Admin sees and controls approval, rejection and suspension. Every moderation change records actor, decision, reason and time. |
| MOMTY-08 · Agreements, commission and settlement | P1 | Preserve the signed agreement and time. Snapshot the commission rate at checkout. Show seller net and commission after returns, without automatic payout. |
| MOMTY-09 · Assisted listing drafts and moderation | P1 | Produce editable Arabic/English drafts from seller-provided facts and flag missing data or unsupported claims; publication still needs human approval. Record baseline and assisted preparation/review time in the pilot. |
| MOMTY-10 · Natural-language product discovery | P2 | After loading the seller catalog, translate age, budget and availability phrases into first-party filters, with no inferred safety or age from images. Compare result quality on Syrian Arabic examples. |

## Rollout order

1. Create role-separated fixtures, moderation and buyable listings.
2. Complete a two-seller order on sandbox data from catalog through delivery and return.
3. Activate sign-in, then verify storefront on mobile and review settlement.
4. Run assisted listing and search against the populated catalog.

Gateway credentials, actual delivery tariffs/coverage and seller payout rules are launch decisions. Track the GitHub commit and the verified Vercel deployment separately.
