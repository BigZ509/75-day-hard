# Verification and release gate
Do not mark app ready until all nine scenarios have demonstrable pass evidence, the safety/security tests are green, and independent review plus human signoff are recorded. Browser emulation is not real-device evidence. Agent station verification is separate; do not confuse it with app verification.

| # | End-to-end scenario | Expected evidence |
|---|---|---|
| 1 | Private challenge and join | two test accounts join; expired/reused invite denied; outsider cannot access |
| 2 | Student/trucker customization | same 100 XP and 70/30 split, different approved goals; midweek mutation rejected |
| 3 | Photo and reading proof | real phone camera/gallery, workout/step evidence required, reading summary required, invalid image blocked |
| 4 | Scoring | same idempotency key and concurrent different keys for one task produce one net credit; client XP ignored; reversal/reinstatement correct |
| 5 | Social notification | another authorized account receives feed/inbox and actual opted-in phone push; expired subscription and retry tested |
| 6 | Daily closure | server cutoff including DST, provisional missed digest sent once, late request/correction handled, job retry safe |
| 7 | Weekly rankings | 700/500 caps, ties, all-perfect, exemptions, disputes, safe consequence after finalization; repeated job does not duplicate |
| 8 | Offline recovery | draft survives refresh/app reopen (when browser retains storage), explicit pending, reconnect submits once, logout privacy; failure recoverable |
| 9 | Entire 75-day lifecycle | injected clock simulates day 1–75 and week 11; accurate milestones, recap, no day 76; no unresolved results |

## Additional test matrix
- Unit: normalized slots sum 100, no double counting, task validators, date math using IANA zone, 10 full weeks + 5 days, day/weekly caps, streak pause/reset, tie policy, milestones.
- DB/integration: RLS read/write for each role; forged IDs/paths; revoked membership; direct ledger mutation denied; upload intent ownership, invalid type, oversize, orphan cleanup; transaction rollback; idempotency under concurrency; outbox retry and lease expiry; admin self-review restrictions.
- Browser: mobile nav, drawer keyboard/safe-area, 320/360/390/430 width, text scaling, touch targets, contrast, reduced-motion, offline/reload, form errors. Use Playwright mobile profiles and screenshots; record browser versions. Verify no horizontal overflow and no hidden important actions.
- Real device: iOS Safari and installed PWA; Android Chrome and installed PWA; camera/gallery permissions including denied, HEIC handling or clear fallback, notification permission and quiet hours, weak network, app switch/reopen. Push cannot be assumed delivered; in-app record must exist. No testing while driving.
- Security/privacy: signed URL access scope and expiry, private milestones, EXIF stripping, no secret in browser, no group proof in lock-screen push, retention/delete, rate limiting.
- Performance: measure basic task submission steps/time and upload sizes on actual phone, including poor network. No invented performance results.

## Deterministic fixtures
`config/sample-challenge.json` is proposal; `config/scoring-fixtures.json` contains expected values. Use synthetic accounts only. Clock injection is worker/test-only, never an end-user override. Include boundary exactly at next midnight, leap/DST dates and retry after cutoff. Record expected vs actual.

## Report format
For every case: ID, environment, commit/diff identity, commands, exit status, actual result, screenshot/log path (redacted), PASS/FAIL/BLOCKED/TIMEOUT/NOT RUN, remaining issue. Human signs off after reviewer. If real device access is missing, mark blocked and do not claim readiness.
