# LOCKED75 project agent instructions

## Operating rules
- Work on the current approved ticket only. Begin with git status, relevant files, existing tests and relevant docs. Never repeatedly scan the entire repo without a reason.
- Use the existing station's permission configuration and handoff mechanism. Do not change global Antigravity permissions, agent configuration, unrelated files or secrets. No broad approvals. No unapproved deployment, commits, pushes, paid service provisioning or destructive commands.
- Research agents may inspect public source and documentation via authorized read-only tools. Do not run third-party scripts or install dependencies during research. If permission is missing, stop that action and report it; do not bypass controls.
- Implementation agent writes only approved files. Independent reviewer reviews the diff and independently runs permitted checks. Visual verifier tests the running app in a browser; report simulated versus actual devices.
- Human owns architecture approval, learning checkpoint and git commits. Never auto-commit or push.
- Every handoff is a complete file, not terminal scrollback. Use station's existing file naming convention. Include commands, exit codes, test evidence, changed paths, unresolved items and next step. Explicitly distinguish PASS, FAIL, BLOCKED, TIMEOUT and NOT RUN. Never call a failed run successful.
- Keep shared context short: ticket, relevant contracts, changed files, acceptance criteria, concise handoff. Link to detailed reports instead of copying them into every prompt.

## Product guardrails
- Trophy UI + shadcn visual language. No Duolingo cloning, mascot or cartoon-first theme. Mobile Today tab is the primary workflow.
- 75-day group calendar; score is consistency, not weight loss or physical output. Workouts and movement require image evidence; reading requires brief summary. No extra competitive points for exceeding targets.
- User-specified goals only within approved group category/point constraints. Safe exemptions and notification controls; never prompt a driver to use the app while driving.
- Database is authoritative for eligibility, score and deadlines. Never trust client-supplied XP or timestamps. Never award XP for a local draft or fake upload.
- No public evidence bucket; private milestone photos by default; redact sensitive information. Use real permissions, not hidden buttons.
- Use approved reusable open source first; document upstream provenance and keep notices. Avoid unnecessary dependencies and external gamification services.

## Definition of done
Acceptance criteria demonstrated, relevant tests pass, independent review complete, security/privacy checked, mobile screenshots verified, learning checkpoint prepared, limitations reported, human approves commit. Tests not run are not passing. No production-ready claim without the full release gate in TEST_PLAN.md.
