alter table public.consent_records
  add column if not exists consent_version text;

alter table public.consent_records
  add column if not exists source text;

create index if not exists consent_records_user_type_created_at_idx
  on public.consent_records(user_id, consent_type, created_at desc);

comment on column public.consent_records.consent_version is 'Version label for the consent wording shown to the user.';
comment on column public.consent_records.source is 'UI or API context where consent was captured, for example profile_extraction or job_fit_profile_save.';
