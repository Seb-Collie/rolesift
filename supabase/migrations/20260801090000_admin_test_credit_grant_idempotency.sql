-- Make the restricted one-time admin test-credit grant concurrency safe.
-- Historical rows used a null request_id, so this index does not rewrite or
-- reject immutable ledger history. All new endpoint/CLI grants use the fixed
-- non-user-controlled request identity below.

create unique index if not exists scan_credit_events_admin_test_grant_once_uidx
on public.scan_credit_events (user_id, request_id)
where event_type = 'admin_test_credit_grant'
  and source = 'admin_test'
  and request_id = 'admin_test_credit_grant_v1';

comment on index public.scan_credit_events_admin_test_grant_once_uidx is
  'Allows at most one v1 admin test-credit grant per user under concurrent service-role requests.';
