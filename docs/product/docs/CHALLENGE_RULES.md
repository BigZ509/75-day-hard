# Challenge rules and equivalency model
**Proposed v1 defaults pending group agreement.** These are not official 75 Hard rules or medical advice.

## Shared standard, personal execution
All members share the same eight scoring slots and fixed XP weights. 70 XP shared health/discipline; 30 XP personal development. Same maximum 100 XP/day. Approve comparable effort, evidence and achievable targets BEFORE the challenge begins. A schedule or intensity adaptation must preserve the intent, not create an easy loophole. Regular paid driving or attending class is not deliberate skill development by itself. No double-counting one activity for two scoring slots.

| Slot | XP | Student example | Trucker example | Evidence |
|---|---:|---|---|---|
| Workout | 20 | Gym/home exercise | Parked resistance bands/bodyweight/gym or agreed recovery session | Photo or workout screenshot + target attestation |
| Movement | 15 | Agreed steps or activity | Walking safely during stops or approved equivalent | Step/activity screenshot |
| Nutrition | 15 | Follow sustainable meal plan | Road-friendly meal plan/prep | Meal journal or photo per approved plan |
| Reading | 10 | Book, e.g. 10 pages | Book or agreed equivalent listening duration | Title, pages/minutes, summary |
| Hydration | 5 | Personal target | Personal target | Counter/confirmation |
| Reflection | 5 | Daily reflection | Daily reflection | Brief written response |
| Career/skill | 20 | 60 min focused engineering | 60 min business, logistics, skills, finance education | Timer/log and artifact or written takeaway |
| Personal growth | 10 | 30 min coding practice | 30 min language, communication, planning, other skill | Configured proof |

Exercise duration, steps, dietary plan, water targets and time commitments are examples; agree safe individualized levels, including rest/recovery. No prescribed weight loss rate, gallon requirement or excessive daily exercise. Weight or photos are never ranked. Reading/listening equivalency must be agreed; audiobook logging while safely parked, no interaction while driving. Do not compete by sacrificing sleep, required breaks or safe driving.

## Lifecycle
Challenge starts on a group-approved local date; default timezone America/New_York. Server generates 75 calendar days (not 75×24 hours). Use UTC instants for storage, IANA zone for boundaries, half-open intervals [start, next midnight). Day 1 begins at group midnight. Week 1=days 1–7, ..., week 10=64–70, week 11=71–75. Weekly max 700 except final 500. Use a shared zone despite truck travel and handle DST. No new daily tasks after 75.

Group rules and each participant's commitment schedule are versioned and accepted. Freeze competitive target, evidence and weight for the week. Changes take effect at the next week boundary after group approval. Do not edit historical instances. Members must finish onboarding before start; late join/withdrawal requires policy approval and should not silently enter a ranked week.

## Scoring
- Full credit per slot once validated target/evidence is submitted; zero otherwise. No partial or bonus competitive XP in v1. A counter may show progress but grants full XP only once target reached. A submitted photo is not certainty that the activity occurred.
- Acceptance is provisional pending dispute. Ledger entries are append-only; rejection creates a reversal; successful appeal creates reinstatement. One net credit per task. Rankings derived from ledger and day records, never editable from client.
- Perfect day = all required slots valid and no unresolved task after finalization. Missed task loses its XP and breaks perfect-day streak; challenge calendar does not restart. Display provisional streak as such if corrections possible. Exempt days pause (do not extend or break) streak by proposed default; require documented approval without medical details.
- Late offline proof: draft saved is NOT submitted. Default manual review request, no automatic backdating. Proposed request window 24 hours after cutoff; peer/admin can approve based on evidence; approval logged. If no connection, label queued; on reconnect retry; user sees status. Client capture time is advisory.
- At cutoff mark incomplete tasks missed provisionally and post one group digest: the day has closed and how many members had a perfect day (left out when nobody did). Each member privately also sees their own missed categories, in kind words; the digest never names who missed what (D-050). Pending late/dispute requests are clearly labeled and corrections generate updated status. Proposed dispute window 24h after day closes, review decision by 48h; finalization blocks on unresolved disputes and alerts admin. Weekly standings final only after all days settle; no punishment before finalization.
- Rank by weekly earned XP, then number of perfect days; equal remaining results share rank. No punishment if all eligible members earn full score, last-place tie unresolved, fewer than two eligible members, or unresolved disputes. Proposed: participants with an approved excused day/partial membership are displayed as exempt from that week's competitive ranking and consequence; do not grant phantom XP. Overall report shows earned XP and eligible-day consistency, separately from rankings; decide final overall comparison before launch.
- Consequences: group-approved, opt-in pool (e.g. choose group playlist, organize hangout, short educational presentation), can decline/replace unsafe or unsuitable items. No extra exercise, sleep/food deprivation, humiliation or surprise financial obligation. No punishment for emergency/medical exemption. No auto-selection until rules accepted.

## Milestones
Day 1 baseline; Day 7 first week; Day 15 habit review; Day 25 one-third; Day 38 midpoint checkpoint; Day 50 two-thirds; Day 60 final stretch; Day 75 recap. Weekly review optional but encouraged. Check-in: accomplishments, obstacle, measurable progress, next adjustment; private photos optional. Milestones are independent of perfect-day streak; missing a check-in does not add/subtract XP unless group explicitly changes rules.
