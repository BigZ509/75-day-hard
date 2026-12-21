# Decisions and assumptions register

## Owner-established requirements
- Trophy UI aesthetic primary; mobile ease and real functionality; open-source-first approach approved in principle.
- 75-day shared challenge, customized comparable tasks for truckers and students, workout/step photo proof, book summary, immediate task notification and end-of-day missed notices, milestone progress, weekly rankings and last-place consequence.
- Owner-controlled learning checkpoints, independent review and commits; existing agent station boundaries preserved.

## Proposed defaults requiring group/owner confirmation
| Decision | Recommendation | Why it matters |
|---|---|---|
| Shared/personal weighting | 70/30, eight slots, fixed XP | fairness; impacts scoring/schema |
| Target standards | group approves safe equivalents; career 60m + personal 30m example | avoids easier goal manipulation; no universal health targets |
| Start/date/zone | start date TBD, America/New_York, midnight | schedule/cutoffs; no start date invented |
| Failure | missed XP, reset perfect-day streak, same calendar | maintains competition |
| Proof | provisional credit, disputes; manual late review | no trust in local timestamp |
| Review windows | 24h late/dispute request; 48h decision target | day/week finalization; overdue unresolved blocks consequence |
| Exemption | pauses streak; not ranked in affected week | prevents punishing emergencies; needs agreement |
| Ties | XP then perfect days; share rank/no tied last penalty | fairness |
| Overall rank | total XP + separately eligible-day consistency; treatment of exempt weeks TBD | comparison must not silently penalize safety |
| Consequence | safe opt-in preapproved pool; group selection method TBD | no coerced punishment; ties/all-perfect none |
| Evidence privacy | shared evidence visible within squad when consented; private check-ins by default; reviewer scope | privacy and dispute rights |
| Data retention | propose deletion of proof 30 days after challenge finalized; confirm user export/deletion policy | storage/privacy |
| Notifications | in-app plus opt-in push; quiet hours; group digest on missed | driver safety and spam controls |
| Membership | pre-start join; late join/leave policy TBD | weekly comparability |
| Appearance | Trophy minimal theme, Geist, light/dark | avoid previous neon/blue cartoon proposal |
| Stack | Next.js/TypeScript/Tailwind v4/shadcn/Supabase | inspect existing repo before migration |

No approved production budget, hosting account, credentials, exact dependency versions or existing app repo supplied here. Ask only for blocking decisions during the relevant ticket. Record approvals as versioned decisions, do not rewrite historical rules. Default local/synthetic development until group agrees.

## Approved decisions (versioned)
| ID | Date | Decision | Approved by |
|---|---|---|---|
| D-001 | 2026-12-11 | Repository `locked75` (GitHub `BigZ509/75-day-hard`, public for now); npm as package manager | owner |
| D-002 | 2026-12-11 | Stack pins for T01: Next.js 16.5.1, React 19.3.1, TypeScript 5.9.3, Tailwind CSS 4.3.5, shadcn conventions (CLI 4.24.1), lucide-react 1.90.0 | owner |
| D-003 | 2026-12-11 | Appearance: Trophy minimal theme, Geist, light and dark (system default with manual choice) | owner |
| D-004 | 2026-12-11 | Trophy UI pinned at commit bf4d489 (MIT). Copied files may be patched locally; every patch is documented and tested | owner |
| D-005 | 2026-12-11 | Visual verification with Playwright screenshots at 360/390/430 px; every checkpoint needs a working screenshot and working tests | owner |
| D-006 | 2026-12-11 | Maximize direct reuse of Trophy UI: acquire all 17 components and keep Trophy's original styling, spacing, typography and animation; shadcn/ui only where Trophy has no component; no unnecessary custom redesigns; new screens must look like a natural extension of Trophy | owner |
| D-007 | 2026-12-11 | Keep the documented T01 patches to copied Trophy files (fluid week cells, readable future captions and today icon, 44px action button). They exist only to meet the design system's 44px, contrast and no-horizontal-scroll rules | owner |
| D-008 | 2026-12-11 | Trophy components are installed with the official shadcn CLI pinned to 4.24.1 (not @latest): dry run first, patched files protected from overwrite, installed files checked against commit bf4d489 | owner |
| D-009 | 2026-12-11 | Each Trophy component is wired to the Supabase backend in the ticket that creates its data (T04 points, T07 streaks, T08 leaderboards, T09 milestones). points-boost is never shown in competitive mode | owner |
| D-010 | 2026-12-11 | points-boost, points-levels-list and points-levels-timeline are installed but used only in the playground (competitive rules; levels are post-MVP) | owner (confirmed 2026-12-12) |
| D-011 | 2026-12-11 | Today: Trophy milestone-card shows the next check-in; the Trophy streak card leaves Today (playground now, Journey in T09); the streak stays compact at the top per the wireframe | owner (confirmed 2026-12-12) |
| D-012 | 2026-12-11 | react-is 19.3.1 is pinned explicitly next to recharts 3.11.3 (npm otherwise resolved react-is 16) | owner (confirmed 2026-12-12) |
| D-013 | 2026-12-11 | Trophy items are installed by the pinned CLI from local copies of the audited registry items, with only dependency references rewritten: their bare names resolve to shadcn's registry, and `https://ui.trophy.so/all` is not a valid single item for CLI 4.24.1 | owner (confirmed 2026-12-12) |
| D-014 | 2026-12-11 | Sign-in by email one-time code (6 digits). Magic links are not used: on iPhone they open Safari, not the installed Home Screen app | owner |
| D-015 | 2026-12-11 | Development backend is local Supabase in Docker via the Supabase CLI pinned as a dev dependency. No hosted project or paid provisioning yet | owner |
| D-016 | 2026-12-11 | Database permissions (RLS) are proven by Vitest integration tests that sign in as real synthetic users against the local stack | owner |
| D-017 | 2026-12-11 | Kit T02 is split: T-002 database, RLS and invite/join functions (no UI); T-102 sign-in screen, sessions, invite page, two-account browser test | owner |
| D-018 | 2026-12-12 | Every app tab requires sign-in; signed-out visitors see only sign-in and invite pages (`/playground` stays public as a dev showcase) | owner |
| D-019 | 2026-12-12 | The email code is typed into one shadcn Input field with `autocomplete="one-time-code"` (no six-box widget) | owner |
| D-020 | 2026-12-12 | Until photo proof ships, workout and movement are shown but locked: they can't be completed and award no XP; the other six slots (65 XP) work. No day can be perfect, so streaks stay 0 until then | owner |
| D-021 | 2026-12-12 | Members' goals are approved by the squad admin (one tap); the admin's own goals are marked self-approved. Approved changes after the start apply from the next week | owner |
| D-022 | 2026-12-12 | Milestone-based delivery: one approved plan per milestone, autonomous execution, Codex reviews at security-heavy stages; the owner still commits, merges and approves deploys | owner |
| D-023 | 2026-12-12 | Clarifies D-021: a member's first approved goals apply during the current week (week 1 before day 1), without retroactive credit: tasks start on the day of approval, with no tasks or XP for earlier days. Later changes to approved goals take effect the following week | owner (confirmed 2026-12-12) |
| D-024 | 2026-12-12 | Milestone 1 closed. The optional owner exercise (safeNext unit tests) is deferred: the open-redirect guard is covered end to end by the browser test "sign-in never sends people to another site" (other sites, //host, /\host, dot-segments, javascript:, empty) | owner |
| D-025 | 2026-12-12 | Milestone 2 scope: photo proof, daily closure and streaks, weekly rankings (no consequences), Journey and milestone check-ins, in-app notifications and live squad updates. Deferred to Milestone 3: OS push notifications, disputes and late review, punishments/consequences | owner |
| D-026 | 2026-12-12 | Workout and movement photos are shared with the squad by default, with a per-photo opt-out. The author always sees them; active members see shared photos only, through short-lived links; admins get no extra access; removed members and outsiders never. Check-in photos are always private. Location data is always stripped | owner |
| D-027 | 2026-12-12 | Days are closed by a scheduled database job (pg_cron): an idempotent closure function runs every few minutes and catches up after downtime | owner |
| D-028 | 2026-12-12 | Photo proof is stored only by one server route that checks the real image type, size and dimensions and strips all metadata, using the Supabase secret key (server environment only, never NEXT_PUBLIC). Clients have no Storage write permission; completion accepts only intents the route marked stored. Supersedes D-020's lock | owner |
| D-029 | 2026-12-12 | Photos are served only by the server route `/api/photo`, which checks on every request, as the viewer, that they may see the photo (D-026 rules), and responds with `private, no-store`. Clients have no Storage read policy at all, so nobody can mint a signed link, and access ends the moment a member is removed or a photo is unshared. Replaces D-026's "short-lived links" (review T-103 stage A, R1/R2: a signed link's lifetime is chosen by the caller and outlives a removal) | owner |
| D-030 | 2026-12-13 | In-app notifications: every squad event notifies each other active member (a row that only points at the event, so it holds nothing private). No separate bell: the unread count sits on the Friends tab and Friends doubles as the inbox ("New" markers, Mark read). Day-closed summaries notify everyone. Live updates through Supabase Realtime, which applies RLS per subscriber | owner (confirmed 2026-12-20; phone push details D-039) |
| D-031 | 2026-12-13 | Milestone check-ins open on their milestone day only (local calendar day, like tasks), for members with approved goals, once each; four answers of 1–1000 characters and an optional photo; private to the author (admins included); no XP; the feed says only that the milestone was reached | owner (confirmed 2026-12-20) |
| D-032 | 2026-12-13 | Rankings: weekly XP, then perfect days; ties share a rank (1, 2, 2, 4). The Trophy podium shows only when the top three places have no ties (it can show one person per place); otherwise the list carries the shared ranks | owner (confirmed 2026-12-20) |
| D-033 | 2026-12-13 | Deferred to Milestone 3: cleaning up photos uploaded but never attached to a task or check-in (their upload slots expire after 15 minutes and score nothing). Needs a scheduled server job using the Storage API, not SQL | owner (confirmed 2026-12-20) |
| D-034 | 2026-12-20 | Supersedes D-025's deferral of OS push only: Web Push (opt-in, quiet hours, pause, device removal, outbox worker) stays in T-006. The rest of D-025's Milestone 3 deferrals stand. Real-device push is still unverified and must be tested on actual iOS and Android devices before T-005/T-006 can be marked Done | owner |
| D-035 | 2026-12-20 | Push endpoint ownership: a browser endpoint moves to the account that registers it last. `register_push_subscription` takes `pg_advisory_xact_lock(hashtextextended(endpoint, 0))` before cancelling the former owner's queued deliveries and deactivating their row, and its upsert only updates a row the caller owns; otherwise it fails with `endpoint_owned` (SQLSTATE P0001). Only a device's owner can remove it or cancel its deliveries | owner |
| D-036 | 2026-12-20 | `web-push@4.0.0` (MPL-2.0) is approved as the Edge worker's Web Push/VAPID library, pinned in `supabase/functions/dispatch-push/deno.json`; no root npm dependency | owner |
| D-037 | 2026-12-20 | Nutrition proof photos may be shared in the squad feed, following the workout/movement photo sharing controls; members can opt out per photo, and the author can always see their own photo | owner |
| D-038 | 2026-12-20 | Saving a photo in a local task draft requires the member's explicit opt-in; explain that the image stays on this device and allow discard | owner |
| D-039 | 2026-12-20 | Keep Friends as the in-app notification inbox and automatically send eligible squad event notifications as phone-level Web Push after each member opts in once, including while the app is closed or the phone screen is locked. Use task-completion copy that identifies the member without showing evidence, XP, or private check-in content, and never prompt a driver to use the app while driving. Provide notification controls and quiet hours; delivery cannot display while a phone is fully powered off | owner |
| D-040 | 2026-12-20 | Personal roadmaps are private to their owner (squad members and admins included) and are enforced with owner RLS policies plus column-level update grants. A deliberate exception to the rule that clients write only through security-definer functions, because roadmaps are non-scoring: they never award XP or touch results, the feed or notifications | owner |
| D-041 | 2026-12-20 | Roadmaps are created by hand or through a generic JSON import with a start date the user chooses. No built-in personal templates, and nothing is created for a user automatically | owner |

All challenge rules above (weights, dates, windows, consequences and the rest) remain proposed defaults until the group approves them.
