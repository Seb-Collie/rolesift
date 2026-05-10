-- Shared API rate limiting for Vercel/serverless deployments.
--
-- Stores hashed limiter keys only. Do not store raw IP addresses, auth tokens,
-- job text, CV/profile text, URLs containing credentials, or user-entered data.

create table if not exists public.api_rate_limits (
  namespace text not null,
  key_hash text not null,
  window_start timestamptz not null,
  window_seconds integer not null,
  request_count integer not null default 0,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now(),
  primary key (namespace, key_hash, window_start, window_seconds),
  constraint api_rate_limits_namespace_length
    check (char_length(namespace) between 1 and 120),
  constraint api_rate_limits_key_hash_length
    check (char_length(key_hash) between 24 and 128),
  constraint api_rate_limits_window_seconds_range
    check (window_seconds between 1 and 86400),
  constraint api_rate_limits_request_count_nonnegative
    check (request_count >= 0)
);

create index if not exists api_rate_limits_expires_idx
  on public.api_rate_limits (expires_at);

alter table public.api_rate_limits enable row level security;

revoke all on public.api_rate_limits from anon, authenticated, public;
grant all on public.api_rate_limits to service_role;

create or replace function public.consume_api_rate_limit(
  target_namespace text,
  target_key_hash text,
  target_window_seconds integer,
  target_max_attempts integer,
  target_now timestamptz default now()
)
returns table (
  allowed boolean,
  limit_count integer,
  remaining_count integer,
  retry_after_seconds integer,
  window_start timestamptz,
  reset_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_namespace text;
  normalized_key_hash text;
  normalized_window_seconds integer;
  normalized_max_attempts integer;
  bucket_start timestamptz;
  bucket_end timestamptz;
  current_count integer;
begin
  normalized_namespace := left(regexp_replace(coalesce(target_namespace, ''), '[^a-zA-Z0-9_.:-]', '_', 'g'), 120);
  normalized_key_hash := lower(coalesce(target_key_hash, ''));
  normalized_window_seconds := greatest(1, least(86400, coalesce(target_window_seconds, 60)));
  normalized_max_attempts := greatest(1, least(100000, coalesce(target_max_attempts, 60)));

  if normalized_namespace = '' then
    raise exception 'RATE_LIMIT_NAMESPACE_REQUIRED';
  end if;

  if normalized_key_hash !~ '^[a-f0-9]{24,128}$' then
    raise exception 'RATE_LIMIT_KEY_HASH_INVALID';
  end if;

  bucket_start := to_timestamp(
    floor(extract(epoch from target_now) / normalized_window_seconds) * normalized_window_seconds
  );
  bucket_end := bucket_start + make_interval(secs => normalized_window_seconds);

  perform pg_advisory_xact_lock(hashtextextended(
    normalized_namespace || ':' || normalized_key_hash || ':' ||
    normalized_window_seconds::text || ':' || extract(epoch from bucket_start)::bigint::text,
    0
  ));

  delete from public.api_rate_limits limits
  where limits.namespace = normalized_namespace
    and limits.key_hash = normalized_key_hash
    and limits.expires_at < target_now;

  select limits.request_count
  into current_count
  from public.api_rate_limits limits
  where limits.namespace = normalized_namespace
    and limits.key_hash = normalized_key_hash
    and limits.window_start = bucket_start
    and limits.window_seconds = normalized_window_seconds
  for update;

  if current_count is null then
    insert into public.api_rate_limits (
      namespace,
      key_hash,
      window_start,
      window_seconds,
      request_count,
      expires_at,
      updated_at
    )
    values (
      normalized_namespace,
      normalized_key_hash,
      bucket_start,
      normalized_window_seconds,
      1,
      bucket_end,
      now()
    );

    allowed := true;
    limit_count := normalized_max_attempts;
    remaining_count := greatest(0, normalized_max_attempts - 1);
    retry_after_seconds := 0;
    window_start := bucket_start;
    reset_at := bucket_end;
    return next;
    return;
  end if;

  if current_count >= normalized_max_attempts then
    allowed := false;
    limit_count := normalized_max_attempts;
    remaining_count := 0;
    retry_after_seconds := greatest(1, ceil(extract(epoch from (bucket_end - target_now)))::integer);
    window_start := bucket_start;
    reset_at := bucket_end;
    return next;
    return;
  end if;

  update public.api_rate_limits limits
  set request_count = limits.request_count + 1,
      updated_at = now(),
      expires_at = bucket_end
  where limits.namespace = normalized_namespace
    and limits.key_hash = normalized_key_hash
    and limits.window_start = bucket_start
    and limits.window_seconds = normalized_window_seconds
  returning limits.request_count into current_count;

  allowed := true;
  limit_count := normalized_max_attempts;
  remaining_count := greatest(0, normalized_max_attempts - current_count);
  retry_after_seconds := 0;
  window_start := bucket_start;
  reset_at := bucket_end;
  return next;
end;
$$;

revoke all on function public.consume_api_rate_limit(text, text, integer, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.consume_api_rate_limit(text, text, integer, integer, timestamptz) to service_role;

comment on table public.api_rate_limits is
  'Shared hashed API rate-limit buckets for serverless-safe abuse controls.';

comment on function public.consume_api_rate_limit(text, text, integer, integer, timestamptz) is
  'Atomically consumes one request from a fixed-window rate-limit bucket and returns allowed/retry metadata.';
