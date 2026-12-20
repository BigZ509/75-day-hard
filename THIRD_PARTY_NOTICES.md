# Third-party notices

## npm packages added in Milestone 2 (installed, not copied)
- `browser-image-compression` 2.0.2: MIT. Used in the browser to shrink photos before upload.
- `sharp` 0.35.6: Apache-2.0. Its prebuilt `@img/sharp-libvips-*` 1.3.5 binaries are LGPL-3.0-or-later and are installed
  unmodified as separate packages (dynamically linked), so they can be replaced. Used on the server for photo checks.

Their license texts ship in `node_modules/<package>/LICENSE`; no source was copied into this repository.

## Trophy UI
- Source: https://github.com/trophyso/ui
- Revision: commit `bf4d489d84833a1408fecba58b971337ef949f23` (2026-11-20)
- License: MIT (full text below)

| Local file | Upstream path | Status |
|---|---|---|
| `components/ui/streak-badge.tsx` | `apps/www/registry/trophy/ui/streak-badge.tsx` | unmodified |
| `components/ui/points-badge.tsx` | `apps/www/registry/trophy/ui/points-badge.tsx` | patched: label truncation on narrow screens |
| `components/ui/streak-card.tsx` | `apps/www/registry/trophy/ui/streak-card.tsx` | patched: unused import; forwards `referenceDate`/`onDayClick`; action button only with a handler, 44px |
| `components/ui/streak-calendar.tsx` | `apps/www/registry/trophy/ui/streak-calendar.tsx` | patched: week view fluid cells for phones, no dead buttons, today-icon and future-caption contrast; "today" follows `referenceDate` |
| `components/ui/button.tsx` | `apps/www/registry/trophy/ui/button.tsx` | unmodified |
| `app/trophy-minimal-theme.css` | `apps/www/content/themes/trophy-minimal-theme.css` | unmodified |
| `components/ui/leaderboard-rankings.tsx` | `apps/www/registry/trophy/ui/leaderboard-rankings.tsx` | patched (T01b): pagination controls are 44px targets, and the previous-page button has a label; initials, the current user's byline and the falling-rank color meet WCAG AA (4.5:1) in light and dark |
| `components/ui/leaderboard-card.tsx` | `apps/www/registry/trophy/ui/leaderboard-card.tsx` | unmodified |
| `components/ui/leaderboard-podium.tsx` | `apps/www/registry/trophy/ui/leaderboard-podium.tsx` | patched (T01b): no third-party avatar fallback: without avatarUrl the medal icon is shown (privacy; no request to pravatar.cc); rank numerals use foreground colors that meet WCAG AA in light and dark |
| `components/ui/milestone-badge.tsx` | `apps/www/registry/trophy/ui/milestone-badge.tsx` | patched (T01b): a locked badge fades only its artwork, so the milestone name stays readable (was 1.96:1 light, 2.68:1 dark) |
| `components/ui/milestone-card.tsx` | `apps/www/registry/trophy/ui/milestone-card.tsx` | patched (T01b): "See all" renders only when onSeeAllClick exists (no dead button), at a 44px minimum height |
| `components/ui/milestone-grid.tsx` | `apps/www/registry/trophy/ui/milestone-grid.tsx` | unmodified |
| `components/ui/milestone-list.tsx` | `apps/www/registry/trophy/ui/milestone-list.tsx` | unmodified |
| `components/ui/milestone-unlocked.tsx` | `apps/www/registry/trophy/ui/milestone-unlocked.tsx` | patched (T01b): Close and "Awesome!" are 44px targets; modal focus: focus moves in, Tab stays inside, and closing restores focus to the opener |
| `components/ui/points-awards.tsx` | `apps/www/registry/trophy/ui/points-awards.tsx` | patched (T01b): awarded points use a green that meets 4.5:1 in light mode (theme success on card is 3.1:1); each award's description is visible text (date under it); the tooltip icon is decorative |
| `components/ui/points-boost.tsx` | `apps/www/registry/trophy/ui/points-boost.tsx` | patched (T01b): the call-to-action link is a 44px target |
| `components/ui/points-chart.tsx` | `apps/www/registry/trophy/ui/points-chart.tsx` | unmodified |
| `components/ui/points-levels-list.tsx` | `apps/www/registry/trophy/ui/points-levels-list.tsx` | patched (T01b): rows stack in one column below 640px: the fixed 14rem + 12rem columns overflowed phones by 121px |
| `components/ui/points-levels-timeline.tsx` | `apps/www/registry/trophy/ui/points-levels-timeline.tsx` | unmodified |

The first five files and the theme carry a provenance header, and every local change is marked `LOCKED75 patch` in the code.
The 13 components installed in T01b were added with the shadcn CLI 4.24.1 from the audited registry items at this commit,
byte-identical to upstream at install time. Eight were then patched, each only where a phone check failed in the browser
(44px targets, WCAG AA contrast, horizontal overflow) or, for leaderboard-podium, to stop a third-party avatar request.
Patched files carry the provenance header; the five unmodified ones have none.

How T01b installed them: Trophy's registry items list their dependencies by bare name (for example `leaderboard-podium`),
which shadcn CLI 4.24.1 looks up in shadcn's own registry, so `shadcn add` of these items, or of `https://ui.trophy.so/all`
(a list, not an item), fails. The CLI was run on local copies of the audited items with only those dependency references
rewritten (to the local copies, and dropping `button`, already installed from Trophy). Component code was not changed.

```
MIT License

Copyright (c) 2026 Trophy

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## shadcn/ui
MIT License, Copyright (c) 2023 shadcn. https://github.com/shadcn-ui/ui
Copied with the shadcn CLI 4.24.1 (milestone M1): `components/ui/{input,label,textarea,alert,card,drawer}.tsx`. Only local
change: each file imports `cn` from `@/lib/utils` (the project's existing helper) instead of the `cn` npm package.

## web-push (Supabase Edge worker only)
Mozilla Public License 2.0 (MPL-2.0). https://github.com/web-push-libs/web-push. License text: https://www.mozilla.org/en-US/MPL/2.0/
`web-push@4.0.0` is imported unmodified at run time by `supabase/functions/dispatch-push` through Deno npm compatibility
(pinned in `supabase/functions/dispatch-push/deno.json`, D-036). It is not vendored, not modified, and not a root npm
dependency; its source stays available from the URL above as MPL-2.0 requires.

## npm dependencies (direct; exact versions pinned in `package.json`, all versions in `package-lock.json`)
| Package | Version | License | Package | Version | License |
|---|---|---|---|---|---|
| next | 16.5.1 | MIT | react / react-dom / react-is | 19.3.1 | MIT |
| @radix-ui/react-slot | 1.5.3 | MIT | @radix-ui/react-tooltip | 1.4.4 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 | clsx | 2.1.1 | MIT |
| tailwind-merge | 3.7.3 | MIT | lucide-react | 1.90.0 | ISC |
| recharts | 3.11.3 | MIT | next-themes | 0.4.6 | MIT |
| @supabase/supabase-js | 2.120.0 | MIT | @supabase/ssr | 0.12.7 | MIT |
| radix-ui | 1.8.4 | MIT | vaul | 1.1.2 | MIT |
| geist (font) | 1.10.0 | OFL-1.1 | | | |
| Dev: tailwindcss, @tailwindcss/postcss | 4.3.5 | MIT | Dev: typescript | 5.9.3 | Apache-2.0 |
| Dev: eslint / eslint-config-next | 9.39.5 / 16.5.1 | MIT | Dev: vitest / @playwright/test | 5.1.2 / 1.66.0 | MIT / Apache-2.0 |
| Dev: tw-animate-css | 1.4.0 | MIT | Dev: @types/node, react, react-dom | 24.19.5, 19.3.3, 19.3.0 | MIT |
