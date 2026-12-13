# LOCKED75

A phone-first, installable web app for a private friend group running a shared **75-day discipline challenge**.
Members have different schedules and goals (for example, college students and long-haul truck drivers), so the
app rewards **consistency with agreed commitments**, not body changes, income, or sheer volume of activity.

Inspired by 75 Hard, but a custom challenge, not the official program, and not medical advice.

> **Status: early preview.** Milestone 1 (sign-in, squads, challenge setup, goals, daily checklist with XP, squad feed) runs in production. Milestone 2 works end to end on a local Supabase stack: photo proof (shared with the squad or private), daily closure with perfect days and streaks, weekly rankings, the Journey calendar with private milestone check-ins and the day-75 recap, and live in-app notifications. OS push notifications, disputes and consequences come in Milestone 3.
> The app shows **mock data only**: no accounts, database or real progress yet. Challenge rules below are
> **proposed defaults** until the group approves them.

---

## How it works

### 1. The challenge
- **75 calendar days** for the whole group, on one shared time zone (proposed: America/New_York). Day 1 starts at
  group midnight. Missing a day breaks your streak, but the calendar never restarts.
- Everyone has the **same eight daily slots and the same point weights**. Only *how* you meet each slot is personal.

### 2. Daily slots (proposed v1: 100 XP per day)
| Shared (70 XP) | XP | Personal development (30 XP) | XP |
|---|---:|---|---:|
| Workout | 20 | Career / skill (e.g. 60 min of focused study or work-skill practice) | 20 |
| Movement (steps or an agreed activity) | 15 | Personal growth (e.g. 30 min of practice on another skill) | 10 |
| Nutrition (follow your own agreed plan) | 15 | | |
| Reading (book or agreed listening) | 10 | | |
| Hydration | 5 | | |
| Reflection | 5 | | |

Targets are agreed by the group **before** the start, so goals stay comparable and safe for each person's life.
No partial or bonus points: a slot earns full XP once its proof is accepted, otherwise zero.

### 3. Proof
- Workouts and movement need a **photo or screenshot**. Reading needs the **book, the amount, and a short summary**.
- Credit is only given after the server accepts a submission. A draft saved on your phone isn't a submission.
- Points are **provisional** while a short dispute window is open. Corrections are recorded, never silently edited.

### 4. The daily loop
Open **Today** → see what's left → tap a task → take or choose a photo, or fill in the short form → submit →
the server accepts it → your points, the group feed and the rankings update. At the day's cutoff, missed tasks
are marked and the group gets **one** summary of who missed what.

### 5. Weekly rankings and consequences
- Weekly rankings by points earned, then by number of perfect days. Ties share a rank.
- The last-place consequence comes from a **safe, opt-in list the group agrees on beforehand** (for example,
  picking the group playlist or organizing a hangout). No extra exercise, food or sleep deprivation,
  humiliation, or surprise costs, and no punishment for emergency or medical exemptions.

### 6. Milestones
Check-ins on days 1, 7, 15, 25, 38, 50, 60 and 75 (reflection plus an optional **private** photo), and a final
recap after day 75. Milestones never change anyone's score.

### 7. Privacy and safety
- Proof photos are private to the group; milestone photos are private by default. No public storage bucket.
- The server decides eligibility, scores and deadlines. The app never trusts points or timestamps sent by a phone.
- Never prompts a driver to use the app while driving. Quiet hours and notification controls are built in.

---

## Screens (planned)
**Today** (the main screen) · **Friends** (activity feed) · **Ranks** (weekly standings) · **Journey** (75-day calendar
and milestones) · **You** (commitments, rules, settings). Designed for 360–430 px phones first: 44 px touch targets,
16 px text, light and dark mode.

## Tech stack (planned; versions pinned in T00, installed from T01)
| Layer | Choice |
|---|---|
| App | Next.js (App Router), TypeScript, installable PWA |
| UI | Tailwind CSS v4, shadcn/ui, [Trophy UI](https://github.com/trophyso/ui) gamification components (MIT) |
| Backend | Supabase: Auth, Postgres with row-level security, private Storage, Realtime, Cron |
| Tests | Vitest (unit), Playwright (browser tests and phone-size screenshots) |

Trophy UI provides the streak, points, leaderboard and milestone components. LOCKED75's own data drives them;
no Trophy account or hosted service is used.

## Roadmap
| Ticket | Work | Status |
|---|---|---|
| T00 | Inspect project, audit upstream libraries, list open decisions | Done |
| T01 | App shell and Trophy component spike (mock data) | Done |
| T02 | Accounts, private group, membership and security rules | Done (M1) |
| T03 | Challenge setup and commitments | Done (M1) |
| T04 | First real flow: photo task, from upload to points | Done (M2) |
| T05 | All task types, offline drafts and retries | Planned |
| T06 | Group feed and notifications | Partly (M1 feed; M2 in-app notifications and live updates; OS push in M3) |
| T07 | Daily closure, streaks and disputes | Partly (M2: closure, perfect days, streaks; disputes in M3) |
| T08 | Weekly rankings and consequences | Partly (M2: rankings; consequences in M3) |
| T09 | Journey calendar and milestones | Done (M2) |
| T10 | PWA install and real-device hardening | Planned |
| T11 | Release verification | Planned |

## How development works
Each ticket is a small, reviewable slice: **research → implementation → independent code review → owner approval**.
Every checkpoint needs real evidence: phone-size screenshots (360/390/430 px), passing tests, lint and build
results. The owner reviews the diff and makes every commit. Nothing ships without the release checks in
`docs/product/docs/TEST_PLAN.md`.

## Repository layout
| Path | What's there |
|---|---|
| `AGENTS.md` | Rules for anyone (human or AI agent) working in this repo |
| `docs/product/START_HERE.md` | Entry point to the product and technical contracts |
| `docs/product/docs/` | Requirements, challenge rules, design system, architecture, data model, test plan, decisions |
| `docs/product/config/` | Trophy component catalog, design tokens, sample challenge and scoring fixtures |
| `docs/product/reference/TROPHY_UI.md` | How Trophy UI is acquired and pinned |

| `app/` | Next.js routes: Today and the other tabs, plus `/playground` (Trophy components with mock data) |
| `components/ui/` | Trophy UI components (copied at a pinned commit; see `THIRD_PARTY_NOTICES.md`) |
| `components/domain/` | LOCKED75's own components: task list, progress, tab bar, wrappers around Trophy |
| `lib/` | Calendar math, slot definitions (read from the kit's config), adapters to Trophy props, mock fixtures |
| `tests/` | Unit tests (Vitest) and phone-size browser tests (Playwright) |
| `docs/screenshots/` | Phone-size screenshots captured by the browser tests at each checkpoint |

## Getting started
Requires Node 24 and npm 11.

```bash
npm install
npx playwright install chromium   # first time only, for the phone tests
npm run dev                       # http://localhost:3000 opens Today; components at /playground
npm run dev:phone                 # the same, reachable from a phone on your Wi-Fi (prints the address)
```

| Check | Command |
|---|---|
| Unit tests | `npm test` |
| Phone-size browser tests + screenshots (builds the app first; needs local Supabase running, signs in real test users by email code) | `npm run test:e2e` |
| App settings for `npm run dev` from the local stack (writes git-ignored `.env.local`) | `npm run db:env` |
| Lint, type check, production build | `npm run lint`, `npm run typecheck`, `npm run build` |
| Local Supabase (needs Docker Desktop running; first start downloads a few GB) | `npm run db:start` / `npm run db:stop` |
| Rebuild the local database from `supabase/migrations/` | `npm run db:reset` |
| Database permission tests (real signed-in test users) | `npm run test:db` (local Supabase must be running) |

## Licenses
- Trophy UI is MIT licensed (Copyright (c) 2026 Trophy). Copied components will keep their notice in a third-party notices file.
- A license for LOCKED75's own code hasn't been chosen yet.
