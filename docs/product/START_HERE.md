# LOCKED75 | Agent station starter kit
**Prepared December 11, 2026 • Planning handoff, not a running application**

## Goal
Build an installable, phone-first 75-day challenge for a private friend group. Members have comparable daily commitments but different career and lifestyle goals. The owner wants weight-management habits and software engineering growth; truck-driver friends may pursue business, finances or other skills. Trophy UI is the selected visual foundation; use Duolingo's engagement mechanics, not its branding or cartoon aesthetic.

## Start in this order
1. Read `AGENTS.md`, `docs/PRODUCT_REQUIREMENTS.md`, `docs/CHALLENGE_RULES.md` and `docs/DESIGN_SYSTEM.md`.
2. Inspect the existing project and its current agent station workflow. Do not create a second repo or overwrite existing docs/configuration without reviewing them. If no project exists, propose a new repo.
3. Read `reference/TROPHY_UI.md`, `config/trophy-components.json` and `docs/OPEN_SOURCE_REGISTRY.md`. Audit imports and pin versions before installation. The upstream library is **not** vendored in this kit.
4. Read `docs/DECISIONS.md` and return a concise list of unresolved rules to the owner. Development on unaffected work can proceed after approval; don't silently lock proposed rules.
5. Execute only the first approved work package in `docs/IMPLEMENTATION_PLAN.md`. Use `agents/00_KICKOFF.md` as the first prompt.
6. Review `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/TEST_PLAN.md`, and the sample JSON configs when the corresponding feature is in scope. These are contracts, not implemented code.

## Working with the kit
Extract this ZIP into a separate planning folder or copy its files into your project after inspecting conflicts. Do not overwrite an existing AGENTS.md or README; merge the relevant requirements. All files are Markdown/JSON so agents can read them without OCR or parsing a PDF.

## Authority
- Explicit owner requirements: 75 days, phone usability, customization with comparable commitments, photos for workouts/steps, book summaries, group task/missed-task notifications, milestones, weekly rankings and last-place consequences, Trophy UI aesthetic.
- Recommended design: 70/30 model, fixed shared categories, points, privacy, stack, timeline. These are proposed defaults unless the owner confirms them. See DECISIONS.md.
- The group agrees to rules and safe consequences before starting. No dangerous challenges, mandatory body pictures, or unsafe driving interactions.
- Open-source adoption is authorized in principle; specific versions, license obligations and integration risks still need validation.

## Delivery status
No application repo was inspected or modified. No dependencies were installed. No upstream code was bundled or executed. The official Trophy catalog, installation pattern, style documentation and MIT license were checked; other candidates require a local audit. This kit was packaged and checked for consistency only, not application behavior.
