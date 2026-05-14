-- Store deterministic RoleSift scoring outputs alongside structured scan evidence.

alter table public.scan_results
  add column if not exists risk_score integer,
  add column if not exists application_roi_score integer,
  add column if not exists score_explanation_inputs jsonb not null default '{}'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'scan_results_scoring_outputs_check'
      and conrelid = 'public.scan_results'::regclass
  ) then
    alter table public.scan_results
      add constraint scan_results_scoring_outputs_check
      check (
        (risk_score is null or risk_score between 0 and 100)
        and (application_roi_score is null or application_roi_score between 0 and 100)
        and jsonb_typeof(score_explanation_inputs) = 'object'
      );
  end if;
end $$;

comment on column public.scan_results.risk_score is
  'Deterministic RoleSift risk component score from structured evidence; higher means lower application risk.';
comment on column public.scan_results.application_roi_score is
  'Deterministic RoleSift application ROI component score from structured evidence.';
comment on column public.scan_results.score_explanation_inputs is
  'Transparent scoring inputs and weights used by the backend scoring rules. Must not contain raw CV text, raw job descriptions, prompts, or secrets.';

alter table public.scan_results enable row level security;

revoke all on public.scan_results from anon, public;
revoke insert, update, truncate on public.scan_results from authenticated;
grant select, delete on public.scan_results to authenticated;
grant all on public.scan_results to service_role;
