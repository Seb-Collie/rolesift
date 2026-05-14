-- Add source-policy metadata for manual and approved-direct scan modes.
--
-- These fields support restricted-site manual scans without storing raw job
-- text or weakening the existing per-user scan_results privacy model.

alter table public.scan_results
  add column if not exists source_mode text not null default 'manual_paste';

alter table public.scan_results
  add column if not exists source_domain text;

alter table public.scan_results
  add column if not exists source_url text;

alter table public.scan_results
  add column if not exists restricted_source boolean not null default true;

alter table public.scan_results
  add column if not exists eligible_for_shared_job_inventory boolean not null default false;

alter table public.scan_results
  alter column restricted_source set default true;

alter table public.scan_results
  drop constraint if exists scan_results_source_mode_check;

alter table public.scan_results
  add constraint scan_results_source_mode_check
  check (source_mode in ('manual_paste', 'approved_direct'));

alter table public.scan_results
  drop constraint if exists scan_results_source_policy_text_length_check;

alter table public.scan_results
  add constraint scan_results_source_policy_text_length_check
  check (
    length(coalesce(source_domain, '')) <= 255 and
    length(coalesce(source_url, '')) <= 500 and
    (source_mode = 'approved_direct' or eligible_for_shared_job_inventory = false) and
    (restricted_source = false or eligible_for_shared_job_inventory = false)
  );

update public.scan_results
set
  restricted_source = true,
  eligible_for_shared_job_inventory = false
where source_mode <> 'approved_direct';

create index if not exists scan_results_source_policy_idx
  on public.scan_results(user_id, source_mode, restricted_source, created_at desc);

alter table public.scan_results enable row level security;

revoke all on public.scan_results from anon, public;
revoke insert, update, truncate on public.scan_results from authenticated;
grant select, delete on public.scan_results to authenticated;
grant all on public.scan_results to service_role;

comment on column public.scan_results.source_mode is
  'Server-normalized scan source mode: manual_paste or approved_direct.';
comment on column public.scan_results.source_domain is
  'Server-derived source domain used for source-policy checks. Does not prove job ownership or approval by itself.';
comment on column public.scan_results.source_url is
  'Optional source URL for the user-private scan result. Raw job text is not stored here.';
comment on column public.scan_results.restricted_source is
  'True for restricted-source or manual-paste scans. Approved direct scans may set this false after server validation.';
comment on column public.scan_results.eligible_for_shared_job_inventory is
  'False for manual and restricted scans. Only approved_direct scans may opt into future shared job inventory flows.';
