# Momty mobile API v1 · first compatibility surface

Base URL: `https://momtyai-platform.vercel.app/api/v1/`. Existing web paths and cookies are unchanged. No service-role credentials, direct database access, legacy identity headers, or alternative production database. JSON responses are no-store. Mutations are intentionally restricted to session endpoints and notification reads in this increment; no native checkout, fulfillment, payouts or staff write routes.

| Method and relative path | Behavior |
|---|---|
| GET config | Version 1, catalog limits, session options, in-app notifications vs push, checkout gate, supported languages |
| GET auth/options | Password feature availability, bearer transport; mobile email-link / Google not exposed yet |
| POST auth/password/login | {email,password}; require confirmed non-anonymous provider identity. Fresh opaque 256-bit bearer token, expires_at (seconds); no cookie, no provider tokens |
| POST auth/logout | Revoke only this mobile token; repeated logout is safe |
| POST auth/logout-all | Revoke every session for authenticated Momty account (web + mobile) |
| GET me | Signed-in profile with existing role/checkout permissions. No cookie fallback. Invalid supplied bearer: 401 |
| GET categories, products | Bilingual active taxonomy; cursor-paginated public cards (24 default, limit 1–50) |
| GET products/:id, products/:id/recommendations, products/:id/reviews, products/:id/delivery-estimate | Existing visible, moderated product and public related detail rules |
| GET stores, stores/:slug, support, policies | Published public information; existing store listing cap is not a total |
| GET favorites, favorite-ids, orders | Existing authenticated account's records, read-only |
| GET notifications?workspace=buyer\|seller\|admin | Scoped items (30 default, limit 1–50), unread count and next_cursor; count=1 for foreground badge |
| PATCH notifications?workspace=... | {id} or {all:true}; idempotent scoped read marker, no cross-role/recipient effects |
| GET seller/dashboard, admin/readiness | Existing server-enforced authorization; read-only |

**Pagination.** Products sorted by exact stored creation timestamp DESC, ID ASC. Notifications timestamp DESC, ID DESC. The opaque cursor binds to normalized filters/workspace/account; a malformed or changed-scope cursor returns 400 invalid_cursor. Pass query filters as on existing catalog, and URL-encode cursor. Filter before pagination; product feeds never include inline base64 covers. Items published/withdrawn while scrolling can change the result; a refresh starts at page one. Do not claim a frozen snapshot or total. Native catalog request limit is bounded; web feeds retain original array shape.

**Authentication.** Mobile bearer is hashed in a domain-separated namespace in existing server-owned Momty sessions; cookie tokens cannot authenticate as bearers, or vice versa. Login checks verified provider email and uses per-email and mobile-global rate limits. One-day expiry; no silent refresh. Native mutations reject Origin or Cookie headers, and use Authorization bearer (login excepted); browsers retain same-origin CSRF checks. CORS is not opened. Revoke on password reset and all-device sign-out. Existing primary administrator remains configured as before. `MOMTY_ADDITIONAL_ADMIN_IDS` can explicitly allow verified internal UUID account IDs through deployment configuration; cannot be set by signup metadata or request headers. No additional live administrator is granted by this release alone. Actual QA accounts must be created with the supported Auth dashboard/API on the correct project and independently verified. Never write directly to managed auth tables.

**Notifications.** Reuses transactional events and receipt markers, explicitly filtered by workspace. Default buyer scope on v1; admin requires server staff. Inbox and count are ready for foreground polling. Config expressly returns push=false. APNs/FCM device registration, consent, device unlink, provider delivery receipts and on-device background tests remain a subsequent release; no provider tokens or push attempts are created.

**Tests.** SQLite and PostgreSQL with 132 published fictional catalog cards plus hidden draft, same-time ordering, multiple pages, bad cursors, spoofed identity, cross-transport replay, role scope, read-marker isolation, logout/revocation, and the platform-neutral client. Real provider/device identity and push delivery need separate verification. The existing pre-launch checkout pause remains unchanged.
