-- Remove table-owner capabilities accidentally granted to the authenticated
-- API role while preserving the row-level DML expected by the application.
--
-- TRUNCATE, REFERENCES, TRIGGER and MAINTAIN are not constrained by the
-- ownership policies and are never required by browser clients.

revoke all on public.profiles from authenticated;
grant select, delete on public.profiles to authenticated;
grant insert (
  user_id,
  email,
  display_name,
  target_roles,
  target_salary,
  location,
  remote_preference,
  contract_preference,
  skills,
  dealbreakers,
  career_goals,
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;
grant update (
  email,
  display_name,
  target_roles,
  target_salary,
  location,
  remote_preference,
  contract_preference,
  skills,
  dealbreakers,
  career_goals,
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;

revoke all on public.cvs from authenticated;
grant select, insert, update, delete on public.cvs to authenticated;

revoke all on public.job_scans from authenticated;
grant select, insert, update, delete on public.job_scans to authenticated;

revoke all on public.job_fit_profiles from authenticated;
grant select, insert, update, delete on public.job_fit_profiles to authenticated;

revoke all on public.usage_events from authenticated;
grant select, insert, delete on public.usage_events to authenticated;

revoke all on public.consent_records from authenticated;
grant select, insert, delete on public.consent_records to authenticated;

revoke all on public.scan_validation_events from authenticated;
grant select, insert, delete on public.scan_validation_events to authenticated;

revoke all on public.beta_feedback from authenticated;
grant select, insert, delete on public.beta_feedback to authenticated;

revoke all on public.scan_credit_events from authenticated;
grant select on public.scan_credit_events to authenticated;

revoke all on public.subscriptions from authenticated;
grant select on public.subscriptions to authenticated;

revoke all on public.beta_access from authenticated;
grant select on public.beta_access to authenticated;

revoke all on public.beta_trials from authenticated;
grant select on public.beta_trials to authenticated;

revoke all on public.invite_code_redemptions from authenticated;
grant select on public.invite_code_redemptions to authenticated;

revoke all on public.applications from authenticated;
grant select on public.applications to authenticated;

revoke all on public.application_playbook_steps from authenticated;
grant select on public.application_playbook_steps to authenticated;
