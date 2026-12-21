# T06 Push operations

## Configuration

Set these Edge Function secrets in the deployment environment: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `T06_WORKER_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`. Store `T06_DISPATCH_URL` and the same `T06_WORKER_SECRET` in Supabase Vault for the database Cron wrapper. The service role key and VAPID private key never belong in Vault-backed `pg_net` request headers.

The migration schedules `t06-push-dispatch` every minute. The wrapper returns without queuing a request until both Vault entries are nonempty. Local uses `http://kong:8000/functions/v1/dispatch-push`; production must set the deployed function URL in Vault. The function has gateway JWT verification disabled and validates the separate worker secret before using the service role.

## Local runtime smoke

Run verification E2E specs with `LOCKED75_SCREENSHOT_DIR=test-results/screenshots` so committed screenshot evidence under `docs/screenshots` is not overwritten.

Run `npm run test:edge`. It starts Supabase CLI's Edge Runtime with a temporary local-only secret, imports the pinned Web Push package, and generates synthetic VAPID keys. It does not call a push provider. Never copy values from that test into deployment configuration.

## Monitoring and recovery

The worker response and Edge Function logs contain aggregate counts only. Inspect the `t06-push-dispatch` Cron job history and Edge Function logs for failures. Database delivery rows retain only allowlisted stable error codes and state; endpoints, keys, provider bodies, and secret values are not logged.

Sign-out drops the browser subscription first and removes the server row on a best-effort basis; neither failure blocks sign-out. A row left behind is deactivated, and its queued deliveries cancelled, the first time the provider answers 404 or 410 (`fail_push_delivery` returns `endpoint_deactivated`).

`last_error_code` on a terminal row is the last provider error the worker reported, or `lease_expired` when the eighth attempt's lease ran out without the worker reporting back (a crash or timeout, not a provider answer).

For a terminal row, first verify the recipient is still an active group member, push is enabled and unpaused, the subscription is active, and the endpoint is still valid. Requeue one row only with a privileged database session after those checks:

```sql
update private.push_delivery_outbox
set state = 'pending', attempts = 0, next_attempt_at = now(),
    lease_token = null, lease_until = null, last_error_code = null
where id = '<delivery-uuid>' and state = 'terminal';
```

Rotate the worker secret by updating the Edge Function secret and Vault value in a coordinated maintenance window; Cron requests fail closed while values differ. Rotate VAPID keys only with a client subscription migration plan, since browser subscriptions are bound to the public key.

No production secrets, schedules, or deployed functions are provisioned by T06.
