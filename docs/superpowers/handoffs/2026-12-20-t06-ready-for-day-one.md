# T-006 Day 1 push readiness handoff (2026-12-20)

Worktree: `/Users/bigz/75dayhard/locked75-t06-worktree`  
Branch: `task/T-006-social-notifications`  
Git state: uncommitted; no commit or push performed.

## Scope and result

Push notification implementation is present in this worktree. Members opt in through profile controls; dispatch is intended to run from the Supabase Edge Function and scheduled database worker. Task-completion pushes identify the actor, without XP, proof, or private check-in content. Handles containing common app-use imperative verbs use neutral copy. Push text does not tell recipients to open the app. Milestone events use generic copy.

Milestone progress check-ins are already implemented: one optional photo per private check-in, visible in the author's Journey history, with no XP. This follows D-031; the photo is not in the squad feed.

## Review

Independent reviewer `/root/t06_review` reviewed the task-copy diff and follow-up SQL guard. Result: no blocking findings. Reviewer confirmed the SQL word-boundary guard also catches an instruction embedded later in a handle (for example, “Hey, please open LOCKED75”). Reviewer did not inspect screenshot changes.

## Verification evidence

| Command | Result |
|---|---|
| `npm test` | PASS, exit 0: 28 files passed, 1 skipped; 228 passed, 3 todo |
| `npm run test:db -- tests/integration/push.test.ts` | PASS, exit 0: 40/40; expected `invalid_quiet_hours` output comes from an existing negative test |
| `npm run test:db` | PASS, exit 0 in earlier full run: 11 files, 126 tests |
| `npm run test:edge` | PASS in earlier run; synthetic VAPID request only, no provider send |
| `npm run typecheck` | PASS, exit 0 |
| `npm run lint` | PASS, exit 0 with 6 existing unrelated warnings |
| `npm run build` | PASS, exit 0 |
| `npm run test:e2e -- tests/e2e/notifications.spec.ts` | PASS, exit 0: 41/41 (Chromium emulation with mocked push subscription) |
| Full `LOCKED75_SCREENSHOT_DIR=test-results/screenshots npm run test:e2e` | FAIL, exit 1: 339 passed, 14 failed in broad parallel run; failures included timeouts in unrelated navigation/offline flows and a push-paused assertion. Do not count full E2E as passing. |
| `git diff --check` | PASS, exit 0 |

The focused push E2E does not test real provider delivery or iOS Safari. No actual iPhone test was performed.

## Changed implementation paths for this follow-up

- `public/sw.js`
- `supabase/functions/dispatch-push/{worker-core.ts,push-sender.ts,runtime-smoke.ts}`
- `supabase/migrations/20261220190000_t06_task_push_copy.sql`
- `tests/{unit/push-worker.test.ts,unit/service-worker.test.ts,integration/push.test.ts}`
- `docs/product/docs/DECISIONS.md`

Generated screenshot changes and pre-existing untracked artifacts remain in the worktree; they were not reviewed in this follow-up.

## Production Supabase setup completed

With owner approval, production setup was performed on 2026-12-20:

- Set four Edge Function secrets: `T06_WORKER_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (VAPID subject is `mailto:marcalexis86@gmail.com`). Existing Supabase URL/service-role secrets were left in place.
- Deployed `dispatch-push`; remote status is ACTIVE, JWT verification disabled as configured, version 2.
- Applied and verified migrations `20261215090000`, `20261215100000`, `20261220190000`, and `20261220210000`.
- Stored `T06_DISPATCH_URL` and the matching `T06_WORKER_SECRET` in Vault. Verified only names, never read values.
- Verified Cron job `t06-push-dispatch` is active on `* * * * *`.
- No test subscription exists yet, so production provider delivery was not exercised.

The VAPID public key for the app host is kept outside the repository at `/tmp/locked75-vapid-public-key.txt`. Set it as the app host's `VAPID_PUBLIC_KEY` environment variable and redeploy the app. Do not set the private key in the app host.

## Remaining launch blockers

- The production app host and URL are unknown in this workspace. The host must receive `VAPID_PUBLIC_KEY` and the app must be deployed with the T-006 code.
- HTTPS production app deployment is not verified. iPhone Web Push needs the deployed site installed to the Home Screen and permission granted by each member.
- Delivery while the phone is locked/app is closed, permission opt-in, and actual notification appearance remain unverified on iPhone.

## Required next step

The human owner must review the uncommitted app diff and handle commit/merge/deployment under the project's release process. Set the public VAPID key in the app host, deploy the web app, then test opt-in and a task-completion push on a real iPhone before telling the group push is ready. Keep the local app running only for local testing; it does not prove production push delivery.

Do not claim production readiness until the full `TEST_PLAN.md` release gate passes. No commit, push, deploy, or secrets were performed as part of this handoff.
