# LOCKED75

**A private 75-day challenge for you and your friends.** Eight small commitments a day, photo proof, weekly ranks,
and a calendar that never sends you back to day 1.

LOCKED75 is a phone-first web app you can install on your Home Screen. It was built for a friend group with very
different lives (college students, long-haul truck drivers), so it rewards **consistency with goals you agreed on**,
not weight loss, income or who trained the longest.

<p align="center">
  <a href="docs/media/walkthrough.mp4">
    <img src="docs/media/walkthrough.gif" width="300" alt="Walkthrough of LOCKED75: signing up, adding a workout photo, reaching a perfect day, then the Friends, Ranks, Journey and You tabs">
  </a>
</p>
<p align="center">
  <b><a href="docs/media/walkthrough.mp4">Watch the full walkthrough</a></b> (80 seconds, no sound). The preview above plays at double speed.<br>
  <sub>Recorded in the running app with sample accounts and illustrated photos. The camera and the notification prompt are simulated.</sub>
</p>

> **Status:** early version, in use by a small private group. Push notifications and the camera flow still need testing
> on real phones. Disputes, late reviews and last-place consequences aren't built yet. See [Roadmap](#roadmap).

Inspired by 75 Hard, but this is a custom challenge. It isn't the official program, and it isn't medical advice.

**Contents:** [Screens](#screens) · [How the challenge works](#how-the-challenge-works) ·
[Privacy and fairness](#privacy-and-fairness) · [How it's built](#how-its-built) · [Run it locally](#run-it-locally) ·
[Project layout](#project-layout) · [Roadmap](#roadmap)

## Screens

| Today | Friends | Ranks | Journey |
|:---:|:---:|:---:|:---:|
| <img src="docs/media/today.png" width="190" alt="Today: eight frames, seven of them filled, with 90 of 100 XP"> | <img src="docs/media/friends.png" width="190" alt="Friends: each squad member's eight tasks for the day in a row"> | <img src="docs/media/ranks.png" width="190" alt="Ranks: weekly standings with XP per person per day"> | <img src="docs/media/journey.png" width="190" alt="Journey: the 75-day calendar with perfect days ticked"> |
| Eight frames to fill. A photo you add becomes its frame. | Everyone's day at a glance, with reactions, comments and a photo wall. | Weekly standings, then a recap once the week is over. | All 75 days, your streak and private check-ins. |

The fifth tab, **You**, holds your avatar, goals, notification settings and squad. You can also keep a private
**roadmap** (a personal plan, written by hand or imported from JSON). It never affects your score.

## How the challenge works

1. **Start a squad** and invite friends with a link. Sign-in uses a 6-digit email code, so there's no password.
2. **Agree on the rules.** Pick day 1 and a shared time zone. Everyone sets their own goals, and the squad admin approves them.
3. **Fill eight frames a day.** Each task earns its full XP once the server accepts it. There are no partial or bonus points.
4. **Finish all eight for a perfect day.** Missing one breaks your streak, but the 75 days carry on.
5. **Compare weeks.** Ranks go by XP, then by perfect days. Ties share a rank, and every week starts fresh.

### The eight daily tasks

Everyone has the same tasks and the same points. Only your goal for each one is personal.

| Task | XP | What you submit |
|---|---:|---|
| Workout | 20 | Photo or screenshot |
| Career / skill | 20 | Minutes and what you worked on |
| Movement | 15 | Photo or screenshot, such as your step count |
| Nutrition | 15 | Photo or short note |
| Reading | 10 | Book, amount and a short summary |
| Personal growth | 10 | Minutes and what you worked on |
| Hydration | 5 | Count or confirmation |
| Reflection | 5 | A few written words |
| **Total** | **100** | |

Days close at midnight in the squad's time zone and become final 24 hours later. Until then, results are marked
**provisional**. Private check-ins open on days 1, 7, 15, 25, 38, 50, 60 and 75, and never earn XP.

The full rules, including parts that are proposed but not built, are in
[CHALLENGE_RULES.md](docs/product/docs/CHALLENGE_RULES.md).

## Privacy and fairness

- **You choose who sees each photo:** your squad or only you. The XP is the same, and you can change it later.
- **Photos are never public.** They sit in a private bucket, and the server checks access on every request. Location
  and other metadata are removed on upload.
- **Check-ins are yours alone.** Not even the squad admin can read them.
- **Nobody is called out.** When a day closes, the squad sees how many people had a perfect day. Only you see what you missed.
- **The database keeps the score.** It decides deadlines, XP and streaks, and ignores points or times sent by a phone.
- **No signal is fine.** You can keep a task on your phone and have it sent when you're back online. It counts only once
  the server accepts it.
- **Notifications are optional,** with quiet hours and a pause. Log tasks only when parked.

## How it's built

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript, installable as a PWA |
| Interface | Tailwind CSS v4, shadcn/ui conventions, and the project's own "Camera Roll" design in light and dark |
| Backend | Supabase: email-code sign-in, Postgres with row-level security, private Storage, Realtime, scheduled jobs |
| Photos | Compressed in the browser, then checked and stripped of metadata on the server with `sharp` |
| Offline | Drafts in IndexedDB (Dexie), with safe retries |
| Push | Web Push, sent by a Supabase Edge Function |
| Tests | Vitest for units and database permissions, Playwright at four phone widths in light and dark |

```mermaid
flowchart LR
  phone["Phone<br/>installed web app"]
  app["Next.js server<br/>pages, actions, photo routes"]
  db[("Postgres<br/>rules, XP, results")]
  files[("Private photo<br/>storage")]
  push["Push worker<br/>Edge Function"]

  phone -->|"tasks and photos"| app
  app -->|"as the signed-in member"| db
  app -->|"checked photos only"| files
  db -->|"live updates"| phone
  db -->|"every minute"| push
  push -->|"notifications"| phone
```

Three choices shape the rest:

- **Scores change only inside database functions.** They check who is calling, so a modified client can't award itself XP.
- **The browser has no direct access to photo storage.** Removing someone from a squad ends their access to its photos right away.
- **Days are closed by a database job** every five minutes. It can run twice safely and catches up after downtime.

More detail: [architecture](docs/product/docs/ARCHITECTURE.md) · [data model](docs/product/docs/DATA_MODEL.md) ·
[decision log](docs/product/docs/DECISIONS.md) · [database rules](supabase/README.md)

## Run it locally

You need **Node 24**, **npm 11** and **Docker Desktop** (running). Everything stays on your machine, so you don't need
a Supabase account.

```bash
git clone https://github.com/BigZ509/75-day-hard.git
cd 75-day-hard
npm install
npm run db:start     # local Supabase; the first start downloads a few GB
npm run db:env       # writes .env.local from the local stack
npm run dev          # http://localhost:3000
```

Sign in with any made-up address, such as `you@example.test`. No real email is sent: the code arrives in the local inbox
at <http://127.0.0.1:55324>.

To try it on a phone on the same private Wi-Fi, run `npm run dev:phone` and open the address it prints. Push
notifications need HTTPS, so they won't work this way. See [push setup](docs/product/docs/T06_PUSH_OPERATIONS.md).

### Checks

| What | Command | Needs local Supabase |
|---|---|:---:|
| Lint, types, production build | `npm run lint`, `npm run typecheck`, `npm run build` | No |
| Unit tests | `npm test` | No |
| Database and permission tests | `npm run test:db` | Yes |
| Browser tests and screenshots | `npx playwright install chromium` once, then `npm run test:e2e` | Yes |
| Push worker smoke test | `npm run test:edge` | Yes |

`npm run db:reset` rebuilds the local database from the migrations and **deletes its data**. `npm run db:stop` shuts it down.

## Project layout

| Path | What's there |
|---|---|
| [`app/`](app) | Routes: sign-in and onboarding, the five tabs, challenge setup, roadmaps, photo APIs |
| [`features/`](features) | Queries and server actions, grouped by feature |
| [`components/domain/`](components/domain) | LOCKED75's own components |
| [`components/ui/`](components/ui) | Base components, and Trophy UI components (most are shown only at `/playground`) |
| [`lib/`](lib) | Calendar, streak, photo and import logic, without screens |
| [`supabase/`](supabase) | Migrations, local configuration and the push worker |
| [`tests/`](tests) | Unit, database and browser tests |
| [`docs/product/`](docs/product) | Requirements, rules, design, architecture, decisions and test plan |

## Roadmap

| Area | Status |
|---|---|
| Accounts, squads, invites, goals and approvals | Done |
| All eight tasks, photo proof, per-photo sharing | Done |
| Day closing, streaks, weekly ranks and recap | Done |
| Journey calendar, private check-ins, day-75 recap | Done |
| Reactions, comments, photo wall, avatars, onboarding | Done |
| Personal roadmaps | Done |
| Offline drafts, push notifications, Home Screen install | Built, needs testing on real phones |
| Disputes, late reviews and exemptions | Planned |
| Last-place consequences from a safe, opt-in list | Planned |
| Full [release checklist](docs/product/docs/TEST_PLAN.md) | Planned |

Work ships in small pieces: research, implementation, independent review, then the owner's approval. Contributors and
AI agents should start with [AGENTS.md](AGENTS.md).

## Credits and license

Streak, points, leaderboard and milestone components come from [Trophy UI](https://github.com/trophyso/ui) (MIT). The
copied versions and local changes are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). No Trophy account or
hosted service is used.

LOCKED75's own code doesn't have a license yet.
