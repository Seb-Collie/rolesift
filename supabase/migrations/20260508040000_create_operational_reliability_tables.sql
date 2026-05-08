-- Production reliability storage for Stripe webhook idempotency and
-- privacy-safe operational error monitoring.
--
-- These tables intentionally store operational metadata only. They must not
-- contain raw job text, CV/profile text, prompts, model responses, tokens,
-- Stripe signatures, or other secrets.

create table if not exists public.stripe_webhook_events (
  id uuid primary key default gen_random_uuid(),
  stripe_event_id text not null unique,
  event_type text not null,
  api_version text,
  livemode boolean,
  status text not null default 'processing'
    check (status in ('processing', 'succeeded', 'failed', 'skipped')),
  attempts integer not null default 1 check (attempts >= 1),
  received_at timestamptz not null default now(),
  processing_started_at timestamptz,
  processed_at timestamptz,
  last_error_at timestamptz,
  last_error_code text,
  last_error_message text,
  last_error_status_code integer,
  user_id uuid,
  stripe_object_id text,
  stripe_subscription_id text,
  stripe_customer_id text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists stripe_webhook_events_status_idx
  on public.stripe_webhook_events (status, received_at desc);

create index if not exists stripe_webhook_events_user_idx
  on public.stripe_webhook_events (user_id, received_at desc)
  where user_id is not null;

create table if not exists public.operational_error_events (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  source text not null,
  event_type text not null,
  severity text not null default 'error'
    check (severity in ('info', 'warning', 'error', 'critical')),
  request_id text,
  user_id uuid,
  status_code integer,
  error_code text,
  error_category text,
  message text,
  path text,
  method text,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists operational_error_events_created_idx
  on public.operational_error_events (created_at desc);

create index if not exists operational_error_events_source_idx
  on public.operational_error_events (source, event_type, created_at desc);

create index if not exists operational_error_events_user_idx
  on public.operational_error_events (user_id, created_at desc)
  where user_id is not null;

alter table public.stripe_webhook_events enable row level security;
alter table public.operational_error_events enable row level security;

revoke all on public.stripe_webhook_events from anon, authenticated;
revoke all on public.operational_error_events from anon, authenticated;

grant all on public.stripe_webhook_events to service_role;
grant all on public.operational_error_events to service_role;

comment on table public.stripe_webhook_events is
  'Service-role-only Stripe webhook idempotency records. Stores operational metadata only.';

comment on table public.operational_error_events is
  'Service-role-only privacy-safe operational error monitoring records. Stores coarse error metadata only.';

comment on column public.operational_error_events.metadata is
  'Sanitized operational metadata only. Do not store raw job/CV/profile text, prompts, model responses, secrets, tokens, authorization headers, or Stripe signatures.';
