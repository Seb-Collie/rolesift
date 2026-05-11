-- Enforce that future CV rows use a RoleSift encrypted payload envelope.
-- The constraint is added NOT VALID so existing legacy rows are preserved;
-- new inserts and updates must pass the envelope-format check.

create or replace function public.is_rolesift_encrypted_payload_envelope(payload text)
returns boolean
language plpgsql
immutable
as $$
declare
  trimmed text := btrim(coalesce(payload, ''));
  envelope jsonb;
  version text;
  algorithm text;
  iv text;
  ciphertext text;
  tag text;
  dot_parts text[];
  colon_parts text[];
begin
  if trimmed = '' or length(trimmed) > 120000 then
    return false;
  end if;

  if left(trimmed, 1) = '{' then
    begin
      envelope := trimmed::jsonb;
    exception when others then
      return false;
    end;

    if jsonb_typeof(envelope) <> 'object' then
      return false;
    end if;

    if exists (
      select 1
      from jsonb_object_keys(envelope) as keys(key)
      where key not in (
        'version',
        'v',
        'algorithm',
        'alg',
        'iv',
        'nonce',
        'ciphertext',
        'ct',
        'tag',
        'authTag',
        'keyId',
        'kid',
        'createdAt'
      )
    ) then
      return false;
    end if;

    version := lower(btrim(coalesce(envelope->>'version', envelope->>'v', '')));
    algorithm := lower(btrim(coalesce(envelope->>'algorithm', envelope->>'alg', '')));
    iv := btrim(coalesce(envelope->>'iv', envelope->>'nonce', ''));
    ciphertext := btrim(coalesce(envelope->>'ciphertext', envelope->>'ct', ''));
    tag := btrim(coalesce(envelope->>'tag', envelope->>'authTag', ''));

    return version in ('rolesift:v1', 'rolesift-encrypted-payload-v1', 'v1')
      and algorithm = 'aes-256-gcm'
      and iv ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and ciphertext ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and tag ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and length(iv) >= 16
      and length(ciphertext) >= 22
      and length(tag) >= 22;
  end if;

  dot_parts := string_to_array(trimmed, '.');
  if array_length(dot_parts, 1) = 5 and dot_parts[1] = 'rsenc' and dot_parts[2] = 'v1' then
    return dot_parts[3] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and dot_parts[4] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and dot_parts[5] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and length(dot_parts[3]) >= 16
      and length(dot_parts[4]) >= 22
      and length(dot_parts[5]) >= 22;
  end if;

  colon_parts := string_to_array(trimmed, ':');
  if array_length(colon_parts, 1) = 6
    and colon_parts[1] = 'rolesift'
    and colon_parts[2] = 'v1'
    and lower(colon_parts[3]) = 'aes-256-gcm'
  then
    return colon_parts[4] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and colon_parts[5] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and colon_parts[6] ~ '^[A-Za-z0-9+/_-]+={0,2}$'
      and length(colon_parts[4]) >= 16
      and length(colon_parts[5]) >= 22
      and length(colon_parts[6]) >= 22;
  end if;

  return false;
end;
$$;

comment on function public.is_rolesift_encrypted_payload_envelope(text) is
  'Validates the non-secret RoleSift encrypted payload envelope shape for CV/job document storage. It does not decrypt payloads.';

alter table public.cvs
  drop constraint if exists cvs_encrypted_cv_text_envelope;

alter table public.cvs
  add constraint cvs_encrypted_cv_text_envelope
  check (
    encrypted_cv_text is null
    or public.is_rolesift_encrypted_payload_envelope(encrypted_cv_text)
  ) not valid;

comment on constraint cvs_encrypted_cv_text_envelope on public.cvs is
  'Blocks new plaintext or malformed encrypted_cv_text payloads while preserving existing legacy rows until separately reviewed.';
