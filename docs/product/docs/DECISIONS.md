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
