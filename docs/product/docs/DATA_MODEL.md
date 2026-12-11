# Data and interface contracts (proposed, not migrations)
Use UUIDs, UTC timestamptz, foreign keys, appropriate indexes, check constraints, explicit status enums and audit timestamps. Validate schema against existing repo. IDs below are conceptual.

| Entity | Key fields and constraints |
|---|---|
| profiles | user_id PK/auth FK, handle, avatar, preferences |
| groups / group_members | group_id, user_id, role, status; unique membership; no self role escalation |
| group_invites | token_hash, expiry, max uses, revoked_at |
| challenges | group_id, start_date local, timezone, duration=75, state, current rules version |
| challenge_rules / rule_acceptances | immutable version, category weights, cutoff, policy JSON; member acceptance tied to version |
| task_definitions / commitment_versions | member, category slot, title, measurement, target, evidence requirements, XP, effective week, approval state |
| daily_tasks | challenge/member/day_index/slot unique; immutable snapshot of approved definition, due_at, status |
| upload_intents / evidence | task, uploader, private object path unique, type, size, hash, status, visibility; no public URL |
| submissions | daily_task, idempotency_key scoped to actor, attempt, fields, received_at server, local capture time advisory, review status |
| reading_logs | submission_id unique, title, medium, pages/minutes, summary |
| point_ledger | task_id, submission_id, effect_id unique, amount signed, reason, event time; only trusted writes |
| disputes / review_decisions | submission, initiator, reviewer, reason, status, decision timestamps and audit |
| daily_results | challenge/member/day unique, XP, perfect flag, exemption, state, revision |
| weekly_results | challenge/member/week/revision unique, XP, perfect days, eligibility, rank, status; current projection and immutable final history |
| milestone_checkins | challenge/member/milestone unique, responses, optional private evidence |
| consequence_pool / assignments | approved version, safe description, assignee, week, status, deadline, proof optional |
| activity_events | group_id, actor, event_id unique, type, safe payload, created_at |
| notifications / push_subscriptions | notification event+recipient unique; endpoint per user/device, expiry, preference flags |
| event_outbox / delivery_attempts | event_id, type, payload, state, attempts, next_retry, lease; recipient/delivery key unique |

## Invariants
Exactly one active competitive instance per slot/day/member. All eight slot weights sum to 100 (70/30); no member can mutate weights mid-week. Net per-task ledger ∈ [0, configured XP]; day total <=100. Enforce via transactional RPC locking and unique event keys, not an unreliable client read-then-write. Exemptions auditable. Only approved versions materialize instances. Historical versions and final revisions preserved. No private object path accepted from arbitrary client without upload intent ownership.

## Command contracts (names illustrative)
- `createChallenge(config)`, `joinGroup(inviteToken)`, `proposeCommitments(version)`, `approveCommitments(member, version)`, `acceptRules(version)`.
- `getToday(challengeId)` → server day, dueAt, slots, status, XP, provisional flag.
- `createUploadIntent(taskId, mime, bytes)` → authorized upload info + expiry; `finalizeSubmission(taskId, idempotencyKey, intentId?, typedFields)` → receipt and server-computed score.
- `requestLateReview(taskId, reason, evidenceRef)`, `dispute(submissionId, reason)`, `resolveDispute(id, decision)` → audit and corrections.
- `getLeaderboard(challengeId, week)` → rank, XP, max, perfect days, status, eligibility; `getFeed(cursor)` → authorized safe event projection.
- `saveCheckin(milestone, responses, optionalPrivateEvidence)`; `subscribePush`, `setPreferences`, `listInbox`.
- Worker-only `closeDueDays(now)`, `finalizeDueWeeks(now)`, `dispatchOutbox(now)`. Public users cannot invoke arbitrary time or privileged processing.

Error responses distinguish unauthenticated, forbidden, invalid fields, missing proof, conflict/duplicate, deadline passed, offline/pending, retryable service failure. Return stable error codes plus human messages. Do not leak raw database errors or group membership to outsiders.

## Policy matrix
Owner can read own tasks/evidence, propose changes and submit; group members can read shared feed/ranks and group-visible proof; admins can manage invites/rules and adjudicate authorized disputes, not access private milestone photos by default; outsiders no access. Worker writes derived data. Explicitly test revoked membership, forged role and expired signed URLs. Admin actions audited; reviewers cannot approve own disputes by default.
