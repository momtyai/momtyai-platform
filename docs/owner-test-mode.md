# Private owner journey on the main production deployment

Three existing native accounts are enrolled by their verified application account IDs in
`momty.test_mode_accounts`. Only this private membership and a valid native session
can select the test space. Authentication and logout use the original native session
database. Business reads and writes use the fixed `momty_test` PostgreSQL search path;
there is no fallback to real business data if the sandbox is unavailable.
The test admin's staff role is restricted to the sandbox. All other accounts retain
their normal production roles. No URL parameter or client-supplied role activates it.

- For buyer: sign in, open shop, save a fictional Syrian delivery address, add a
  fixture listing, quote and confirm COD, and check order history.
- For seller: sign in, open Seller Center / Shipments, accept and mark ready.
- For admin: sign in, open Admin / Shipments; click the simulated next update for
  pickup, out for delivery, and delivered. Collection and finance are fictional.
- Sample Damascus rate: 5,000 SYP, eligible Rif districts: 7,000 SYP per shop.
  These are arbitrary QA prices, **not** a Joud quote.
- The fixture shop, agreement and listings are synthetic, not a real contract,
  product catalog or signature. There are no initial orders.
- Test mode does not change the owner-approved live-checkout gate. No network
  carrier booking/payment is performed: the same in-process simulator used by
  the isolated pilot exercises shipment transitions. The test banner and bag
  namespace distinguish the owner accounts from real commerce.

## Database administration

Apply the reviewed SQL emitted by `node scripts/test-mode-schema.mjs` once in the
existing Momty PostgreSQL project. It builds a pinned migration baseline and an
empty private schema without copying production rows. Then run the seed emitted
by `node scripts/test-mode-schema.mjs seed '<verified role-to-account-ID JSON>'`
once in a transaction. Only authorized operators may enroll accounts. The schema
and membership table are private, with RLS and no direct anon/authenticated access.
Do not expose `momty_test` through PostgREST.

When adding future marketplace database migrations, explicitly mirror the applicable
DDL into `momty_test` and test both schemas; never copy customer data to the sandbox.
Keep accounts enrolled until they are disabled/deleted and their native sessions
revoked. Removing enrollment alone would return an account to production access
(including any separately configured staff allowlist). Clean test data only after
revocation and owner approval. Preserve all production accounts and data.

Run `node --test test/test-mode.test.js` for the native-session, two-schema,
three-role journey, no-fallback and production-isolation checks.
