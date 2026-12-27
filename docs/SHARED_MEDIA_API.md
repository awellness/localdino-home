# Shared Media Library — implementation contract
Owner-approved 2026-12-27. Current PR ships the tested server-side domain boundary, deterministic reference index, source repository and signed canonical gateway. The two internal source readers are deployed; no customer-facing catalog or editor is live.
 
## Entitlements
| Plan | Shared library | Manual media editing |
| --- | --- | --- |
| Review Basic / Pro (Advanced legacy alias) | Eligible reusable photos; browse, preview, choose | No |
| Social | Photos, video, audio, B-roll | Yes, with editing role |
| Complete | All media | Yes, with editing role |
 
Review native picker remains photo-only even on Complete; automatic output fitting may remain part of existing publishing flows. Review-only uploads can be added as a narrowly scoped photo-upload operation when the native plan allows it; not enabled by this initial guard. The native publishing/creation entitlement, AI render allowances, approval gates and rights checks continue to apply. Existing verified agency/admin capabilities must be resolved by the server without using email, inferred plan status, or global access based on a paid tier.
 
The canonical entitlement resolver must return a verified account-bound grant from billing and identity, with `accountId`, `verified`, `plan` and optional authoritative module flags. The current parent auth endpoint returns session identity and handoff capability, not verified account entitlements. No new shared endpoints should be exposed until the resolver and scoped provider adapter are connected. Never treat beta as paid or use client-supplied plan/role fields. Existing beta and native routes remain unchanged in this PR.
 
## Repository interface (server only)
- `resolveAuthorized({userId,businessId}) -> {grant,entitlement}`: current canonical membership, matching business and account, verified platform-admin flag when applicable; current account subscription/entitlements. No email-only lookup.
- `listScoped({userId,businessId,accountId,photoOnly}) -> rows` and `getScoped({userId,businessId,accountId,assetId}) -> row`: recheck membership and plan in storage/provider boundary, check native mapping is active, enforce scope, and exclude unavailable assets. Never accept a caller-supplied remote URL. For writes, re-check at commit and before any render or spend.
- Normalized rows have canonical UUID `id`, `accountId`, `businessId`, `status`, `mimeType`, title, dimensions where verified, service tags, provenance (real/stock/ai/unknown), explicit `reuseAllowed` verified from rights/consent and native policy. A missing or unverified permission must not become true.
- Public DTO exposes only safe metadata; native provider locators, credentials and private remote URLs remain server-side. A future preview/download route must verify the same scope and short-lived grants; no broad public storage bucket.

## Integration checklist
- [x] Server entitlement and role guard; tenant and rights filter; reference-only DTO; format recipe planning and unit tests.
- [ ] Claude: bind verified account entitlements from billing, including actual agency override policy and plan aliases.
- [x] Read-only native source inventory and verified tenant crosswalk. Pilot only Jersey; other businesses remain separate until explicitly selected by owner. Preserve all existing originals and native metadata. No automatic dedup by title or filename.
- [x] Add deterministic, request-time reference index and signed read-only native adapters (Review photo_library and Social media). Idempotent source identity scoped to canonical business; keep existing asset locations. Actual shared API must use verified scoped repository with stable canonical IDs; no cross-business copies.
- [ ] Provide authorized thumbnails/preview/select and paginated search, service and provenance filters. Review picker honors eligible photos, existing posting permissions and product-specific usage. Social library retains native advanced features including research-driven B-roll.
- [ ] Index new uploads at source; preserve rights/approval and original file. Derivatives reference original and store recipe/dimensions, usage history separate. No destructive resize or duplicate originals. Design presets square 1080x1080, portrait 1080x1350, vertical 1080x1920, landscape 1200x630 are configurable starting points, not official platform upload limits. Preview crop or fit; verify platform requirements at publishing.
- [ ] Connect existing Social editor, mic recording, clip/B-roll timeline and voiceovers; subscription and role gates server-side on every advanced operation; existing AI credit limits separately enforced.
- [ ] Test verified plan matrix, downgrade/revocation, staff/agency, other business isolation, native picker usage, mobile and platform outputs. Roll out to Jersey after live adapter and authorization tests pass.

## Deployment checkpoint (2026-12-27)
- Social source bridge private-repo PR #201 merged and Render live at commit 8f32c7e; 707/707 build tests. Canonical Supabase localdino-media edge v1 ACTIVE. Both reject unsigned POST (401); Social health returns OK. No paid resource or database schema changes.
- Native source results are fetched through signed server-only requests with live membership and exact approved login/business crosswalk checked each page; no provider URLs in the returned inventory. Parent repository verifies billing before and after source reads. Positive authenticated live roundtrip is still pending verified billing connection; mocked signed roundtrip and local tests pass (41 tests in parent).
- The draft PR deliberately does not expose a browser route or native picker yet. Consent/rights and authorized previews must be connected before reuse. No billing, storage, or native photo picker changes.
