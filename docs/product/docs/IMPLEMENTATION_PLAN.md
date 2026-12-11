# Implementation plan | staged, functional slices

Do not let the visual prototype become an unrelated fake frontend. Implement a first end-to-end slice early. Each ticket is scoped; after a slice, run tests, independent review, visual check, learning checkpoint, owner approval. Exact commands depend on existing repo/package manager and must be recorded in handoff.

| ID | Work package | Dependencies | Exit criteria |
|---|---|---|---|
| T00 | Inspect project, audit upstream, plan decisions | None | Repo status, compatible stack, license/commit registry, unresolved decisions, approved first slice; no unapproved installs |
| T01 | App shell + Trophy component spike | T00 | shadcn setup, actual Trophy streak badge/card/points badge rendered from fixtures, theme, Today and tab shell; screenshots 360/390/430, lint/build |
| T02 | Auth + private group + membership/RLS | T00,T01 | two real local accounts join via invitation; outsider denied; migrations and auth tests |
| T03 | Challenge setup + 70/30 commitments | T02 | versioned rules/presets, approval, daily generation, student/trucker fixture, fixed weights and cutoff tests |
| T04 | Vertical slice: photo task | T03 | real camera/gallery upload to private Storage, server validation, idempotent submission, ledger XP, Today refresh and evidence permissions |
| T05 | All task types + offline recovery | T04 | movement photo, reading summary, counter, confirmation, timer/log, combined proof, local drafts and retries; no offline XP |
| T06 | Social feed + notifications | T04,T05 | real feed across two accounts, outbox/inbox, Web Push opt-in, quiet mode, delivery failures handled |
| T07 | Daily closure + streak + dispute | T03–T06 | cutoff jobs, missed digest, late approval, reversal, recomputation, restart-safe jobs; DST/clock tests |
| T08 | Weekly rankings + consequence | T07 | Trophy rankings/card/podium, ties/exemptions/final week, finalization and approved safe consequence |
| T09 | Journey + milestones | T05,T07 | 75-day calendar, Trophy streak/calendar/milestone components, optional private check-ins and final recap |
| T10 | PWA install + device hardening | T05–T09 | installed iOS/Android, phone camera, push, connectivity recovery, accessibility; real device evidence |
| T11 | Release verification | T10 | all nine release scenarios and security checks; full independent review, known limits and human signoff |

## First slice details
T01 starts with a fixture-driven component playground and real upstream components (not screenshot recreation). Use official theme and a narrow mobile shell. Mock data explicitly labeled. Confirm component prop mapping and style parity. Implement one actual submission flow in T04 before polishing all five screens. Keep task UI reusable with data-driven schemas. No extra XP features/mascot. Stop after each ticket and hand off.

## Proposed repository organization
```
app/(auth)/
app/(challenge)/{today,friends,rankings,journey,profile}/
components/ui/                 # registry imports
components/domain/             # task row, proof drawer, navigation, adapters
features/{challenges,tasks,evidence,scoring,social,journey,offline}/
lib/{supabase,validation,time}/
supabase/{migrations,tests}/
tests/{unit,integration,e2e}/
docs/                          # concise design/architecture decisions
```
Adapt to actual repo; don't move files gratuitously. Do not invent agent station command syntax.

## Learning checkpoints
T01 explain component props, theme and state. T02 explain identity versus authorization and RLS. T03 explain versioning and task generation. T04 trace proof upload through transaction, ledger, idempotency. T06 explain outbox/retries and realtime vs push. T07/T08 explain deadline races, streaks, score reversal and ranking eligibility. T09 explain derived progress. T10/T11 explain PWA limitations, tests and release gate. Human should be able to trace the changed code before committing.
