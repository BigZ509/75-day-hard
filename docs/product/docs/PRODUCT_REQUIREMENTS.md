# Product requirements

## Problem and audience
Private friend group wants a shared 75-day discipline challenge. College students and long-haul truck drivers have different schedules, resources and personal growth goals. Competition must reward adherence to agreed commitments rather than occupation, body change, income or volume of activity. Custom challenge inspired by 75 Hard, not the official fixed program.

## Priority and acceptance
| ID | Requirement | Acceptance |
|---|---|---|
| P01 | Phone-first PWA | Installable on supported phones; no horizontal scroll; thumb-friendly controls; direct task access |
| P02 | Private squads | Invite links/codes, member roles, consent to rules, group calendar |
| P03 | Custom commitments | Group-approved categories/targets/evidence; lifestyle presets; safe changes at week boundary |
| P04 | Proof | Workouts and steps require image evidence; reading requires book, quantity and summary; no credit before validated submission |
| P05 | Social | Group feed and in-app notifications on accepted task, perfect day and missed commitments; push opt-in |
| P06 | Competition | Weekly and overall score, ties, dispute process, preapproved safe last-place consequence |
| P07 | Progress | Day 1–75 calendar, completion rates, streaks, milestone check-ins, final recap |
| P08 | Reliability | Drafts survive reload where storage permits; retry failed uploads; clear offline/pending states |
| P09 | Trust | Private evidence, role-based access, server score/deadlines, audit trail, duplicate prevention |
| P10 | Customization | Personal goals, preset selection, theme, quiet hours and reminders; group-level rules |

## Core flows
Onboarding: account → create/join squad → choose preset → select goals → group approves comparable commitments → accept versioned rules → baseline check-in → start shared challenge.
Daily: open Today → see remaining tasks → tap task → native camera/gallery or required form → submit → server accepts provisionally → award once → update feed/rank → notification → end-of-day closure. Readable error/retry states.
Weekly: provisional standings → dispute/late review → finalize → assign safe consequence only if eligible → optional review and plan next week.
Milestone: show prompt in Journey and Today; save reflection and optional private photo; no competitive bonus. Final recap at day 75 after results settle.

## Screen scope
- Today: day/75, streak, daily progress, XP, unfinished tasks first, grouped shared and personal tracks, one-tap task drawer, compact friend status (not a full dashboard).
- Friends: feed with author, task, timestamp and optional authorized proof; reactions; missed-task summary; group members.
- Rankings: live provisional week, finalized past weeks, overall score, podium optional, consequence and tie state.
- Journey: calendar/75 days, check-ins, history, milestones, consistency separate from elapsed days, recap.
- Profile: commitments, rules, squad settings, appearance, privacy, notification and quiet-hour controls. Admin settings nested here.
- Task drawer: camera/gallery, preview, required fields, submit/retry, pending/accepted/rejected display. Reading uses book, page range or listening minutes, short takeaway. No mandatory description for ordinary photos.

## Out of scope for first release
AI proof detection, wearable/Apple Health automatic sync, public matchmaking, full social messaging, monetary pools, App Store app, full offline sync of private group data, custom mascot, bonus XP or levels that alter competition. No analytics framework unless needed.

## Usability targets (verify, not promises)
Basic photo flow in two or three intentional taps after opening Today; target under 10 seconds excluding photo capture/upload. 44px minimum interactive targets, 16px body/form text, safe-area fixed tab bar, no forced permission on launch, light/dark mode, screen reader labels, reduced motion. Test at 360, 390, 430 px and real phones. A friend should be able to complete a task without instruction.
