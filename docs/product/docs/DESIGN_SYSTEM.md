# Design system | Trophy-first

## Direction (selected by owner)
Primary reference https://ui.trophy.so/ — reuse actual Trophy components, do not redraw them. Neutral minimalist UI, understated borders, readable hierarchy, semantic accent colors, small celebratory moments. Duolingo inspiration is limited to engagement mechanics (streaks, daily quests, milestones, social competition). Strava-style activity patterns are secondary. No cartoon mascot, loud neon, gradient overload, generic desktop dashboard, or arbitrary bento grids on mobile.

## Foundation
Next.js App Router + TypeScript + Tailwind v4 + shadcn/ui + Trophy UI. Trophy docs require React 18+, Tailwind v4+, shadcn project structure. Use Geist as proposed default; Inter acceptable if existing repo already uses it. Use shadcn semantic CSS variables and Trophy minimal theme starter from `apps/www/content/themes/trophy-minimal-theme.css` after fetching and auditing the upstream repository. Reference https://ui.trophy.so/docs/styles. Do not create duplicate theme systems. Map required core/action/feedback/rank token pairs to Tailwind v4 aliases. Validate contrast in both themes; don't assume defaults pass for every text size. See config/design-tokens.json for illustrative overrides, not production CSS.

## Layout tokens (proposed)
4px spacing grid; page padding 16px mobile; row gap 12px; section spacing 24px; 12–16px cards/drawers. Text 16px default; captions 12–14px with sufficient contrast; headings 20–28px; tabular numerals for XP. 44px minimum target, 48px primary button. Bottom navigation includes safe-area inset and body bottom padding; avoid keyboard overlap. Desktop centered content, optional wider two-column layout. Use system theme by default with manual selection.

## Screen layout contract
| Screen | Above the fold | Secondary content |
|---|---|---|
| Today | Day/75, daily completion, compact streak/XP, first unfinished tasks | Remaining tasks, friend status and upcoming milestone |
| Friends | Activity feed and status filters | Proof preview, reactions, optional nudges |
| Rankings | Week selector, provisional/final label, ranking list | Trophy podium, rule/consequence details, overall switch |
| Journey | Calendar with today, day number, checkpoints | Trophy streak calendar, milestone list, recap |
| You | Profile, personal commitments, group rules | Theme, privacy, notifications and settings |

### Today reference wireframe (not final artwork)
```
locked75                         [bell] [avatar]
DAY 18 OF 75                       [12 day streak]
[============-------------------]  24% elapsed
Today: 3/8 completed                  35/100 XP
[==========---------------------]
SHARED COMMITMENTS
[icon] Workout         Photo required      [>]
[icon] Reading         10 pages + summary  [>]
... unfinished first; completed can collapse ...
PERSONAL GROWTH
[icon] Engineering     60 min              [>]
[icon] Coding practice 30 min              [>]
[ Today | Friends | Ranks | Journey | You ]
```
Progress, XP and elapsed days are distinct. Rank info on Today is compact or below tasks; don't make task completion require scrolling past large charts. Keep incomplete tasks prominent. Cards are not required around every row.

## Component map
Trophy: streak-badge/card/calendar, points-badge/awards/chart, leaderboard-rankings/card/podium, milestone-card/list/grid/badge/unlocked. Shadcn: Button, Drawer (Dialog on desktop), Progress, Avatar, Tabs, Input, Textarea, Select, Switch, Alert, Skeleton, Sonner. Custom: mobile navigation, task row, proof picker, offline status, reading form, consequence status, challenge progress. See config/trophy-components.json for all upstream components. No XP boost in competitive mode.

## Interactions and accessibility
- Tap a row opens appropriate drawer; native photo picker/gallery, preview, submit. Show explicit uploading, saved locally, accepted, late, rejected and retry states. Don't use dummy checkboxes for required photo proof.
- Animation only after confirmed acceptance; no blocking celebration. Reduced motion and accessible live status. Do not use color as sole indicator; pair labels/icons. No animation if offline draft only.
- Confirm destructive actions and rule changes, not ordinary logging. Preserve draft on dismiss with clear discard option.
- Verify 320–430px widths, landscape, keyboard, enlarged text, contrast, real iOS Safari and Android Chrome. Mock browser tests aren't equivalent to physical device tests.
