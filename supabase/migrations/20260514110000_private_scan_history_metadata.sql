-- Add private scan-history metadata for safe current-job scans.
--
-- This extends the existing per-user scan_results cache/history table. It keeps
-- raw third-party job text out of long-term storage while recording enough
-- normalized metadata to support future user-visible scan history.

alter table public.scan_results
  add column if not exists source_mode text not null default 'manual_paste',
  add column if not exists source_domain text,
  add column if not exists source_url text,
  add column if not exists restricted_source boolean not null default true,
  add column if not exists eligible_for_shared_job_inventory boolean not null default false,
  add column if not exists description_state text not null default 'unknown',
  add column if not exists scan_quality text not null default 'partial_or_uncertain',
  add column if not exists extraction_method text not null default 'manual_paste',
  add column if not exists recommendation text,
  add column if not exists red_flags jsonb not null default '[]'::jsonb,
  add column if not exists tailoring_suggestions jsonb not null default '[]'::jsonb,
  add column if not exists result_summary text,
  add column if not exists private_to_user boolean not null default true,
  add column if not exists deleted_at timestamptz;

-- Defensive repair for environments where a later local migration was not
-- recorded/applied in order.
alter table public.scan_results
  add column if not exists risk_score integer,
  add column if not exists application_roi_score integer,
  add column if not exists score_explanation_inputs jsonb not null default '{}'::jsonb;

alter table public.scan_results
  drop constraint if exists scan_results_source_mode_check,
  drop constraint if exists scan_results_source_policy_text_length_check,
  drop constraint if exists scan_results_private_history_state_check,
  drop constraint if exists scan_results_private_history_json_check,
  drop constraint if exists scan_results_private_history_text_check,
  drop constraint if exists scan_results_scoring_outputs_check;

update public.scan_results
set source_mode = 'approved_direct_scan'
where source_mode = 'approved_direct';

update public.scan_results
set
  restricted_source = true,
  eligible_for_shared_job_inventory = false
where source_mode <> 'approved_direct_scan';

update public.scan_results
set
  description_state = 'manual_paste',
  scan_quality = 'manual_paste',
  extraction_method = 'manual_paste'
where source_mode = 'manual_paste';

update public.scan_results
set private_to_user = true
where private_to_user is distinct from true;

alter table public.scan_results
  alter column source_mode set default 'manual_paste',
  alter column restricted_source set default true,
  alter column eligible_for_shared_job_inventory set default false,
  alter column description_state set default 'unknown',
  alter column scan_quality set default 'partial_or_uncertain',
  alter column extraction_method set default 'manual_paste',
  alter column private_to_user set default true;

alter table public.scan_results
  add constraint scan_results_source_mode_check
  check (source_mode in ('manual_paste', 'approved_direct_scan', 'user_initiated_expanded_current_job_scan'));

alter table public.scan_results
  add constraint scan_results_source_policy_text_length_check
  check (
    length(coalesce(source_domain, '')) <= 255 and
    length(coalesce(source_url, '')) <= 500 and
    (source_mode = 'approved_direct_scan' or eligible_for_shared_job_inventory = false) and
    (restricted_source = false or eligible_for_shared_job_inventory = false)
  );

alter table public.scan_results
  add constraint scan_results_private_history_state_check
  check (
    description_state in ('collapsed_detected', 'expanded_likely', 'unknown', 'manual_paste') and
    scan_quality in ('expanded_current_job', 'partial_or_uncertain', 'manual_paste') and
    extraction_method in ('user_initiated_expanded_dom', 'manual_paste', 'approved_direct_source') and
    (
      source_mode <> 'user_initiated_expanded_current_job_scan'
      or (
        restricted_source = true and
        eligible_for_shared_job_inventory = false and
        description_state = 'expanded_likely' and
        scan_quality = 'expanded_current_job' and
        extraction_method = 'user_initiated_expanded_dom'
      )
    ) and
    (
      source_mode <> 'manual_paste'
      or (
        restricted_source = true and
        eligible_for_shared_job_inventory = false and
        description_state = 'manual_paste' and
        scan_quality = 'manual_paste' and
        extraction_method = 'manual_paste'
      )
    )
  );

alter table public.scan_results
  add constraint scan_results_private_history_json_check
  check (
    jsonb_typeof(red_flags) = 'array' and
    jsonb_typeof(tailoring_suggestions) = 'array' and
    jsonb_typeof(score_explanation_inputs) = 'object'
  );

alter table public.scan_results
  add constraint scan_results_private_history_text_check
  check (
    length(coalesce(recommendation, '')) <= 500 and
    length(coalesce(result_summary, '')) <= 1200
  );

alter table public.scan_results
  add constraint scan_results_scoring_outputs_check
  check (
    (risk_score is null or risk_score between 0 and 100)
    and (application_roi_score is null or application_roi_score between 0 and 100)
    and jsonb_typeof(score_explanation_inputs) = 'object'
  );

create index if not exists scan_results_private_history_idx
  on public.scan_results(user_id, private_to_user, created_at desc)
  where deleted_at is null;

create index if not exists scan_results_source_policy_idx
  on public.scan_results(user_id, source_mode, restricted_source, created_at desc);

alter table public.scan_results enable row level security;

revoke all on public.scan_results from anon, authenticated, public;
grant select, delete on public.scan_results to authenticated;
grant all on public.scan_results to service_role;

drop policy if exists "scan_results_select_own" on public.scan_results;
create policy "scan_results_select_own"
on public.scan_results
for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "scan_results_delete_own" on public.scan_results;
create policy "scan_results_delete_own"
on public.scan_results
for delete
to authenticated
using (auth.uid() = user_id);

comment on column public.scan_results.source_mode is
  'Server-normalized source mode: manual_paste, approved_direct_scan, or user_initiated_expanded_current_job_scan.';
comment on column public.scan_results.description_state is
  'Extension/backend source state: collapsed_detected, expanded_likely, unknown, or manual_paste.';
comment on column public.scan_results.scan_quality is
  'Quality of source text used for analysis: expanded_current_job, partial_or_uncertain, or manual_paste.';
comment on column public.scan_results.extraction_method is
  'How text entered the scan: user_initiated_expanded_dom, manual_paste, or approved_direct_source.';
comment on column public.scan_results.private_to_user is
  'Private user scan history flag. Restricted and unknown third-party scans must stay private.';
comment on column public.scan_results.deleted_at is
  'Future soft-delete marker for scan history. Existing privacy controls may still hard-delete rows.';
comment on column public.scan_results.red_flags is
  'Structured derived risk outputs for future scan history; never raw job text or raw CV text.';
comment on column public.scan_results.tailoring_suggestions is
  'Structured derived tailoring outputs for future scan history; never raw job text or raw CV text.';
