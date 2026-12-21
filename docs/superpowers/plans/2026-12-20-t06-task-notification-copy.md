# T-006 Task Push Copy Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Make opted-in phone notifications identify a teammate's accepted task completion without prompting anyone to use the app while driving or revealing evidence.

**Architecture:** Extend the existing server-only `prepare_push_delivery` RPC with safe event-derived copy. Carry that copy through the Edge worker and encrypted Web Push payload; have the public service worker display it with a neutral fallback. Check-in content, photos, XP, and task evidence remain outside the push payload.

**Tech Stack:** Supabase Postgres RPC, Supabase Edge Function, `web-push`, service worker, Vitest.

**Spec:** Owner decisions D-030, D-031, and D-039 in `docs/product/docs/DECISIONS.md`; `docs/product/docs/ARCHITECTURE.md` notification privacy and driver safety rules.

## Global Constraints

- Push is sent only to active, opted-in subscriptions through the existing outbox worker.
- For task completion, use only the actor's safe profile handle and fixed copy equivalent to “Alex completed a task.”
- Do not put task evidence, photos, XP, check-in answers, or sensitive payload fields in push.
- Never prompt a driver to open or use the app while driving.
- Keep the in-app Friends inbox authoritative and retain a neutral fallback for event types without task-completion copy.
- Do not change milestone check-in visibility: optional photos remain private to the author.

## Review Focus

- A stored handle cannot inject line breaks or unbounded text into a lock-screen notification; test safe truncation and control-character removal in the SQL result.
- Check-in events never expose answers or photo details; assert the returned push body is generic.
- The service worker never displays a CTA; assert both generated copy and fallback copy are informational only.
- Malformed/missing body fields remain safe; assert the worker mapper and service worker use the generic fallback.
- Delivery identity and retry behavior remain unchanged; retain the existing leased worker tests.

### Task 1: Carry safe task copy from the authorized event to the service worker

**Files:**
- Create: `supabase/migrations/20261220190000_t06_task_push_copy.sql` (replace the worker RPC forward-only)
- Modify: `supabase/functions/dispatch-push/worker-core.ts`
- Modify: `supabase/functions/dispatch-push/push-sender.ts`
- Modify: `public/sw.js`
- Test: `tests/unit/push-worker.test.ts`, `tests/unit/service-worker.test.ts`, `tests/integration/push.test.ts`

**Interfaces:**
- `prepare_push_delivery` returns `body` only for a `task_completed` event, derived from the event actor's profile handle, with a bounded control-character-free handle; all other events return fixed generic copy.
- `PushPreparation` and `PushMessage` carry `body: string`; the mapper validates a non-empty bounded body and uses a fixed generic fallback if absent.
- `buildPushPayload(notificationId, body)` emits the notification tag/id and safe text; the service worker displays that body and a fixed title, with no action prompt.

- [ ] Add a unit test that task copy names the actor while keeping tag and notification id unchanged; add a service-worker test that displays the supplied body and a no-CTA fallback.
- [ ] Add an integration test proving task-completion preparation returns the actor handle in fixed copy, and milestone preparation returns generic copy with no private data.
- [ ] Run focused unit and DB tests and confirm the new task-copy assertions fail against current behavior.
- [ ] Add a forward-only migration that replaces `prepare_push_delivery` with bounded, control-character-free actor-handle copy for task completions; thread the copy through the worker/sender and display it in `public/sw.js`.
- [ ] Run focused unit, integration, Edge, type, lint, build, and full E2E checks; record each result distinctly in the T-006 handoff.
- [ ] Complete independent review and update launch handoff. Real provider delivery, production config, and real iPhone push remain explicit gates until run.
