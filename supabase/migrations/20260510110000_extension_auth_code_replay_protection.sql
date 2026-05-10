-- Serverless-safe replay protection for Chrome extension auth exchange codes.
--
-- This table stores only hashed one-time code identifiers and hashed state
-- values. It must never contain access tokens, refresh tokens, raw auth codes,
-- raw state values, CV/profile text, or job text.

create table if not exists public.extension_auth_code_exchanges (
  jti_hash text primary key,
  state_hash text not null,
  user_id uuid references auth.users(id) on delete cascade,
  issued_at timestamptz,
  expires_at timestamptz not null,
  exchanged_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb,
  constraint extension_auth_code_exchanges_jti_hash_length
    check (char_length(jti_hash) = 64),
  constraint extension_auth_code_exchanges_state_hash_length
    check (char_length(state_hash) = 64)
);

create index if not exists extension_auth_code_exchanges_expires_idx
  on public.extension_auth_code_exchanges (expires_at);

create index if not exists extension_auth_code_exchanges_user_idx
  on public.extension_auth_code_exchanges (user_id, exchanged_at desc)
  where user_id is not null;

alter table public.extension_auth_code_exchanges enable row level security;

revoke all on public.extension_auth_code_exchanges from anon, authenticated;
grant all on public.extension_auth_code_exchanges to service_role;

comment on table public.extension_auth_code_exchanges is
  'Service-role-only one-time Chrome extension auth code replay records. Stores hashed identifiers only.';

comment on column public.extension_auth_code_exchanges.jti_hash is
  'SHA-256 hash of the encrypted extension auth code jti with a server-side context prefix; raw jti/code is never stored.';

comment on column public.extension_auth_code_exchanges.state_hash is
  'SHA-256 hash of the extension auth state with a server-side context prefix; raw state is never stored.';

comment on column public.extension_auth_code_exchanges.metadata is
  'Operational metadata only. Do not store tokens, raw auth codes, raw state, URLs containing credentials, or personal profile/job data.';
