# Open-source registry and adoption policy
Research checked 2026-12-11 for Trophy docs/catalog/license and selected platform docs. Other links are prior research candidates, not fresh source-level audits. The owner gave green light to reuse appropriate code, not to ignore licenses or install everything.

| Resource | Decision | Purpose / notes |
|---|---|---|
| [Trophy UI](https://github.com/trophyso/ui) | Adopted; MIT confirmed | All 17 components installed at commit `bf4d489d84833a1408fecba58b971337ef949f23` (audited 2026-12-11: published registry identical to that commit). Minimal theme unmodified. Local patches and license text: `THIRD_PARTY_NOTICES.md`. No hosted Trophy service. |
| [shadcn/ui](https://github.com/shadcn-ui/ui) | Adopted (M1) | MIT. Copied via CLI 4.24.1: input, label, textarea, alert, card, drawer (`components/ui/`), imports pointed at the project's `cn` helper. Runtime deps pinned: `radix-ui` 1.8.4, `vaul` 1.1.2 (both MIT). Session cookies: `@supabase/ssr` 0.12.7 (MIT) |
| [Next.js](https://github.com/vercel/next.js) | Adopt | App Router/PWA; use existing compatible version |
| [Supabase](https://github.com/supabase/supabase) | Adopted (T-002, local only) | Auth, database, storage, realtime, cron. Pinned: CLI `supabase` 3.6.0 (MIT, dev dependency, runs the local stack in Docker) and `@supabase/supabase-js` 2.120.0 (MIT). Hosted quotas/pricing must be checked separately before any hosted project |
| [Lingo](https://github.com/sanidhyy/duolingo-clone) | Reference/adapt if audited | Progress and interactions only; previous MIT finding requires per-file recheck; no branded assets |
| [StreakFlow](https://github.com/avinashchavan1/streakflow) | Reference/adapt if audited | Habits, score, progress; no full fork |
| [BeHabit](https://github.com/sammarxz/behabit) | Reference/adapt if audited | Check-ins and habit history |
| [Ritual](https://github.com/tangent-labs-dev/ritual) | Reference/adapt if audited | Offline/IndexedDB patterns |
| [75 Together](https://github.com/ananyaPal2001/75-together) | Reference only until license verified | Shared challenge and photo journal |
| [Habiterr](https://github.com/teacupweb/habiterr), [LifeXP](https://github.com/mbaffour/lifexp) | Optional candidates | Habit customization and gamification; verify repo, license and code first |
| [Habitica](https://github.com/HabitRPG/habitica), [Loop](https://github.com/iSoron/uhabits) | Reference only | Broad habit logic; copyleft/asset concerns; avoid transplanting code |
| [Dexie](https://github.com/dexie/Dexie.js) | Adopted (T05) | 4.4.7, Apache-2.0; IndexedDB drafts and queue |
| [fake-indexeddb](https://github.com/dumbmatter/fakeIndexedDB) | Adopted (T05 test utility) | 6.2.9, Apache-2.0; in-memory IndexedDB implementation for Node unit tests only |
| [browser-image-compression](https://github.com/Donaldcwl/browser-image-compression) | Adopted (M2) | 2.0.2, MIT; shrinks and re-encodes photos to JPEG in the browser (also converts HEIC). The server checks again |
| [sharp](https://github.com/lovell/sharp) | Adopted (M2) | 0.35.6, Apache-2.0 (direct pin of the copy Next already ships). Its prebuilt libvips binaries (`@img/sharp-libvips-*` 1.3.5) are LGPL-3.0-or-later, installed unmodified as separate packages. Server-side image check, resize and metadata stripping (D-028) |
| [Uppy](https://github.com/transloadit/uppy) | Defer | Resumable uploads if simple uploader insufficient; [integration guide](https://uppy.io/docs/guides/supabase-storage/) |
| [Serwist](https://github.com/serwist/serwist) | Optional | Service worker if needed; avoid duplicate workers |
| [web-push](https://github.com/web-push-libs/web-push) | Adopted (T06; owner approved 2026-12-20, D-036) | `web-push@4.0.0`, MPL-2.0 per pinned package metadata; imported only by `supabase/functions/dispatch-push/deno.json` through Deno npm compatibility in Supabase Edge Runtime 1.81.0 (not a root npm dependency). Smoke-tested in the local Edge Runtime: module import, synthetic VAPID keys, an encrypted VAPID-signed request built but not sent, and the real worker/sender against a closed local port; no provider request made. Advisory check 2026-12-20: `npm audit` on a lockfile-only npm resolution of the function's two `npm:` imports (`web-push@4.0.0`, `@supabase/supabase-js@2.120.0`; 26 packages, `--ignore-scripts`, nothing installed) found 0 vulnerabilities. This approximates the Deno graph; Deno may resolve transitive ranges differently, and no Deno lockfile is committed. Notice in `THIRD_PARTY_NOTICES.md`. |
| [Zod](https://github.com/colinhacks/zod), [React Hook Form](https://github.com/react-hook-form/react-hook-form) | Adopt as needed | Typed validation and forms |
| [Lucide](https://github.com/lucide-icons/lucide), [Geist](https://github.com/vercel/geist-font) | Adopt | Icons and typography; verify asset terms |
| [Motion](https://github.com/motiondivision/motion), [Canvas Confetti](https://github.com/catdad/canvas-confetti) | Optional | Subtle celebrations only; prefer CSS if adequate |
| [DiceBear](https://github.com/dicebear/dicebear) | Optional | Avatars; verify selected style license, avoid remote user identifiers |
| [Sonner](https://github.com/emilkowalski/sonner) | Adopt if not already included | Feedback toasts |
| [Recharts](https://github.com/recharts/recharts) | Adopted (T01b) | 3.11.3, MIT; required by Trophy points-chart. Paired with react-is 19.3.1 to match React 19 |
| [Vitest](https://github.com/vitest-dev/vitest), [Playwright](https://github.com/microsoft/playwright) | Adopt | Unit, integration and browser testing |

## Audit checklist before code adoption
Record repo URL, pinned commit or version, license text, artwork/asset license, exact copied source paths, local destination, transitive dependencies, compatible React/Tailwind/Next version, security advisory results, actual test/build evidence, modification notes and decision. Verify package integrity and review scripts before install. Don't execute arbitrary repository scripts. Keep upstream source outside app or ignore it; copy selected files only. Add attribution and copyright notices for copied files. Use the existing package manager and lockfile. Avoid overwriting customized components when running a registry command. No API keys for Trophy UI itself; do not install hosted Trophy SDK just for components.

## Additional sources
- Trophy catalog https://ui.trophy.so/docs/components
- Requirements https://ui.trophy.so/docs
- Theme https://ui.trophy.so/docs/styles
- Usage https://ui.trophy.so/docs/usage
- License https://github.com/trophyso/ui/blob/main/LICENSE.md
- PWA https://nextjs.org/docs/app/guides/progressive-web-apps
- shadcn drawer https://ui.shadcn.com/docs/components/drawer
- Supabase storage https://supabase.com/docs/guides/storage/security/access-control
- Supabase Cron https://supabase.com/docs/guides/cron

Keep one source-of-truth dependency register in the application repo; update this list with exact audit results before implementation. No upstream source snapshots are included in this kit.
