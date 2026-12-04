-- Pin name resolution without changing validator or trigger behavior.
-- Keep pg_catalog first and the temporary schema last.
alter function public.is_rolesift_encrypted_payload_envelope(text) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_normalized_json_key(text) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_has_forbidden_raw_payload_key(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_has_forbidden_scan_event_key(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_has_oversized_string_value(jsonb, integer) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_total_string_length(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_object_keys_are_subset(jsonb, text[]) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_field_confidence_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_role_preferences_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_work_style_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_job_preferences_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_compact_profile_summary_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_job_fit_profile_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_scan_analysis_json_has_safe_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.rolesift_jsonb_has_invalid_known_value_shape(jsonb) set search_path = pg_catalog, public, pg_temp;
alter function public.set_rolecheck_updated_at() set search_path = pg_catalog, public, pg_temp;
alter function public.set_rolesift_updated_at() set search_path = pg_catalog, public, pg_temp;
alter function public.set_updated_at() set search_path = pg_catalog, public, pg_temp;

-- Supabase may install this event trigger outside application migrations.
-- It runs on DDL, not as an application RPC. Preserve its owner/body/trigger.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end;
$$;
