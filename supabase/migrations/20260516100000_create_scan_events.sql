-- Privacy-safe scan lifecycle events.
--
-- This table is for coarse operational analytics only. It must never contain
-- raw job descriptions, CV/resume text, profile JSON/text, prompts, model
-- responses, provider payloads, secrets, tokens, or authorization headers.

create or replace function public.rolesift_jsonb_has_forbidden_scan_event_key(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  payload_type text;
  item record;
  normalized_key text;
begin
  if payload is null then
    return false;
  end if;

  payload_type := jsonb_typeof(payload);

  if payload_type = 'object' then
    for item in select key, value from jsonb_each(payload)
    loop
      normalized_key := public.rolesift_normalized_json_key(item.key);

      if normalized_key in (
        'address',
        'application_url',
        'auth_header',
        'authorization',
        'cookie',
        'cv_text',
        'developer_prompt',
        'email',
        'full_name',
        'job_description',
        'job_text',
        'job_url',
        'model_prompt',
        'model_response',
        'name',
        'page_url',
        'password',
        'phone',
        'profile_json',
        'profile_text',
        'prompt',
        'provider_payload',
        'provider_response',
        'raw_payload',
        'raw_request',
        'raw_response',
        'request_body',
        'request_payload',
        'response',
        'response_body',
        'resume_text',
        'secret',
        'source_url',
        'system_prompt',
        'token',
        'url',
        'user_prompt'
      ) then
        return true;
      end if;

      if public.rolesift_jsonb_has_forbidden_scan_event_key(item.value) then
        return true;
      end if;
    end loop;

    return false;
  end if;

  if payload_type = 'array' then
    for item in select value from jsonb_array_elements(payload)
    loop
      if public.rolesift_jsonb_has_forbidden_scan_event_key(item.value) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

comment on function public.rolesift_jsonb_has_forbidden_scan_event_key(jsonb) is
  'Recursively detects JSON keys that must never be stored in privacy-safe scan lifecycle metadata.';

create table if not exists public.scan_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_id uuid references public.scan_results(id) on delete set null,
  request_id text,
  event_type text not null
    check (event_type in (
      'scan_started',
      'payload_validated',
      'credits_reserved',
      'ai_request_started',
      'ai_request_completed',
      'scan_saved',
      'credits_committed',
      'scan_failed',
      'credits_refunded'
    )),
  provider text,
  source_domain text,
  scan_level text
    check (scan_level is null or scan_level in ('quick', 'full', 'deep')),
  status text not null
    check (status in (
      'started',
      'validated',
      'reserved',
      'completed',
      'saved',
      'committed',
      'failed',
      'refunded'
    )),
  error_code text,
  metadata jsonb not null default '{}'::jsonb,
  event_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint scan_events_text_length_check check (
    length(coalesce(request_id, '')) <= 120 and
    length(coalesce(provider, '')) <= 120 and
    length(coalesce(source_domain, '')) <= 255 and
    length(coalesce(error_code, '')) <= 120
  ),
  constraint scan_events_metadata_safe_shape_check check (
    jsonb_typeof(metadata) = 'object' and
    not public.rolesift_jsonb_has_forbidden_raw_payload_key(metadata) and
    not public.rolesift_jsonb_has_forbidden_scan_event_key(metadata) and
    not public.rolesift_jsonb_has_oversized_string_value(metadata, 120) and
    public.rolesift_jsonb_total_string_length(metadata) <= 2000
  )
);

create index if not exists scan_events_user_created_at_idx
  on public.scan_events(user_id, created_at desc);

create index if not exists scan_events_request_idx
  on public.scan_events(user_id, request_id, created_at desc)
  where request_id is not null and request_id <> '';

create index if not exists scan_events_scan_idx
  on public.scan_events(scan_id, created_at desc)
  where scan_id is not null;

create index if not exists scan_events_event_type_created_at_idx
  on public.scan_events(event_type, created_at desc);

create index if not exists scan_events_source_scan_level_created_at_idx
  on public.scan_events(source_domain, scan_level, created_at desc)
  where source_domain is not null;

alter table public.scan_events enable row level security;

revoke all on public.scan_events from anon, authenticated;
grant all on public.scan_events to service_role;

comment on table public.scan_events is
  'Service-role-only privacy-safe scan lifecycle events. Stores coarse operational metadata only.';
comment on column public.scan_events.user_id is
  'Authenticated user who initiated the scan. No email or profile text is stored.';
comment on column public.scan_events.scan_id is
  'Optional link to the private scan_results row when one exists.';
comment on column public.scan_events.request_id is
  'Client/server scan request id for idempotency and trace correlation. Sanitized and capped.';
comment on column public.scan_events.event_type is
  'Privacy-safe scan lifecycle event name.';
comment on column public.scan_events.provider is
  'AI/provider family only, for example openai. No provider payload, request body, or response text is stored.';
comment on column public.scan_events.source_domain is
  'Server-normalized source domain only. No full source URL or job text is stored.';
comment on column public.scan_events.scan_level is
  'Normalized scan level: quick, full, or deep.';
comment on column public.scan_events.status is
  'Coarse lifecycle status for the event.';
comment on column public.scan_events.error_code is
  'Safe application/provider error code only. No raw error text is stored.';
comment on column public.scan_events.metadata is
  'Allowlisted sanitized metadata only. Do not store raw job/CV/profile text, prompts, model responses, secrets, tokens, authorization headers, full URLs, names, or emails.';
