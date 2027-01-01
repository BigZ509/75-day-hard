# Technical architecture

## Approach
Modular monolith: Next.js/TypeScript frontend and server actions/route handlers, Supabase Auth/Postgres/private Storage/Realtime/Cron. No external gamification backend, queue broker, microservices or Kubernetes required. Trophy is presentational; our domain data drives props. Prefer SQL transactions/RPCs for state changes requiring atomicity. Frontend can only read authorized projections and invoke validated commands. Use service-role credentials only inside narrowly scoped server/worker boundaries, never in browser, logs or NEXT_PUBLIC variables.

```
Mobile PWA -> authenticated application endpoint -> Postgres transaction
                      |                                |
                 private Storage                   ledger + activity + outbox
                                                       |
                 in-app inbox <--- dispatcher ----> Web Push
                       ^                               |
                  Realtime/read API             retries/delivery logs
Cron -> close due days / reconcile / finalize weeks / dispatch pending jobs
```

## Functional modules
`features/challenges`: group rules, memberships, invitations, schedule; `tasks`: task definitions, daily instances, submissions; `evidence`: upload intent, validation, private retrieval; `scoring`: ledger, day results, standings, dispute corrections; `social`: feed and notifications; `journey`: milestone history; `offline`: IndexedDB queue and reconciliation. `components/ui` for imported UI; `components/domain` for app-specific wrappers; domain logic independent of components. Adapt existing layout if present.

## Evidence flow
1. Client requests upload intent for a task it owns. Authorize member, valid task and window; create random storage key scoped to user/challenge/task. Private bucket.
2. User selects native file, preview and compress. Accept supported image types (test HEIC handling explicitly); proposed 10MB limit after processing. Server checks actual file signature, decoded dimensions and size; reject invalid/oversized files. Strip location EXIF before group sharing. Compression failure must not lose original local draft. No shared face/location metadata by default.
3. Upload to scoped object path via authorized signed or authenticated method; do not let clients enumerate bucket. Then finalize submission with intent ID, stable idempotency key, required fields and task ID. Server checks object exists, ownership, approved template/version, target attestation, cutoff and upload validation.
4. In one DB transaction, lock relevant task, create submission, set provisional credit, append unique ledger effect, insert one activity event and outbox event. No success until transaction committed. Repeated finalize returns existing result. Incomplete uploads award nothing; scheduled cleanup removes orphaned objects after grace period.
5. Dispute/review is transactional, authorized and audited; reverse/reinstate ledger as necessary, update derived day and standings, emit corrections. Private body/milestone evidence never appears in feed by default. Users can choose crop/redact sensitive screenshots before uploading.

## Task photo delivery

The proof route strips metadata and saves a private JPEG. After responding it prepares two copies for task photos. The small copy is a square up to 320 px across. Tall screenshots use the top edge to keep the step count visible. The medium copy fits within 1080 × 1440 px. A failed copy does not invalidate an accepted submission. Check-in photos have no copies.

Clients request the original path through `/api/photo` with an optional `size=small` or `size=medium`. The route rejects direct copy paths and checks the viewer's session and row-level access to the original before any storage read or 304 response. A missing or inaccessible row returns 404. A database lookup error returns 503. Originals, check-ins and errors use `private, no-store`. Copies use `private, no-cache` with an ETag and vary by cookie. This permits local storage but requires authorization again before reuse. Unsharing prevents subsequent access by peers. It cannot erase a copy someone already saved.

The author changes visibility through `set_photo_sharing`. The feed, wall and recap use current sharing state. The original event and its reactions stay attached to the task. A visibility change has no scoring effect. Squad avatar artwork uses a separate permission check and never goes in the public asset directory.

## Offline and PWA
Dexie/IndexedDB stores minimal per-user pending drafts (including images with consent), queue UUID, task ID, local capture timestamp advisory, status and retry count. Scope per authenticated user, clear on logout or user removal with warning for unsent drafts; do not cache signed proof URLs or sensitive group data in service worker. Resume upload when app reopens/online; do not promise background sync on iOS. Storage can be evicted, so explicitly label saved locally and provide export/retry guidance if needed. App shell caching only initially; test installed and browser behavior. No offline XP, no notifications before server accepts.

## Notification delivery
Domain event inserted atomically with completion. Worker claims outbox rows with lock/lease, creates unique (event,recipient) inbox entries, sends push per subscription with bounded exponential retries, records outcome, drops expired endpoints (404/410). At-least-once delivery means duplicates possible at push provider; use stable notification tag when supported. Inbox is authoritative. Realtime is a hint to refetch authorized data, not score authority. Daily closure produces one group digest after cutoff; late decisions emit corrections. Honor preferences, quiet hours/manual parked-only mode; no proof images or sensitive health details on lock screen. Permission opt-in after explanation; iOS installed Home Screen PWA support and permission must be verified on device. No claim of exact delivery time.

## Scheduled jobs
Use server UTC now and each challenge's configured IANA zone. Poll for due boundaries, not a single hardcoded UTC cron. Idempotent unique (challenge, member, day/week) close/finalize keys; reconcile missed jobs on next run. Use transactional locks to resolve submission/closure races against the authoritative cutoff. Finalize week only when all day results and disputes settled. Retry/backoff, audit failures, expose admin unresolved queue. Run test with injected clock, DST forward/backward, final day and outage recovery.

## Security and operations
RLS for all client-reachable tables and Storage; tests with outsider/member/admin identities. Never allow direct writes to points/results/role/rule acceptance of others; signed URLs short-lived, membership rechecked at issuance. Realtime membership authorization. Rate limit invite, upload, submit, reactions and push requests. Random expiring invite tokens stored hashed; redact logs. Use schema migrations, seed synthetic users/data, backups and retention/deletion policy before real launch. No production deployment until human approval. Real-device testing, local test database and staging are separate.

## Primary references
https://supabase.com/docs/guides/getting-started/quickstarts/nextjs
https://supabase.com/docs/guides/database/postgres/row-level-security
https://supabase.com/docs/guides/storage/security/access-control
https://supabase.com/docs/guides/realtime/authorization
https://supabase.com/docs/guides/cron
https://nextjs.org/docs/app/guides/progressive-web-apps
