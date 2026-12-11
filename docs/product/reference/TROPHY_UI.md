# Trophy UI source and acquisition guide
Verified public docs on 2026-12-11. Repository `https://github.com/trophyso/ui` lists MIT license (Copyright 2026 Trophy). Preserve the upstream notice and license for copied portions. Docs list 17 components, React 18+, Tailwind v4+, shadcn CLI. Components are open-code React components accepting data from any backend; no Trophy backend account needed. Official theme starter path: `apps/www/content/themes/trophy-minimal-theme.css`. Usage default import path `@/components/ui/<component>` depends on local alias.

## Get source (agent station, after permission approval)
Official repository: https://github.com/trophyso/ui
Direct upstream ZIP: https://github.com/trophyso/ui/archive/refs/heads/main.zip
License: https://github.com/trophyso/ui/blob/main/LICENSE.md
Docs: https://ui.trophy.so/docs ; https://ui.trophy.so/docs/styles ; https://ui.trophy.so/docs/usage

In an approved scratch directory outside application source:
```bash
git clone --depth 1 https://github.com/trophyso/ui.git trophy-ui-reference
git -C trophy-ui-reference rev-parse HEAD
git -C trophy-ui-reference status --short
```
Inspect license, registry source, theme and dependency manifests. Record commit hash and exact component paths. Do not run upstream app/scripts automatically. The download was attempted in the packaging environment but DNS resolution failed; no actual upstream code or archive is included in this ZIP. The external download link points to mutable main; pin after acquisition.

## Install selected components
From inspected application root, only after shadcn initialized and stack compatible. Examples use npm/npx; use existing package manager and pinned approved CLI version for reproducibility. Review registry contents and dependency changes before installing; do not use auto-overwrite. Do not install all components at once.
```bash
# First spike (official documented pattern)
npx shadcn@latest add https://ui.trophy.so/streak-badge
npx shadcn@latest add https://ui.trophy.so/points-badge
npx shadcn@latest add https://ui.trophy.so/streak-card
```
The full manifest in `../config/trophy-components.json` has all 17 doc URLs, install commands, phases and use decisions. `@latest` is an example, not a locked version. Review the exact copied files and lockfile. Ensure semantic theme tokens compile (Tailwind v4). Test a client-component usage example with actual props from docs; map domain state through wrappers, never send client-computed scores to backend.

## Component decisions
Use leaderboard-rankings as the primary ranking interface; card/podium optional after rank data works. Use streak-calendar for completed-day history, milestone-list/card for upcoming check-ins, unlocked for celebration only after verified milestones. Points-chart/awards are secondary, not above daily tasks. Points-boost is deliberately disabled for competitive mode; levels optional post-MVP. No imitation of copyrighted branding/assets. Preserve the library visual style and adapt theme via semantic tokens.
