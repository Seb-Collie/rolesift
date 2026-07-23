#!/usr/bin/env node

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

try {
  require("dotenv").config({ path: ".env.local", override: false });
} catch {
  loadEnvFileFallback(".env.local");
}

const REQUIRED_TABLES = [
  {
    name: "profiles",
    migration: "20260501000000_create_rolesift_user_data.sql, 20260508030000_lock_profile_plan_client_writes.sql, 20260509010000_add_start_date_preferences_to_profiles.sql, 20260510090000_production_schema_rls_readiness_fixups.sql",
    columns: [
      "id", "user_id", "email", "plan", "display_name", "target_roles",
      "target_salary", "location", "remote_preference", "contract_preference",
      "skills", "dealbreakers", "career_goals", "start_availability_type",
      "earliest_start_date", "preferred_start_window",
      "graduation_or_course_end_date", "start_date_notes"
    ]
  },
  {
    name: "job_fit_profiles",
    migration: "20260505000000_create_job_fit_profiles.sql, 20260510090000_production_schema_rls_readiness_fixups.sql, 20260510180000_add_compact_profile_summaries.sql",
    columns: [
      "id", "user_id", "profile_json", "profile_summary",
      "profile_summary_version", "profile_summary_source_hash",
      "profile_summary_updated_at", "profile_summary_source_updated_at",
      "source", "raw_cv_stored", "consent_given_at"
    ]
  },
  {
    name: "scan_credit_events",
    migration: "20260503020000_create_scan_credit_events.sql, 20260509160000_bind_scan_credit_idempotency_fingerprint.sql, 20260714120000_separate_plan_and_grant_credit_buckets.sql",
    columns: [
      "id", "user_id", "event_type", "scan_type", "credits_delta",
      "plan_credits_delta", "grant_credits_delta", "credit_window",
      "scan_result_id", "source", "related_event_id", "request_id",
      "billing_fingerprint", "created_at"
    ]
  },
  {
    name: "billing_credit_ledger",
    migration: "20260722210000_complete_billing_lifecycle.sql",
    columns: [
      "id", "user_id", "event_type", "stripe_event_id", "stripe_invoice_id",
      "stripe_customer_id", "stripe_subscription_id", "stripe_price_id",
      "plan", "credits_granted", "credit_window", "period_start",
      "period_end", "beta_migration_policy", "metadata", "created_at"
    ]
  },
  {
    name: "scan_events",
    migration: "20260516100000_create_scan_events.sql",
    columns: [
      "id", "user_id", "scan_id", "request_id", "event_type",
      "provider", "source_domain", "scan_level", "status",
      "error_code", "metadata", "event_at", "created_at"
    ]
  },
  {
    name: "scan_results",
    migration: "20260503000000_create_scan_results_cache.sql, 20260513120000_extend_scan_results_structured_fields.sql, 20260513130000_add_scan_result_score_outputs.sql, 20260514110000_private_scan_history_metadata.sql, 20260615180000_atomic_scan_result_settlement.sql",
    columns: [
      "id", "user_id", "scan_type", "job_fingerprint", "cv_fingerprint",
      "job_description_hash", "role_category", "sector", "seniority_level",
      "scan_level", "overall_score", "education_score", "skills_score",
      "experience_score", "seniority_score", "risk_score",
      "application_roi_score", "score_explanation_inputs", "competition_risk",
      "application_roi", "recommended_action", "matched_skills",
      "missing_skills", "transferable_skills", "hard_blockers", "soft_risks",
      "cv_improvement_suggestions", "uncertainty_flags", "result_json",
      "source_mode", "source_domain", "source_url", "restricted_source",
      "eligible_for_shared_job_inventory", "description_state", "scan_quality",
      "extraction_method", "recommendation", "red_flags",
      "tailoring_suggestions", "result_summary", "private_to_user",
      "deleted_at", "reservation_event_id", "credits_charged", "created_at", "updated_at", "expires_at"
    ]
  },
  {
    name: "applications",
    migration: "20260514120000_create_applications_tracker.sql",
    columns: [
      "id", "user_id", "scan_result_id", "job_title", "company",
      "source_url", "source_domain", "score", "recommendation",
      "current_stage", "status", "application_date", "deadline",
      "notes", "next_step", "next_step_date", "created_at",
      "updated_at", "deleted_at"
    ]
  },
  {
    name: "priority_plan_settings",
    migration: "20260721100000_create_priority_plan.sql",
    columns: ["user_id", "weekly_capacity_minutes", "created_at", "updated_at"]
  },
  {
    name: "priority_plan_roles",
    migration: "20260721100000_create_priority_plan.sql",
    columns: [
      "id", "user_id", "source_scan_result_id", "application_id", "stable_job_key",
      "job_title", "employer", "location", "source_url", "source_domain", "source_mode",
      "deadline", "estimated_effort_minutes", "verification_effort_minutes", "effort_source",
      "eligibility_override", "eligibility_note", "application_status", "status_updated_at",
      "priority_category", "strongest_fit_evidence", "most_important_blocker",
      "ranking_reason_codes", "ranking_version", "ranking_updated_at",
      "created_at", "updated_at", "deleted_at"
    ]
  },
  {
    name: "priority_plan_events",
    migration: "20260721100000_create_priority_plan.sql",
    columns: [
      "id", "user_id", "priority_plan_role_id", "event_type", "from_status",
      "to_status", "changes", "created_at"
    ]
  },
  {
    name: "application_playbook_steps",
    migration: "20260601090000_create_application_playbook_steps.sql, 20260615170000_restrict_application_playbook_authenticated_writes.sql, 20260615171000_restrict_authenticated_table_privileges.sql",
    columns: [
      "id", "user_id", "context_type", "context_id", "step_key",
      "status", "created_at", "updated_at"
    ]
  },
  {
    name: "stripe_webhook_events",
    migration: "20260508040000_create_operational_reliability_tables.sql",
    columns: ["stripe_event_id", "status", "attempts", "processing_started_at", "received_at"]
  },
  {
    name: "operational_error_events",
    migration: "20260508040000_create_operational_reliability_tables.sql",
    columns: ["id", "source", "event_type", "severity", "created_at"]
  },
  {
    name: "account_deletion_requests",
    migration: "20260720200000_broker_user_writes_and_delete_account.sql",
    columns: [
      "id", "subject_id", "stripe_customer_id", "state", "resume_state",
      "attempt_count", "accepted_at", "last_attempt_at", "next_retry_at",
      "completed_at", "locked_by", "locked_until", "last_error_code",
      "last_error_message", "created_at", "updated_at"
    ]
  },
  {
    name: "stripe_reconciliation_leases",
    migration: "20260720213000_stripe_reconciliation_controls.sql",
    columns: ["lock_key", "owner_token", "acquired_at", "expires_at"]
  },
  {
    name: "stripe_reconciliation_audit",
    migration: "20260720213000_stripe_reconciliation_controls.sql",
    columns: [
      "id", "run_id", "mode", "scope", "operator_id", "user_id",
      "stripe_customer_id", "stripe_subscription_id", "discrepancy_type",
      "current_status", "proposed_action", "applied_action", "result",
      "error_code", "metadata", "created_at", "completed_at"
    ]
  },
  {
    name: "extension_auth_code_exchanges",
    migration: "20260510110000_extension_auth_code_replay_protection.sql",
    columns: [
      "jti_hash", "state_hash", "user_id", "issued_at", "expires_at",
      "exchanged_at", "metadata"
    ]
  },
  {
    name: "api_rate_limits",
    migration: "20260510130000_shared_api_rate_limits.sql",
    columns: [
      "namespace", "key_hash", "window_start", "window_seconds",
      "request_count", "expires_at", "updated_at"
    ]
  },
  {
    name: "beta_access",
    migration: "20260508000000_create_beta_access.sql, 20260508010000_add_beta_profile_match_allowance.sql, 20260510090000_production_schema_rls_readiness_fixups.sql",
    columns: [
      "id", "email", "approved", "max_level", "profile_match_scans_remaining",
      "deep_scan_credits", "expires_at"
    ]
  },
  {
    name: "beta_trials",
    migration: "20260507000000_create_beta_trials.sql",
    columns: ["id", "user_id", "email", "status", "started_at", "expires_at"]
  },
  {
    name: "invite_codes",
    migration: "20260510190000_create_invite_code_credit_grants.sql, 20260511110000_invite_code_grants_private_beta_allowance.sql, 20260512100000_invite_code_limited_access.sql",
    columns: [
      "id", "code", "credits_granted", "max_redemptions",
      "current_redemptions", "expires_at", "is_active",
      "granted_plan", "reason", "campaign", "created_at", "updated_at"
    ]
  },
  {
    name: "invite_code_redemptions",
    migration: "20260510190000_create_invite_code_credit_grants.sql, 20260511110000_invite_code_grants_private_beta_allowance.sql",
    columns: [
      "id", "code_id", "user_id", "credits_granted",
      "redeemed_at", "reason", "campaign", "credit_event_id"
    ]
  },
  {
    name: "subscriptions",
    migration: "20260501000000_create_rolesift_user_data.sql, 20260508020000_rename_paid_plans_starter_plus_pro.sql, 20260722210000_complete_billing_lifecycle.sql",
    columns: [
      "id", "user_id", "stripe_customer_id", "stripe_subscription_id",
      "stripe_price_id", "status", "plan", "current_period_start",
      "current_period_end", "cancel_at_period_end", "last_paid_invoice_id",
      "last_payment_failed_at", "beta_migration_policy", "beta_migration_status"
    ]
  },
  {
    name: "cvs",
    migration: "20260501000000_create_rolesift_user_data.sql",
    columns: ["id", "user_id", "cv_name", "encrypted_cv_text", "consent_given_at"]
  },
  {
    name: "job_scans",
    migration: "20260501000000_create_rolesift_user_data.sql",
    columns: ["id", "user_id", "job_title", "company_name", "job_url", "encrypted_job_description", "analysis_json"]
  },
  {
    name: "usage_events",
    migration: "20260501000000_create_rolesift_user_data.sql",
    columns: ["id", "user_id", "event_type", "scan_id", "created_at"]
  },
  {
    name: "consent_records",
    migration: "20260501000000_create_rolesift_user_data.sql, 20260505010000_add_consent_record_context.sql",
    columns: ["id", "user_id", "consent_type", "consent_version", "source", "created_at"]
  },
  {
    name: "scan_validation_events",
    migration: "20260504000000_create_scan_validation_events.sql",
    columns: ["id", "user_id", "scan_result_id", "created_at"]
  },
  {
    name: "beta_feedback",
    migration: "20260506000000_create_beta_feedback.sql",
    columns: ["id", "user_id", "overall_usefulness", "trust_score", "most_useful_part", "additional_comments", "created_at"]
  }
];

const ANON_BLOCKED_TABLES = [
  "profiles",
  "job_fit_profiles",
  "scan_credit_events",
  "billing_credit_ledger",
  "scan_events",
  "scan_results",
  "applications",
  "priority_plan_settings",
  "priority_plan_roles",
  "priority_plan_events",
  "application_playbook_steps",
  "stripe_webhook_events",
  "operational_error_events",
  "account_deletion_requests",
  "stripe_reconciliation_leases",
  "stripe_reconciliation_audit",
  "extension_auth_code_exchanges",
  "api_rate_limits",
  "subscriptions",
  "cvs",
  "job_scans",
  "usage_events",
  "consent_records",
  "beta_access",
  "beta_trials",
  "invite_codes",
  "invite_code_redemptions"
];

const RPC_CHECKS = [
  {
    name: "get_scan_credit_balance",
    migration: "20260714120000_separate_plan_and_grant_credit_buckets.sql",
    body: {
      target_user_id: null,
      target_plan_credits_allowed: 30,
      target_credit_window: "week"
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "get_scan_credit_balance_scoped",
    migration: "20260720193000_isolate_scan_credit_entitlements.sql",
    body: {
      target_user_id: null,
      target_plan_credits_allowed: 30,
      target_credit_window: "week",
      target_entitlement_scope: "paid"
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "get_scan_credit_deep_usage",
    migration: "20260720193000_isolate_scan_credit_entitlements.sql",
    body: {
      target_user_id: null,
      target_credit_window: "week",
      target_entitlement_scope: "paid"
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "reserve_scan_work",
    migration: "20260620120000_scan_result_repair_integrity.sql",
    body: {
      target_user_id: null,
      target_scan_type: "quick",
      target_credit_cost: 2,
      target_credits_allowed: 30,
      target_credit_window: "week",
      target_deep_scans_allowed: 0,
      target_source: "schema-verifier",
      target_request_id: "schema-verifier-noop",
      target_work_fingerprint: "schema-verifier-noop"
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "reserve_scan_result_repair",
    migration: "20260620120000_scan_result_repair_integrity.sql",
    body: {
      target_user_id: null,
      target_invalid_scan_result_id: null,
      target_request_id: "schema-verifier-noop",
      target_repair_fingerprint: "schema-verifier-noop"
    },
    expectedError: "SCAN_REPAIR_TARGET_REQUIRED"
  },
  {
    name: "complete_scan_result_repair",
    migration: "20260620120000_scan_result_repair_integrity.sql",
    body: {
      target_user_id: null,
      target_event_id: null,
      target_invalid_scan_result_id: null,
      target_scan_result: null,
      target_source: "schema-verifier",
      target_request_id: "schema-verifier-noop",
      target_repair_fingerprint: "schema-verifier-noop"
    },
    expectedError: "SCAN_REPAIR_TARGET_REQUIRED"
  },
  {
    name: "complete_scan_credit_reservation",
    migration: "20260615180000_atomic_scan_result_settlement.sql",
    body: {
      target_user_id: null,
      target_event_id: null,
      target_scan_result: null,
      target_source: "schema-verifier",
      target_request_id: "schema-verifier-noop",
      target_billing_fingerprint: "schema-verifier-noop"
    },
    expectedError: "SCAN_FINALIZE_TARGET_REQUIRED"
  },
  {
    name: "recover_stale_scan_credit_reservations",
    migration: "20260612090000_recover_stale_scan_reservations.sql",
    body: {
      target_user_id: null,
      target_stale_after_seconds: 120
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "reserve_scan_credits",
    migration: "20260612090000_recover_stale_scan_reservations.sql",
    body: {
      target_user_id: null,
      target_scan_type: "quick",
      target_credit_cost: 2,
      target_credits_allowed: 30,
      target_credit_window: "week",
      target_deep_scans_allowed: 0,
      target_source: "schema-verifier",
      target_request_id: "schema-verifier-noop",
      target_billing_fingerprint: "schema-verifier-noop"
    },
    expectedError: "SCAN_USER_REQUIRED"
  },
  {
    name: "refund_scan_credit_reservation",
    migration: "20260615180000_atomic_scan_result_settlement.sql",
    body: {
      target_user_id: null,
      target_event_id: null,
      target_reason: "schema_verifier",
      target_scan_result_id: null
    },
    expectedError: "SCAN_CREDIT_REFUND_TARGET_REQUIRED"
  },
  {
    name: "consume_beta_access_scan",
    migration: "20260508010000_add_beta_profile_match_allowance.sql",
    body: {
      target_user_id: null,
      target_scan_type: "quick"
    },
    expectedError: "BETA_ACCESS_USER_NOT_FOUND"
  },
  {
    name: "reserve_beta_access_scan",
    migration: "20260511090000_pre_ai_private_beta_scan_reservations.sql",
    body: {
      target_user_id: null,
      target_scan_type: "quick",
      target_credit_cost: null,
      target_source: "schema-verifier",
      target_request_id: "schema-verifier-noop",
      target_billing_fingerprint: "schema-verifier-noop"
    },
    expectedError: "BETA_ACCESS_USER_NOT_FOUND"
  },
  {
    name: "refund_beta_access_scan_reservation",
    migration: "20260511090000_pre_ai_private_beta_scan_reservations.sql",
    body: {
      target_user_id: null,
      target_event_id: null,
      target_reason: "schema_verifier"
    },
    expectedError: "BETA_SCAN_REFUND_TARGET_REQUIRED"
  },
  {
    name: "consume_api_rate_limit",
    migration: "20260510130000_shared_api_rate_limits.sql",
    body: {
      target_namespace: "",
      target_key_hash: "",
      target_window_seconds: 60,
      target_max_attempts: 10
    },
    expectedError: "RATE_LIMIT_NAMESPACE_REQUIRED"
  },
  {
    name: "redeem_invite_code",
    migration: "20260510190000_create_invite_code_credit_grants.sql",
    body: {
      target_user_id: null,
      target_code: "SCHEMA_VERIFIER"
    },
    expectedError: "INVITE_USER_REQUIRED"
  },
  {
    name: "request_rolesift_account_deletion",
    migration: "20260720200000_broker_user_writes_and_delete_account.sql",
    body: {
      target_user_id: null,
      target_stripe_customer_id: null
    },
    expectedError: "ACCOUNT_USER_ID_REQUIRED"
  },
  {
    name: "delete_rolesift_user_account",
    migration: "20260720200000_broker_user_writes_and_delete_account.sql",
    body: { target_user_id: null },
    expectedError: "ACCOUNT_DELETION_WORKFLOW_REQUIRED"
  }
];

const EXPECTED_POLICIES = [
  ["profiles", "profiles_select_own"],
  ["profiles", "profiles_insert_own"],
  ["profiles", "profiles_update_own"],
  ["profiles", "profiles_delete_own"],
  ["job_fit_profiles", "job_fit_profiles_select_own"],
  ["job_fit_profiles", "job_fit_profiles_insert_own"],
  ["job_fit_profiles", "job_fit_profiles_update_own"],
  ["job_fit_profiles", "job_fit_profiles_delete_own"],
  ["scan_credit_events", "scan_credit_events_select_own"],
  ["billing_credit_ledger", "billing_credit_ledger_select_own"],
  ["subscriptions", "subscriptions_select_own"],
  ["scan_results", "scan_results_select_own"],
  ["scan_results", "scan_results_delete_own"],
  ["applications", "applications_select_own"],
  ["applications", "applications_insert_own"],
  ["applications", "applications_update_own"],
  ["priority_plan_settings", "priority_plan_settings_select_own"],
  ["priority_plan_roles", "priority_plan_roles_select_own"],
  ["priority_plan_events", "priority_plan_events_select_own"],
  ["application_playbook_steps", "application_playbook_steps_select_own"],
  ["beta_access", "beta_access_select_own_email"],
  ["beta_trials", "beta_trials_select_own"],
  ["invite_code_redemptions", "invite_code_redemptions_select_own"]
];

const EXPECTED_INDEXES = [
  ["profiles", "profiles_user_id_idx"],
  ["job_fit_profiles", "job_fit_profiles_user_id_idx"],
  ["job_fit_profiles", "job_fit_profiles_profile_summary_source_hash_idx"],
  ["scan_credit_events", "scan_credit_events_user_created_at_idx"],
  ["scan_credit_events", "scan_credit_events_user_type_created_at_idx"],
  ["scan_credit_events", "scan_credit_events_related_event_id_idx"],
  ["scan_credit_events", "scan_credit_events_user_request_id_idx"],
  ["scan_credit_events", "scan_credit_events_user_request_debit_uidx"],
  ["scan_credit_events", "scan_credit_events_user_request_billing_idx"],
  ["scan_credit_events", "scan_credit_events_beta_user_request_uidx"],
  ["scan_credit_events", "scan_credit_events_new_terminal_reservation_uidx"],
  ["scan_credit_events", "scan_credit_events_user_bucket_window_idx"],
  ["billing_credit_ledger", "billing_credit_ledger_invoice_paid_uidx"],
  ["billing_credit_ledger", "billing_credit_ledger_stripe_event_uidx"],
  ["billing_credit_ledger", "billing_credit_ledger_user_created_idx"],
  ["scan_results", "scan_results_user_lookup_idx"],
  ["scan_results", "scan_results_private_history_idx"],
  ["scan_results", "scan_results_source_policy_idx"],
  ["scan_results", "scan_results_reservation_event_uidx"],
  ["applications", "applications_user_id_idx"],
  ["applications", "applications_user_stage_idx"],
  ["applications", "applications_user_created_at_idx"],
  ["applications", "applications_scan_result_idx"],
  ["applications", "applications_user_scan_result_active_uidx"],
  ["priority_plan_roles", "priority_plan_roles_user_stable_job_active_uidx"],
  ["priority_plan_roles", "priority_plan_roles_user_status_category_idx"],
  ["priority_plan_roles", "priority_plan_roles_source_scan_idx"],
  ["priority_plan_events", "priority_plan_events_user_role_created_idx"],
  ["application_playbook_steps", "application_playbook_steps_user_context_idx"],
  ["application_playbook_steps", "application_playbook_steps_user_context_step_uidx"],
  ["stripe_webhook_events", "stripe_webhook_events_status_idx"],
  ["stripe_webhook_events", "stripe_webhook_events_user_idx"],
  ["account_deletion_requests", "account_deletion_requests_state_retry_idx"],
  ["stripe_reconciliation_audit", "stripe_reconciliation_audit_run_idx"],
  ["stripe_reconciliation_audit", "stripe_reconciliation_audit_result_idx"],
  ["stripe_reconciliation_audit", "stripe_reconciliation_audit_user_idx"],
  ["extension_auth_code_exchanges", "extension_auth_code_exchanges_expires_idx"],
  ["extension_auth_code_exchanges", "extension_auth_code_exchanges_user_idx"],
  ["api_rate_limits", "api_rate_limits_expires_idx"],
  ["beta_access", "beta_access_approved_expires_idx"],
  ["beta_access", "beta_access_lower_email_unique_idx"],
  ["invite_codes", "invite_codes_active_expires_idx"],
  ["invite_code_redemptions", "invite_code_redemptions_user_redeemed_idx"],
  ["invite_code_redemptions", "invite_code_redemptions_code_redeemed_idx"]
];

const EXPECTED_TRIGGERS = [
  ["scan_credit_events", "set_scan_credit_event_allocations"],
  ["billing_credit_ledger", "reject_billing_credit_ledger_update"]
];

const EXPECTED_CONSTRAINTS = [
  {
    table: "scan_credit_events",
    name: "scan_credit_events_credit_window_chk",
    migration: "20260714120000_separate_plan_and_grant_credit_buckets.sql",
    snippets: [
      "credit_window is null",
      "week",
      "lifetime"
    ]
  },
  {
    table: "cvs",
    name: "cvs_encrypted_cv_text_envelope",
    migration: "20260511100000_validate_encrypted_cv_envelope.sql",
    snippets: [
      "is_rolesift_encrypted_payload_envelope(encrypted_cv_text)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_encrypted_job_description_envelope",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "encrypted_job_description is not null",
      "is_rolesift_encrypted_payload_envelope(encrypted_job_description)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_no_raw_payload_keys",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_forbidden_raw_payload_key(analysis_json)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_safe_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_scan_analysis_json_has_safe_shape(analysis_json)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_known_value_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_invalid_known_value_shape(analysis_json)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_size_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "length",
      "analysis_json",
      "60000"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_string_value_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_oversized_string_value(analysis_json, 1200)"
    ],
    notValid: true
  },
  {
    table: "job_scans",
    name: "job_scans_analysis_json_total_string_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_total_string_length(analysis_json)",
      "12000"
    ],
    notValid: true
  },
  {
    table: "scan_results",
    name: "scan_results_source_mode_check",
    migration: "20260514110000_private_scan_history_metadata.sql",
    snippets: [
      "source_mode",
      "approved_direct_scan",
      "user_initiated_expanded_current_job_scan"
    ]
  },
  {
    table: "scan_results",
    name: "scan_results_source_policy_text_length_check",
    migration: "20260514110000_private_scan_history_metadata.sql",
    snippets: [
      "eligible_for_shared_job_inventory = false",
      "restricted_source = false"
    ]
  },
  {
    table: "scan_results",
    name: "scan_results_private_history_state_check",
    migration: "20260514110000_private_scan_history_metadata.sql",
    snippets: [
      "user_initiated_expanded_current_job_scan",
      "expanded_likely",
      "user_initiated_expanded_dom"
    ]
  },
  {
    table: "scan_results",
    name: "scan_results_private_history_json_check",
    migration: "20260514110000_private_scan_history_metadata.sql",
    snippets: [
      "jsonb_typeof(red_flags)",
      "jsonb_typeof(tailoring_suggestions)",
      "jsonb_typeof(score_explanation_inputs)"
    ]
  },
  {
    table: "applications",
    name: "applications_stage_check",
    migration: "20260514120000_create_applications_tracker.sql",
    snippets: [
      "online_tests",
      "assessment_centre",
      "interview_4"
    ]
  },
  {
    table: "applications",
    name: "applications_status_check",
    migration: "20260514120000_create_applications_tracker.sql",
    snippets: [
      "active",
      "successful",
      "archived"
    ]
  },
  {
    table: "applications",
    name: "applications_score_check",
    migration: "20260514120000_create_applications_tracker.sql",
    snippets: [
      "score",
      "100"
    ]
  },
  {
    table: "priority_plan_settings",
    name: "priority_plan_settings_capacity_check",
    migration: "20260721100000_create_priority_plan.sql",
    snippets: ["weekly_capacity_minutes", "2400"]
  },
  {
    table: "priority_plan_roles",
    name: "priority_plan_roles_status_check",
    migration: "20260721100000_create_priority_plan.sql",
    snippets: ["considering", "interview", "offer"]
  },
  {
    table: "priority_plan_roles",
    name: "priority_plan_roles_category_check",
    migration: "20260721100000_create_priority_plan.sql",
    snippets: ["apply_next", "verify_first", "drop"]
  },
  {
    table: "scan_events",
    name: "scan_events_text_length_check",
    migration: "20260516100000_create_scan_events.sql",
    snippets: [
      "request_id",
      "source_domain",
      "error_code"
    ]
  },
  {
    table: "scan_events",
    name: "scan_events_metadata_safe_shape_check",
    migration: "20260516100000_create_scan_events.sql",
    snippets: [
      "rolesift_jsonb_has_forbidden_scan_event_key(metadata)",
      "rolesift_jsonb_has_oversized_string_value(metadata, 120)"
    ]
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_no_raw_cv_keys",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_forbidden_raw_payload_key(profile_json)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_safe_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_job_fit_profile_has_safe_shape(profile_json)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_known_value_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_invalid_known_value_shape(profile_json)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_size_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "length",
      "profile_json",
      "30000"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_string_value_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_oversized_string_value(profile_json, 800)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_json_total_string_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_total_string_length(profile_json)",
      "7000"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_summary_no_raw_cv_keys",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_forbidden_raw_payload_key(profile_summary)",
      "length",
      "profile_summary",
      "16000"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_summary_safe_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_compact_profile_summary_has_safe_shape(profile_summary)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_summary_known_value_shape_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_invalid_known_value_shape(profile_summary)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_summary_string_value_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_has_oversized_string_value(profile_summary, 800)"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_profile_summary_total_string_length_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippets: [
      "rolesift_jsonb_total_string_length(profile_summary)",
      "5000"
    ],
    notValid: true
  },
  {
    table: "job_fit_profiles",
    name: "job_fit_profiles_no_raw_cv_check",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    snippetGroups: [
      ["raw_cv_stored is false"],
      ["raw_cv_stored = false"]
    ],
    allowValidated: true
  }
];

const EXPECTED_PRIVACY_FUNCTIONS = [
  {
    name: "is_rolesift_encrypted_payload_envelope",
    arg: "payload text",
    migration: "20260511100000_validate_encrypted_cv_envelope.sql",
    definitionSnippets: ["aes-256-gcm"]
  },
  {
    name: "rolesift_normalized_json_key",
    arg: "key_name text",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["regexp_replace"]
  },
  {
    name: "rolesift_jsonb_has_forbidden_raw_payload_key",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["raw_cv_text", "raw_job_description"]
  },
  {
    name: "rolesift_jsonb_has_forbidden_scan_event_key",
    arg: "payload jsonb",
    migration: "20260516100000_create_scan_events.sql",
    definitionSnippets: ["provider_payload", "model_response"]
  },
  {
    name: "rolesift_jsonb_has_oversized_string_value",
    arg: "payload jsonb, max_string_length integer",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["max_string_length", "jsonb_array_elements"]
  },
  {
    name: "rolesift_jsonb_total_string_length",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["total", "jsonb_array_elements"]
  },
  {
    name: "rolesift_jsonb_object_keys_are_subset",
    arg: "payload jsonb, allowed_keys text[]",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["jsonb_object_keys", "allowed_keys"]
  },
  {
    name: "rolesift_field_confidence_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["low", "medium", "high"]
  },
  {
    name: "rolesift_role_preferences_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["graduate_scheme", "entry_level"]
  },
  {
    name: "rolesift_work_style_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["remote", "hybrid", "onsite"]
  },
  {
    name: "rolesift_job_preferences_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["target_roles", "preferred_work_style"]
  },
  {
    name: "rolesift_compact_profile_summary_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["workPreferences", "evidenceDetails"]
  },
  {
    name: "rolesift_job_fit_profile_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["cv_facts", "job_preferences"]
  },
  {
    name: "rolesift_scan_analysis_json_has_safe_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["overallScore", "roleSiftMeta"]
  },
  {
    name: "rolesift_jsonb_has_invalid_known_value_shape",
    arg: "payload jsonb",
    migration: "20260511130000_enforce_job_scan_and_profile_privacy.sql",
    definitionSnippets: ["known_keys", "text_scalar_keys", "text_array_keys"]
  }
];

const SENSITIVE_PROFILE_COLUMNS = new Set([
  "plan",
  "subscription_tier",
  "subscription_status",
  "stripe_customer_id",
  "stripe_subscription_id",
  "credits_remaining",
  "credit_balance",
  "weekly_credit_limit",
  "weekly_reset_at",
  "beta_expires_at",
  "is_admin",
  "role"
]);

const EXPECTED_PROFILE_INSERT_COLUMNS = new Set();
const EXPECTED_PROFILE_UPDATE_COLUMNS = new Set();

const PROTECTED_WRITE_TABLES = new Set([
  "scan_credit_events",
  "billing_credit_ledger",
  "scan_events",
  "applications",
  "priority_plan_settings",
  "priority_plan_roles",
  "priority_plan_events",
  "application_playbook_steps",
  "subscriptions",
  "stripe_webhook_events",
  "operational_error_events",
  "account_deletion_requests",
  "stripe_reconciliation_leases",
  "stripe_reconciliation_audit",
  "extension_auth_code_exchanges",
  "api_rate_limits",
  "beta_access",
  "beta_trials",
  "invite_codes",
  "invite_code_redemptions"
]);

const EXPECTED_AUTHENTICATED_TABLE_PRIVILEGES = new Map([
  ["profiles", ["DELETE", "SELECT"]],
  ["job_fit_profiles", ["DELETE", "SELECT"]],
  ["scan_credit_events", ["SELECT"]],
  ["billing_credit_ledger", ["SELECT"]],
  ["scan_events", []],
  ["scan_results", ["DELETE", "SELECT"]],
  ["applications", ["SELECT"]],
  ["priority_plan_settings", ["SELECT"]],
  ["priority_plan_roles", ["SELECT"]],
  ["priority_plan_events", ["SELECT"]],
  ["application_playbook_steps", ["SELECT"]],
  ["stripe_webhook_events", []],
  ["operational_error_events", []],
  ["account_deletion_requests", []],
  ["stripe_reconciliation_leases", []],
  ["stripe_reconciliation_audit", []],
  ["extension_auth_code_exchanges", []],
  ["api_rate_limits", []],
  ["beta_access", ["SELECT"]],
  ["beta_trials", ["SELECT"]],
  ["invite_codes", []],
  ["invite_code_redemptions", ["SELECT"]],
  ["subscriptions", ["SELECT"]],
  ["cvs", ["DELETE", "SELECT"]],
  ["job_scans", ["DELETE", "SELECT"]],
  ["usage_events", ["DELETE", "SELECT"]],
  ["consent_records", ["DELETE", "SELECT"]],
  ["scan_validation_events", ["DELETE", "SELECT"]],
  ["beta_feedback", ["DELETE", "SELECT"]]
]);

const results = [];

main().catch((error) => {
  fail("Verifier crashed", safeError(error), "Review scripts/verify-supabase-production.js and rerun with sanitized environment variables.");
  printResults();
  process.exitCode = 1;
});

async function main() {
  const config = readConfig();
  console.log(config.catalogOnly ? "RoleSift Supabase catalog verifier" : "RoleSift Supabase production verifier");
  console.log(`Target: ${config.label}`);
  console.log("Secrets are read from environment variables and are never printed.\n");

  if (!config.catalogOnly && (!config.supabaseUrl || !config.serviceRoleKey)) {
    fail(
      "Supabase REST credentials available",
      "Missing NEXT_PUBLIC_SUPABASE_URL/SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.",
      "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the shell or ignored .env.local."
    );
    printUsage();
    printResults();
    process.exitCode = 1;
    return;
  }

  if (config.catalogOnly) {
    pass("Catalog-only mode enabled", "REST probes are intentionally skipped for the disposable database.");
  } else {
    pass("Supabase REST credentials available", "URL and service-role key were found in environment without printing values.");
    await runRestSchemaChecks(config);
    await runRpcChecks(config);
    await runAnonGrantChecks(config);
  }

  if (config.dbUrl) {
    pass("Direct Postgres catalog credentials available", "SUPABASE_DB_URL is set. The connection string is not printed.");
  } else {
    fail(
      "Direct Postgres catalog credentials available",
      "SUPABASE_DB_URL is missing.",
      "Add SUPABASE_DB_URL to your local ignored .env.local file. Never use NEXT_PUBLIC variables for the database password and never commit the value."
    );
  }

  const catalog = loadCatalogSnapshot(config);
  if (catalog) {
    runCatalogChecks(catalog);
    runPrivacyFunctionProbeChecks(config, catalog);
  } else {
    warn(
      "Direct Postgres catalog checks skipped",
      "REST probes ran, but exact RLS policies, table grants, column grants, and indexes need SUPABASE_DB_URL plus psql.",
      "Set SUPABASE_DB_URL in local .env.local, install psql, then rerun npm run verify:supabase."
    );
  }

  printResults();
  process.exitCode = results.some((result) => result.status === "FAIL") ? 1 : 0;
}

async function runRestSchemaChecks(config) {
  for (const table of REQUIRED_TABLES) {
    await checkTableColumns(config, table);
  }
}

async function checkTableColumns(config, table) {
  const query = new URLSearchParams({
    select: table.columns.join(","),
    limit: "0"
  });
  const response = await supabaseRest(config, `${table.name}?${query.toString()}`, {
    role: "service"
  });

  if (response.ok) {
    pass(`Table ${table.name} columns`, `Required columns are visible via service-role REST.`);
    return;
  }

  if (response.status === 0) {
    fail(
      `Table ${table.name} columns`,
      response.safeMessage,
      "Could not reach Supabase REST. Check network access and NEXT_PUBLIC_SUPABASE_URL, then rerun."
    );
    return;
  }

  fail(
    `Table ${table.name} columns`,
    response.safeMessage,
    `Apply/check migration(s): ${table.migration}`
  );
}

async function runRpcChecks(config) {
  for (const rpc of RPC_CHECKS) {
    const response = await supabaseRest(config, `rpc/${rpc.name}`, {
      method: "POST",
      role: "service",
      body: rpc.body
    });

    if (response.ok) {
      warn(
        `RPC ${rpc.name}`,
        "The no-op validation probe unexpectedly returned success.",
        "Review the function guard clauses; verifier expected a controlled validation error without writes."
      );
      continue;
    }

    if (response.status === 0) {
      fail(
        `RPC ${rpc.name}`,
        response.safeMessage,
        "Could not reach Supabase REST. Check network access and NEXT_PUBLIC_SUPABASE_URL, then rerun."
      );
      continue;
    }

    if (response.safeMessage.includes(rpc.expectedError)) {
      pass(`RPC ${rpc.name}`, `Function exists and returned expected validation error ${rpc.expectedError}.`);
      continue;
    }

    fail(
      `RPC ${rpc.name}`,
      response.safeMessage,
      `Apply/check migration: ${rpc.migration}`
    );
  }
}

async function runAnonGrantChecks(config) {
  if (!config.anonKey) {
    warn(
      "Anon-key access probes skipped",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY is missing.",
      "Set NEXT_PUBLIC_SUPABASE_ANON_KEY to verify anon/public cannot read protected tables."
    );
    return;
  }

  for (const tableName of ANON_BLOCKED_TABLES) {
    const response = await supabaseRest(config, `${tableName}?select=${anonProbeColumnFor(tableName)}&limit=1`, {
      role: "anon"
    });
    if (response.status === 0) {
      fail(
        `Anon blocked from ${tableName}`,
        response.safeMessage,
        "Could not verify anonymous access. Check network access and NEXT_PUBLIC_SUPABASE_URL, then rerun."
      );
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      pass(`Anon blocked from ${tableName}`, `Protected table did not allow anonymous REST read.`);
      continue;
    }
    if (!response.ok) {
      warn(
        `Anon blocked from ${tableName}`,
        `Anonymous probe returned HTTP ${response.status}. This may be blocked, missing, or hidden from REST.`,
        "Confirm the service-role table check passes and run catalog checks for exact grants/RLS."
      );
      continue;
    }
    if (Array.isArray(response.data) && response.data.length === 0) {
      pass(
        `Anon blocked from ${tableName}`,
        "Anonymous REST probe returned no visible rows. RLS did not leak protected records through the public anon key."
      );
      continue;
    }
    fail(
      `Anon blocked from ${tableName}`,
      "Anonymous REST read returned visible data.",
      "Review grants/RLS immediately. Protected RoleSift tables must not expose rows to anonymous requests."
    );
  }
}

function anonProbeColumnFor(tableName) {
  if (tableName === "extension_auth_code_exchanges") return "jti_hash";
  if (tableName === "api_rate_limits") return "namespace";
  return "id";
}

function loadCatalogSnapshot(config) {
  const dbUrl = config.dbUrl;
  if (!dbUrl) return null;

  const dbUrlCheck = validatePostgresConnectionUrl(dbUrl, { allowLocal: config.catalogOnly });
  if (!dbUrlCheck.ok) {
    warn(
      "SUPABASE_DB_URL format",
      dbUrlCheck.message,
      "Use a postgresql:// URI from Supabase Project Settings -> Database. URL-encode any special characters in the password."
    );
    return null;
  }

  const psqlVersion = spawnSync(config.psqlBin, ["--version"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (psqlVersion.error || psqlVersion.status !== 0) {
    warn(
      "psql available for catalog checks",
      "psql was not found or could not run.",
      "Install PostgreSQL client tools or run with only REST-level verification."
    );
    return null;
  }

  const query = catalogQuery();
  const args = ["-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", `--dbname=${dbUrl}`, "-c", query];

  const output = spawnSync(config.psqlBin, args, {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 5 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (output.error || output.status !== 0) {
    warn(
      "Direct Postgres catalog query",
      sanitizeSecret(String(output.stderr || output.error?.message || "Catalog query failed."), config),
      "Check SUPABASE_DB_URL in local .env.local, then rerun."
    );
    return null;
  }

  try {
    const json = JSON.parse(String(output.stdout || "").trim());
    pass("Direct Postgres catalog query", "Loaded table, RLS, policy, grant, index, constraint, and function metadata.");
    return json;
  } catch (error) {
    warn(
      "Direct Postgres catalog query",
      `Catalog output was not valid JSON: ${safeError(error)}`,
      "Rerun with psql and verify the database connection can run read-only catalog queries."
    );
    return null;
  }
}

function validatePostgresConnectionUrl(dbUrl, options = {}) {
  try {
    const parsed = new URL(dbUrl);
    if (!["postgresql:", "postgres:"].includes(parsed.protocol)) {
      return { ok: false, message: "SUPABASE_DB_URL must start with postgresql:// or postgres://." };
    }
    if (!parsed.hostname) {
      return { ok: false, message: "SUPABASE_DB_URL is missing a database host." };
    }
    if (!options.allowLocal && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")) {
      return { ok: false, message: "SUPABASE_DB_URL did not parse to a remote Supabase database host." };
    }
    if (!parsed.username) {
      return { ok: false, message: "SUPABASE_DB_URL is missing a database username." };
    }
    if (!options.allowLocal && !parsed.password) {
      return { ok: false, message: "SUPABASE_DB_URL is missing a database password." };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      message: "SUPABASE_DB_URL is not a valid URI. Special password characters may need URL encoding."
    };
  }
}

function runCatalogChecks(catalog) {
  const tables = new Map((catalog.tables || []).map((row) => [row.name, row]));
  const columns = new Set((catalog.columns || []).map((row) => `${row.table}.${row.column}`));
  const policies = new Set((catalog.policies || []).map((row) => `${row.table}.${row.name}`));
  const indexes = new Set((catalog.indexes || []).map((row) => `${row.table}.${row.name}`));
  const triggers = new Set((catalog.triggers || []).map((row) => `${row.table}.${row.name}`));
  const constraints = catalog.constraints || [];
  const functions = catalog.functions || [];
  const tableGrants = catalog.tableGrants || [];
  const columnGrants = catalog.columnGrants || [];

  for (const table of REQUIRED_TABLES) {
    const meta = tables.get(table.name);
    if (!meta) {
      fail(`Catalog table ${table.name}`, "Table is missing from public schema.", `Apply/check migration(s): ${table.migration}`);
      continue;
    }
    if (meta.rls) {
      pass(`RLS enabled on ${table.name}`, "relrowsecurity is enabled.");
    } else {
      fail(`RLS enabled on ${table.name}`, "relrowsecurity is false.", `Enable RLS and apply/check migration(s): ${table.migration}`);
    }

    for (const column of table.columns) {
      if (columns.has(`${table.name}.${column}`)) continue;
      fail(`Catalog column ${table.name}.${column}`, "Column is missing.", `Apply/check migration(s): ${table.migration}`);
    }
  }

  for (const [table, policy] of EXPECTED_POLICIES) {
    if (policies.has(`${table}.${policy}`)) {
      pass(`Policy ${table}.${policy}`, "Expected policy exists.");
    } else {
      fail(`Policy ${table}.${policy}`, "Expected RLS policy is missing.", "Apply/check Supabase RLS migrations.");
    }
  }

  for (const [table, index] of EXPECTED_INDEXES) {
    if (indexes.has(`${table}.${index}`)) {
      pass(`Index ${table}.${index}`, "Expected index exists.");
    } else {
      fail(`Index ${table}.${index}`, "Expected production index is missing.", "Apply/check Supabase migrations.");
    }
  }

  for (const [table, trigger] of EXPECTED_TRIGGERS) {
    if (triggers.has(`${table}.${trigger}`)) {
      pass(`Trigger ${table}.${trigger}`, "Expected trigger exists.");
    } else {
      fail(`Trigger ${table}.${trigger}`, "Expected production trigger is missing.", "Apply/check migration: 20260714120000_separate_plan_and_grant_credit_buckets.sql.");
    }
  }

  for (const constraint of EXPECTED_CONSTRAINTS) {
    checkConstraint(constraints, constraint);
  }

  checkFunctionSignature(functions, "recover_stale_scan_credit_reservations", "target_stale_after_seconds integer", "20260612090000_recover_stale_scan_reservations.sql");
  checkFunctionDefinitionContains(functions, "recover_stale_scan_credit_reservations", [
    "pg_advisory_xact_lock",
    "result.reservation_event_id = debit_row.id",
    "refund:stale_reservation_recovery",
    "grant_credits_delta"
  ], "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkFunctionSignature(functions, "get_scan_credit_balance", "target_plan_credits_allowed integer", "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkFunctionDefinitionContains(functions, "get_scan_credit_balance", [
    "plan_credits_delta",
    "grant_credits_delta",
    "credit_window"
  ], "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkServiceRoleOnlyFunction(functions, "get_scan_credit_balance", "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkFunctionDefinitionContains(functions, "get_scan_credit_balance_scoped", [
    "entitlement_scope = normalized_scope",
    "plan_credits_delta",
    "grant_credits_delta"
  ], "20260720193000_isolate_scan_credit_entitlements.sql");
  checkServiceRoleOnlyFunction(functions, "get_scan_credit_balance_scoped", "20260720193000_isolate_scan_credit_entitlements.sql");
  checkFunctionDefinitionContains(functions, "get_scan_credit_deep_usage", [
    "entitlement_scope = normalized_scope",
    "scan_type = 'deep'",
    "scan_credit_refund"
  ], "20260720193000_isolate_scan_credit_entitlements.sql");
  checkServiceRoleOnlyFunction(functions, "get_scan_credit_deep_usage", "20260720193000_isolate_scan_credit_entitlements.sql");
  checkFunctionDefinitionContains(functions, "set_scan_credit_event_allocations", [
    "new.plan_credits_delta",
    "new.grant_credits_delta",
    "scan_credit_allocation_mismatch"
  ], "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkTriggerOnlyFunction(functions, "set_scan_credit_event_allocations", "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkFunctionSignature(functions, "reserve_scan_credits", "target_billing_fingerprint text", "20260612090000_recover_stale_scan_reservations.sql");
  checkFunctionDefinitionContains(functions, "reserve_scan_credits", [
    "recover_stale_scan_credit_reservations",
    "completed_without_cache",
    "stale_refunded",
    "plan_charge",
    "grant_charge",
    "normalized_scope",
    "get_scan_credit_balance_scoped"
  ], "20260720193000_isolate_scan_credit_entitlements.sql");
  checkFunctionSignature(functions, "complete_scan_credit_reservation", "target_scan_result jsonb", "20260615180000_atomic_scan_result_settlement.sql");
  checkFunctionDefinitionContains(functions, "complete_scan_credit_reservation", [
    "pg_advisory_xact_lock",
    "insert into public.scan_results",
    "insert into public.scan_credit_events",
    "already_completed",
    "already_refunded"
  ], "20260615180000_atomic_scan_result_settlement.sql");
  checkFunctionSignature(functions, "refund_scan_credit_reservation", "target_scan_result_id uuid", "20260615180000_atomic_scan_result_settlement.sql");
  checkFunctionDefinitionContains(functions, "refund_scan_credit_reservation", [
    "pg_advisory_xact_lock",
    "event_type = 'scan_completed'",
    "already_completed",
    "deleted_at",
    "debit_row.plan_credits_delta",
    "debit_row.grant_credits_delta"
  ], "20260714120000_separate_plan_and_grant_credit_buckets.sql");
  checkServiceRoleOnlyFunction(functions, "complete_scan_credit_reservation", "20260615180000_atomic_scan_result_settlement.sql");
  checkServiceRoleOnlyFunction(functions, "refund_scan_credit_reservation", "20260615180000_atomic_scan_result_settlement.sql");
  checkServiceRoleOnlyFunction(functions, "finalize_scan_credit_reservation", "20260615180000_atomic_scan_result_settlement.sql");
  checkServiceRoleOnlyFunction(functions, "recover_stale_scan_credit_reservations", "20260615180000_atomic_scan_result_settlement.sql");
  checkServiceRoleOnlyFunction(functions, "reserve_scan_credits", "20260612090000_recover_stale_scan_reservations.sql");
  checkFunctionSignature(functions, "reserve_scan_work", "target_work_fingerprint text", "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionDefinitionContains(functions, "reserve_scan_work", [
    "pg_advisory_xact_lock",
    "work_duplicate",
    "reserve_scan_credits"
  ], "20260620120000_scan_result_repair_integrity.sql");
  checkServiceRoleOnlyFunction(functions, "reserve_scan_work", "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionSignature(functions, "reserve_scan_result_repair", "target_invalid_scan_result_id uuid", "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionDefinitionContains(functions, "reserve_scan_result_repair", [
    "pg_advisory_xact_lock",
    "credits_delta",
    "work_duplicate",
    "analyze-job-cache-repair:reserved"
  ], "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionSignature(functions, "complete_scan_result_repair", "target_repair_fingerprint text", "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionDefinitionContains(functions, "complete_scan_result_repair", [
    "update public.scan_results",
    "event_type in ('scan_completed', 'scan_credit_refund')",
    "scan_type, credits_delta",
    "SCAN_REPAIR_RESULT_MISMATCH"
  ], "20260620120000_scan_result_repair_integrity.sql");
  checkServiceRoleOnlyFunction(functions, "reserve_scan_result_repair", "20260620120000_scan_result_repair_integrity.sql");
  checkServiceRoleOnlyFunction(functions, "complete_scan_result_repair", "20260620120000_scan_result_repair_integrity.sql");
  checkFunctionSignature(functions, "consume_beta_access_scan", "target_scan_type text", "20260508010000_add_beta_profile_match_allowance.sql");
  checkFunctionDefinitionContains(functions, "consume_beta_access_scan", [
    "scan_credit_cost",
    "access.quick_scan_credits - scan_credit_cost"
  ], "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionExactSignature(
    functions,
    "reserve_beta_access_scan",
    "target_user_id uuid, target_scan_type text, target_source text, target_request_id text, target_billing_fingerprint text",
    "20260615160000_capture_beta_credit_compatibility.sql"
  );
  checkFunctionExactSignature(
    functions,
    "reserve_beta_access_scan",
    "target_user_id uuid, target_scan_type text, target_credit_cost integer, target_source text, target_request_id text, target_billing_fingerprint text",
    "20260615160000_capture_beta_credit_compatibility.sql"
  );
  checkFunctionDefinitionContains(functions, "reserve_beta_access_scan", [
    "canonical_credit_cost",
    "access.quick_scan_credits - scan_credit_cost",
    "request_replay",
    "work_duplicate"
  ], "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionSignature(functions, "refund_beta_access_scan_reservation", "target_event_id uuid", "20260511090000_pre_ai_private_beta_scan_reservations.sql");
  checkFunctionDefinitionContains(functions, "refund_beta_access_scan_reservation", [
    "refund_credit_cost",
    "access.quick_scan_credits + refund_credit_cost"
  ], "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionExactSignature(functions, "sync_beta_access_credit_mirrors", "", "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionDefinitionContains(functions, "sync_beta_access_credit_mirrors", [
    "new.profile_match_scans_remaining",
    "new.deep_scan_credits",
    "new.quick_scan_credits"
  ], "20260615160000_capture_beta_credit_compatibility.sql");
  checkServiceRoleOnlyFunction(functions, "consume_beta_access_scan", "20260615160000_capture_beta_credit_compatibility.sql");
  checkServiceRoleOnlyFunction(functions, "reserve_beta_access_scan", "20260615160000_capture_beta_credit_compatibility.sql");
  checkServiceRoleOnlyFunction(functions, "refund_beta_access_scan_reservation", "20260615160000_capture_beta_credit_compatibility.sql");
  checkServiceRoleOnlyFunction(functions, "sync_beta_access_credit_mirrors", "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionExactSignature(functions, "set_rolecheck_updated_at", "", "20260615160000_capture_beta_credit_compatibility.sql");
  checkServiceRoleOnlyFunction(functions, "set_rolecheck_updated_at", "20260615160000_capture_beta_credit_compatibility.sql");
  checkFunctionSignature(functions, "consume_api_rate_limit", "target_key_hash text", "20260510130000_shared_api_rate_limits.sql");
  checkFunctionSignature(functions, "redeem_invite_code", "target_code text", "20260512100000_invite_code_limited_access.sql");
  checkFunctionDefinitionContains(functions, "redeem_invite_code", [
    "insert into public.beta_access",
    "current_redemptions = current_redemptions + 1"
  ], "20260512100000_invite_code_limited_access.sql");
  for (const functionName of [
    "request_rolesift_account_deletion",
    "mark_rolesift_account_deletion_reauthenticated",
    "claim_rolesift_account_deletion",
    "advance_rolesift_account_deletion",
    "fail_rolesift_account_deletion",
    "resume_rolesift_account_deletion",
    "prepare_rolesift_account_auth_deletion",
    "finalize_rolesift_account_auth_deletion",
    "delete_rolesift_user_account"
  ]) checkServiceRoleOnlyFunction(functions, functionName, "20260720200000_broker_user_writes_and_delete_account.sql");
  checkFunctionDefinitionContains(functions, "claim_rolesift_account_deletion", [
    "locked_until",
    "attempt_count = attempt_count + 1",
    "retryable_failure"
  ], "20260720200000_broker_user_writes_and_delete_account.sql");
  checkFunctionDefinitionContains(functions, "prepare_rolesift_account_auth_deletion", [
    "database_deletion_pending",
    "delete from public.beta_feedback",
    "auth_deletion_pending"
  ], "20260720200000_broker_user_writes_and_delete_account.sql");
  checkFunctionDefinitionContains(functions, "finalize_rolesift_account_auth_deletion", [
    "delete from auth.users",
    "state = 'completed'",
    "stripe_customer_id = null"
  ], "20260720200000_broker_user_writes_and_delete_account.sql");
  checkFunctionSignature(functions, "claim_stripe_reconciliation_lease", "target_lease_seconds integer", "20260720213000_stripe_reconciliation_controls.sql");
  checkFunctionDefinitionContains(functions, "claim_stripe_reconciliation_lease", [
    "on conflict (lock_key) do update",
    "expires_at <= now()",
    "owner_token = excluded.owner_token"
  ], "20260720213000_stripe_reconciliation_controls.sql");
  checkFunctionSignature(functions, "release_stripe_reconciliation_lease", "target_owner_token uuid", "20260720213000_stripe_reconciliation_controls.sql");
  checkFunctionSignature(functions, "sync_stripe_subscription_entitlement", "target_access_plan text", "20260720213000_stripe_reconciliation_controls.sql");
  checkFunctionDefinitionContains(functions, "sync_stripe_subscription_entitlement", [
    "insert into public.subscriptions",
    "on conflict (user_id) do update",
    "insert into public.profiles"
  ], "20260720213000_stripe_reconciliation_controls.sql");
  for (const functionName of [
    "claim_stripe_reconciliation_lease",
    "release_stripe_reconciliation_lease",
    "sync_stripe_subscription_entitlement"
  ]) checkServiceRoleOnlyFunction(functions, functionName, "20260720213000_stripe_reconciliation_controls.sql");
  checkFunctionSignature(functions, "sync_stripe_subscription_state", "target_cancel_at_period_end boolean", "20260722210000_complete_billing_lifecycle.sql");
  checkFunctionDefinitionContains(functions, "sync_stripe_subscription_state", [
    "insert into public.subscriptions",
    "on conflict (user_id) do update",
    "insert into public.profiles"
  ], "20260722210000_complete_billing_lifecycle.sql");
  checkFunctionSignature(functions, "apply_stripe_invoice_payment", "target_stripe_invoice_id text", "20260722210000_complete_billing_lifecycle.sql");
  checkFunctionDefinitionContains(functions, "apply_stripe_invoice_payment", [
    "perform public.sync_stripe_subscription_state",
    "insert into public.billing_credit_ledger",
    "on conflict (stripe_invoice_id)"
  ], "20260722210000_complete_billing_lifecycle.sql");
  checkFunctionSignature(functions, "record_stripe_billing_review", "target_event_type text", "20260722210000_complete_billing_lifecycle.sql");
  checkFunctionDefinitionContains(functions, "record_stripe_billing_review", [
    "perform public.sync_stripe_subscription_state",
    "insert into public.billing_credit_ledger"
  ], "20260722210000_complete_billing_lifecycle.sql");
  checkTriggerOnlyFunction(functions, "reject_billing_credit_ledger_mutation", "20260722210000_complete_billing_lifecycle.sql");
  for (const functionName of [
    "sync_stripe_subscription_state",
    "apply_stripe_invoice_payment",
    "record_stripe_billing_review"
  ]) checkServiceRoleOnlyFunction(functions, functionName, "20260722210000_complete_billing_lifecycle.sql");
  for (const fn of EXPECTED_PRIVACY_FUNCTIONS) {
    checkFunctionSignature(functions, fn.name, fn.arg, fn.migration);
    checkFunctionDefinitionContains(functions, fn.name, fn.definitionSnippets, fn.migration);
  }

  checkExpectedAuthenticatedTableGrants(tableGrants);
  checkProtectedWriteGrants(tableGrants);
  checkExpectedProfileColumnGrants(columnGrants);
  checkSensitiveProfileColumnGrants(columnGrants);
}

function checkConstraint(constraints, expected) {
  const match = constraints.find((constraint) =>
    constraint.table === expected.table &&
    constraint.name === expected.name
  );
  if (!match) {
    fail(`Constraint ${expected.table}.${expected.name}`, "Expected check constraint is missing.", `Apply/check migration: ${expected.migration}`);
    return;
  }

  if (match.type !== "c") {
    fail(`Constraint ${expected.table}.${expected.name}`, `Expected a CHECK constraint, found type ${match.type}.`, `Review/apply migration: ${expected.migration}`);
    return;
  }

  const definition = normalizeSqlForSearch(match.definition);
  const snippetGroups = expected.snippetGroups || [expected.snippets || []];
  const matchingGroup = snippetGroups.find((group) =>
    group.every((snippet) => definition.includes(normalizeSqlForSearch(snippet)))
  );
  if (!matchingGroup) {
    const expectedTerms = snippetGroups
      .map((group) => group.join(" + "))
      .join(" OR ");
    fail(
      `Constraint ${expected.table}.${expected.name}`,
      `Constraint exists but definition is missing expected privacy term(s): ${expectedTerms}`,
      `Apply/check migration: ${expected.migration}`
    );
    return;
  }

  if (expected.notValid && match.validated && !expected.allowValidated) {
    fail(
      `Constraint ${expected.table}.${expected.name}`,
      "Constraint is validated; verifier expected NOT VALID so legacy rows are not retroactively blocked.",
      `Review/apply migration: ${expected.migration}`
    );
    return;
  }

  pass(
    `Constraint ${expected.table}.${expected.name}`,
    expected.notValid && !match.validated ? "Expected NOT VALID privacy check exists." : "Expected privacy check exists."
  );
}

function checkFunctionSignature(functions, name, requiredArg, migration) {
  const matches = functions.filter((fn) => fn.name === name);
  if (!matches.length) {
    fail(`Function ${name}`, "Function is missing.", `Apply/check migration: ${migration}`);
    return;
  }
  if (matches.some((fn) => String(fn.args || "").includes(requiredArg))) {
    pass(`Function ${name}`, `Expected signature includes ${requiredArg}.`);
    return;
  }
  fail(`Function ${name}`, `Function exists but no signature includes ${requiredArg}.`, `Apply/check migration: ${migration}`);
}

function checkFunctionExactSignature(functions, name, expectedArgs, migration) {
  const match = functions.find((fn) =>
    fn.name === name &&
    normalizeSqlForSearch(fn.args) === normalizeSqlForSearch(expectedArgs)
  );
  if (match) {
    pass(`Function ${name}(${expectedArgs})`, "Expected overload exists.");
    return;
  }
  fail(
    `Function ${name}(${expectedArgs})`,
    "Expected overload is missing.",
    `Apply/check migration: ${migration}`
  );
}

function checkFunctionDefinitionContains(functions, name, requiredSnippets, migration) {
  const matches = functions.filter((fn) => fn.name === name && fn.definition);
  if (!matches.length) {
    fail(`Function ${name} implementation`, "Function definition was not available from catalog checks.", `Run direct Postgres catalog checks and apply/check migration: ${migration}`);
    return;
  }

  const hasExpectedBody = matches.some((fn) => {
    const definition = normalizeSqlForSearch(fn.definition);
    return requiredSnippets.every((snippet) => definition.includes(normalizeSqlForSearch(snippet)));
  });

  if (hasExpectedBody) {
    pass(`Function ${name} implementation`, "Expected implementation term(s) found.");
    return;
  }

  fail(`Function ${name} implementation`, "Function definition does not contain expected implementation term(s).", `Apply/check migration: ${migration}`);
}

function checkServiceRoleOnlyFunction(functions, name, migration) {
  const matches = functions.filter((fn) => fn.name === name);
  if (!matches.length) {
    fail(`Function ${name} execute grants`, "Function is missing.", `Apply/check migration: ${migration}`);
    return;
  }
  const unsafe = matches.filter((fn) =>
    fn.executeServiceRole !== true ||
    fn.executeAnon !== false ||
    fn.executeAuthenticated !== false
  );
  if (!unsafe.length) {
    pass(`Function ${name} execute grants`, "Every overload is executable only by service_role.");
    return;
  }
  fail(
    `Function ${name} execute grants`,
    `${unsafe.length} overload(s) do not have service-role-only execute grants.`,
    `Apply/check migration: ${migration}`
  );
}

function checkTriggerOnlyFunction(functions, name, migration) {
  const matches = functions.filter((fn) => fn.name === name);
  if (!matches.length) {
    fail(`Function ${name} execute grants`, "Function is missing.", `Apply/check migration: ${migration}`);
    return;
  }
  const callable = matches.filter((fn) =>
    fn.executeAnon !== false ||
    fn.executeAuthenticated !== false
  );
  if (!callable.length) {
    pass(`Function ${name} execute grants`, "Trigger helper is not directly executable by client roles.");
    return;
  }
  fail(
    `Function ${name} execute grants`,
    `${callable.length} overload(s) are directly executable by anon or authenticated.`,
    `Apply/check migration: ${migration}`
  );
}

function normalizeSqlForSearch(value) {
  return String(value || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function runPrivacyFunctionProbeChecks(config, catalog) {
  const functionNames = new Set((catalog.functions || []).map((fn) => fn.name));
  const missing = EXPECTED_PRIVACY_FUNCTIONS
    .map((fn) => fn.name)
    .filter((name) => !functionNames.has(name));
  if (missing.length) return;

  const output = spawnSync(config.psqlBin, [
    "-X",
    "-A",
    "-t",
    "-v",
    "ON_ERROR_STOP=1",
    `--dbname=${config.dbUrl}`,
    "-c",
    privacyProbeQuery()
  ], {
    encoding: "utf8",
    env: process.env,
    maxBuffer: 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });

  if (output.error || output.status !== 0) {
    fail(
      "Privacy function probes",
      sanitizeSecret(String(output.stderr || output.error?.message || "Privacy probes failed."), config),
      "Review privacy guard functions in 20260511130000_enforce_job_scan_and_profile_privacy.sql."
    );
    return;
  }

  let probeResults;
  try {
    probeResults = JSON.parse(String(output.stdout || "").trim());
  } catch (error) {
    fail(
      "Privacy function probes",
      `Probe output was not valid JSON: ${safeError(error)}`,
      "Review scripts/verify-supabase-production.js privacyProbeQuery()."
    );
    return;
  }

  for (const [name, ok] of Object.entries(probeResults || {})) {
    if (ok === true) {
      pass(`Privacy probe ${name}`, "Expected allow/reject behavior confirmed.");
    } else {
      fail(
        `Privacy probe ${name}`,
        "Unexpected privacy guard result.",
        "Review DB privacy functions and constraints before applying to production."
      );
    }
  }
}

function privacyProbeQuery() {
  const validEnvelope = JSON.stringify({
    version: "rolesift:v1",
    algorithm: "aes-256-gcm",
    iv: "abcdefghijklmnop",
    ciphertext: "abcdefghijklmnopqrstuvwxyz",
    tag: "abcdefghijklmnopqrstuvwxyz"
  }).replace(/'/g, "''");
  const structuredProfile = JSON.stringify({
    cv_facts: {
      skills: ["SQL"]
    },
    job_preferences: {
      target_locations: ["UK"]
    }
  }).replace(/'/g, "''");
  const structuredSummary = JSON.stringify({
    targetRoles: ["Analyst"],
    skillsTools: ["SQL"],
    source: "structured_job_fit_profile"
  }).replace(/'/g, "''");
  const structuredAnalysis = JSON.stringify({
    scanType: "quick",
    summary: "Compact scan summary.",
    scores: {
      cvFit: 80
    },
    roleSiftMeta: {
      scanType: "quick"
    }
  }).replace(/'/g, "''");

  return `
    select json_build_object(
      'encryptedPlaintextBlocked',
        not public.is_rolesift_encrypted_payload_envelope('plain job text'),
      'encryptedEnvelopeAllowed',
        public.is_rolesift_encrypted_payload_envelope('${validEnvelope}'),
      'profileUnknownKeyBlocked',
        not public.rolesift_job_fit_profile_has_safe_shape('{"cv_facts":{"skills":["SQL"]},"document":{"part1":"raw"}}'::jsonb),
      'profileNestedScalarContainerBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"education_summary":{"part1":"raw"}}'::jsonb),
      'profileNestedArrayObjectBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"skills":[{"part1":"raw"}]}'::jsonb),
      'profileArrayChunkingBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('skills', jsonb_build_array(repeat('x', 301)))),
      'profileArrayAggregateBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('skills', jsonb_build_array(repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 1)))),
      'profileArrayItemCountBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('skills', jsonb_build_array('a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','r','s','t','u'))),
      'profileRolePreferenceContainerBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"role_preferences":{"graduate_scheme":{"part1":"raw"}}}'::jsonb),
      'profileStructuredAllowed',
        public.rolesift_job_fit_profile_has_safe_shape('${structuredProfile}'::jsonb)
        and not public.rolesift_jsonb_has_invalid_known_value_shape('${structuredProfile}'::jsonb)
        and not public.rolesift_jsonb_has_forbidden_raw_payload_key('${structuredProfile}'::jsonb)
        and not public.rolesift_jsonb_has_oversized_string_value('${structuredProfile}'::jsonb, 800),
      'summaryUnknownKeyBlocked',
        not public.rolesift_compact_profile_summary_has_safe_shape('{"targetRoles":["Analyst"],"document":{"part1":"raw"}}'::jsonb),
      'summaryStructuredAllowed',
        public.rolesift_compact_profile_summary_has_safe_shape('${structuredSummary}'::jsonb)
        and not public.rolesift_jsonb_has_invalid_known_value_shape('${structuredSummary}'::jsonb)
        and not public.rolesift_jsonb_has_forbidden_raw_payload_key('${structuredSummary}'::jsonb)
        and not public.rolesift_jsonb_has_oversized_string_value('${structuredSummary}'::jsonb, 800),
      'analysisUnknownKeyBlocked',
        not public.rolesift_scan_analysis_json_has_safe_shape('{"scanType":"quick","document":{"part1":"raw"}}'::jsonb),
      'analysisNestedScalarContainerBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"summary":{"part1":"raw"}}'::jsonb),
      'analysisNumericContainerBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"fitScore":{"part1":"raw"}}'::jsonb),
      'analysisAllowedObjectUnknownKeyBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape('{"plusAnalysis":{"part1":"raw"}}'::jsonb),
      'analysisArrayChunkingBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('hardBlockers', jsonb_build_array(repeat('x', 301)))),
      'analysisArrayAggregateBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('hardBlockers', jsonb_build_array(repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 300), repeat('x', 1)))),
      'analysisArrayItemCountBlocked',
        public.rolesift_jsonb_has_invalid_known_value_shape(jsonb_build_object('hardBlockers', jsonb_build_array('a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','r','s','t','u'))),
      'analysisStructuredAllowed',
        public.rolesift_scan_analysis_json_has_safe_shape('${structuredAnalysis}'::jsonb)
        and not public.rolesift_jsonb_has_invalid_known_value_shape('${structuredAnalysis}'::jsonb)
        and not public.rolesift_jsonb_has_forbidden_raw_payload_key('${structuredAnalysis}'::jsonb)
        and not public.rolesift_jsonb_has_oversized_string_value('${structuredAnalysis}'::jsonb, 1200)
    )::text;
  `;
}

function checkProtectedWriteGrants(tableGrants) {
  for (const table of PROTECTED_WRITE_TABLES) {
    const unsafe = tableGrants.filter((grant) =>
      grant.table === table &&
      grant.grantee === "authenticated" &&
      ["INSERT", "UPDATE", "DELETE", "TRUNCATE"].includes(grant.privilege)
    );
    if (unsafe.length) {
      fail(
        `Authenticated write grants on ${table}`,
        `Unsafe grants: ${unsafe.map((grant) => grant.privilege).join(", ")}`,
        table === "applications"
          ? "Apply/check migration: 20260514130000_revoke_applications_authenticated_write_grants.sql."
          : table === "application_playbook_steps"
            ? "Apply/check migration: 20260615170000_restrict_application_playbook_authenticated_writes.sql."
          : "Apply/check migration: 20260510120000_revoke_sensitive_authenticated_write_grants.sql (or 20260511120000_revoke_invite_code_redemptions_authenticated_write.sql for invite_code_redemptions)."
      );
    } else {
      pass(`Authenticated write grants on ${table}`, "No authenticated write grants found.");
    }
  }

  const profileUnsafe = tableGrants.filter((grant) =>
    grant.table === "profiles" &&
    grant.grantee === "authenticated" &&
    ["INSERT", "UPDATE"].includes(grant.privilege)
  );
  if (profileUnsafe.length) {
    fail(
      "Profile broad authenticated insert/update grants",
      `Broad table-level grants remain: ${profileUnsafe.map((grant) => grant.privilege).join(", ")}`,
      "Apply/check 20260508030000_lock_profile_plan_client_writes.sql so only safe profile columns are writable."
    );
  } else {
    pass("Profile broad authenticated insert/update grants", "No broad authenticated INSERT/UPDATE table grants found.");
  }
}

function checkExpectedAuthenticatedTableGrants(tableGrants) {
  for (const [table, expected] of EXPECTED_AUTHENTICATED_TABLE_PRIVILEGES) {
    const actual = tableGrants
      .filter((grant) => grant.table === table && grant.grantee === "authenticated")
      .map((grant) => grant.privilege)
      .sort();
    const expectedSorted = [...expected].sort();
    if (JSON.stringify(actual) === JSON.stringify(expectedSorted)) {
      pass(`Authenticated table grants on ${table}`, `Exact grants: ${expectedSorted.join(", ") || "none"}.`);
      continue;
    }
    fail(
      `Authenticated table grants on ${table}`,
      `Expected ${expectedSorted.join(", ") || "none"}; found ${actual.join(", ") || "none"}.`,
      "Apply/check migration: 20260615171000_restrict_authenticated_table_privileges.sql."
    );
  }
}

function checkSensitiveProfileColumnGrants(columnGrants) {
  const unsafe = columnGrants.filter((grant) =>
    grant.table === "profiles" &&
    grant.grantee === "authenticated" &&
    ["INSERT", "UPDATE"].includes(grant.privilege) &&
    SENSITIVE_PROFILE_COLUMNS.has(grant.column)
  );

  if (unsafe.length) {
    fail(
      "Sensitive profile column grants",
      `Authenticated can write sensitive profile columns: ${unsafe.map((grant) => `${grant.privilege}:${grant.column}`).join(", ")}`,
      "Revoke sensitive column grants; plan/credit/subscription state must be service-role only."
    );
    return;
  }

  pass("Sensitive profile column grants", "Authenticated INSERT/UPDATE grants do not include sensitive entitlement columns.");
}

function checkExpectedProfileColumnGrants(columnGrants) {
  for (const [privilege, expected] of [
    ["INSERT", EXPECTED_PROFILE_INSERT_COLUMNS],
    ["UPDATE", EXPECTED_PROFILE_UPDATE_COLUMNS]
  ]) {
    const actual = new Set(
      columnGrants
        .filter((grant) =>
          grant.table === "profiles" &&
          grant.grantee === "authenticated" &&
          grant.privilege === privilege
        )
        .map((grant) => grant.column)
    );
    const missing = [...expected].filter((column) => !actual.has(column)).sort();
    const unexpected = [...actual].filter((column) => !expected.has(column)).sort();
    if (!missing.length && !unexpected.length) {
      pass(`Profile authenticated ${privilege} column grants`, "Exact safe-column allowlist is present.");
      continue;
    }
    fail(
      `Profile authenticated ${privilege} column grants`,
      `Missing: ${missing.join(", ") || "none"}; unexpected: ${unexpected.join(", ") || "none"}.`,
      "Apply/check migration: 20260615171000_restrict_authenticated_table_privileges.sql."
    );
  }
}

function catalogQuery() {
  const tables = sqlArray(REQUIRED_TABLES.map((table) => table.name));
  const functions = sqlArray([
    "complete_scan_credit_reservation",
    "finalize_scan_credit_reservation",
    "recover_stale_scan_credit_reservations",
    "get_scan_credit_balance",
    "get_scan_credit_balance_scoped",
    "get_scan_credit_deep_usage",
    "set_scan_credit_event_allocations",
    "reserve_scan_credits",
    "reserve_scan_work",
    "reserve_scan_result_repair",
    "complete_scan_result_repair",
    "refund_scan_credit_reservation",
    "consume_beta_access_scan",
    "reserve_beta_access_scan",
    "refund_beta_access_scan_reservation",
    "sync_beta_access_credit_mirrors",
    "set_rolecheck_updated_at",
    "consume_api_rate_limit",
    "redeem_invite_code",
    "request_rolesift_account_deletion",
    "mark_rolesift_account_deletion_reauthenticated",
    "claim_rolesift_account_deletion",
    "advance_rolesift_account_deletion",
    "fail_rolesift_account_deletion",
    "resume_rolesift_account_deletion",
    "prepare_rolesift_account_auth_deletion",
    "finalize_rolesift_account_auth_deletion",
    "delete_rolesift_user_account",
    "claim_stripe_reconciliation_lease",
    "release_stripe_reconciliation_lease",
    "sync_stripe_subscription_entitlement",
    "reject_billing_credit_ledger_mutation",
    "sync_stripe_subscription_state",
    "apply_stripe_invoice_payment",
    "record_stripe_billing_review",
    ...EXPECTED_PRIVACY_FUNCTIONS.map((fn) => fn.name)
  ]);
  return `
    select json_build_object(
      'tables', coalesce((
        select json_agg(json_build_object(
          'name', c.relname,
          'rls', c.relrowsecurity,
          'forceRls', c.relforcerowsecurity
        ) order by c.relname)
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind in ('r', 'p')
          and c.relname = any(${tables})
      ), '[]'::json),
      'columns', coalesce((
        select json_agg(json_build_object(
          'table', table_name,
          'column', column_name,
          'dataType', data_type,
          'udtName', udt_name
        ) order by table_name, ordinal_position)
        from information_schema.columns
        where table_schema = 'public'
          and table_name = any(${tables})
      ), '[]'::json),
      'policies', coalesce((
        select json_agg(json_build_object(
          'table', tablename,
          'name', policyname,
          'cmd', cmd,
          'roles', roles::text
        ) order by tablename, policyname)
        from pg_policies
        where schemaname = 'public'
          and tablename = any(${tables})
      ), '[]'::json),
      'tableGrants', coalesce((
        select json_agg(json_build_object(
          'table', table_name,
          'grantee', grantee,
          'privilege', privilege_type
        ) order by table_name, grantee, privilege_type)
        from information_schema.role_table_grants
        where table_schema = 'public'
          and table_name = any(${tables})
      ), '[]'::json),
      'columnGrants', coalesce((
        select json_agg(json_build_object(
          'table', table_name,
          'column', column_name,
          'grantee', grantee,
          'privilege', privilege_type
        ) order by table_name, column_name, grantee, privilege_type)
        from information_schema.column_privileges
        where table_schema = 'public'
          and table_name = any(${tables})
      ), '[]'::json),
      'indexes', coalesce((
        select json_agg(json_build_object(
          'table', tablename,
          'name', indexname,
          'definition', indexdef
        ) order by tablename, indexname)
        from pg_indexes
        where schemaname = 'public'
          and tablename = any(${tables})
      ), '[]'::json),
      'triggers', coalesce((
        select json_agg(json_build_object(
          'table', event_object_table,
          'name', trigger_name
        ) order by event_object_table, trigger_name)
        from information_schema.triggers
        where trigger_schema = 'public'
          and event_object_table = any(${tables})
      ), '[]'::json),
      'constraints', coalesce((
        select json_agg(json_build_object(
          'table', c.relname,
          'name', con.conname,
          'type', con.contype,
          'validated', con.convalidated,
          'definition', pg_get_constraintdef(con.oid, true)
        ) order by c.relname, con.conname)
        from pg_constraint con
        join pg_class c on c.oid = con.conrelid
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relname = any(${tables})
      ), '[]'::json),
      'functions', coalesce((
        select json_agg(json_build_object(
          'name', p.proname,
          'args', pg_get_function_identity_arguments(p.oid),
          'securityDefiner', p.prosecdef,
          'executeAnon', has_function_privilege('anon', p.oid, 'execute'),
          'executeAuthenticated', has_function_privilege('authenticated', p.oid, 'execute'),
          'executeServiceRole', has_function_privilege('service_role', p.oid, 'execute'),
          'definition', pg_get_functiondef(p.oid)
        ) order by p.proname, pg_get_function_identity_arguments(p.oid))
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.proname = any(${functions})
      ), '[]'::json)
    )::text;
  `;
}

function readConfig() {
  const supabaseUrl = cleanUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  );
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const anonKey = String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
  const dbUrl = String(process.env.SUPABASE_DB_URL || "").trim();
  const catalogOnly = process.env.ROLESIFT_VERIFY_CATALOG_ONLY === "1";
  const psqlBin = String(process.env.PSQL_BIN || "psql").trim();
  const label = process.env.ROLESIFT_VERIFY_SUPABASE_TARGET ||
    (catalogOnly ? "disposable Postgres catalog" : supabaseUrl ? new URL(supabaseUrl).hostname : "not configured");
  return { supabaseUrl, serviceRoleKey, anonKey, dbUrl, catalogOnly, psqlBin, label };
}

async function supabaseRest(config, restPath, options = {}) {
  const role = options.role || "service";
  const token = role === "anon" ? config.anonKey : config.serviceRoleKey;
  const headers = {
    "apikey": token,
    "Authorization": `Bearer ${token}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const url = `${config.supabaseUrl}/rest/v1/${restPath}`;
  let response;
  let text = "";
  try {
    response = await fetch(url, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    text = await response.text();
  } catch (error) {
    return {
      ok: false,
      status: 0,
      safeMessage: `Network error: ${safeError(error)}`
    };
  }

  const data = parseMaybeJson(text);
  return {
    ok: response.ok,
    status: response.status,
    data,
    safeMessage: safeSupabaseMessage(data, response.status)
  };
}

function printUsage() {
  console.log([
    "",
    "Required for REST probes:",
    "  NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co",
    "  SUPABASE_SERVICE_ROLE_KEY=<server-only service role key>",
    "",
    "Recommended for anon-block probes:",
    "  NEXT_PUBLIC_SUPABASE_ANON_KEY=<public anon key>",
    "",
    "Required for exact RLS/grants/policies/index/catalog checks:",
    "  SUPABASE_DB_URL=<Postgres connection string>",
    "  psql must be available on PATH",
    "",
    "Command:",
    "  npm run verify:supabase"
  ].join("\n"));
}

function printResults() {
  console.log("\nResults:");
  for (const result of results) {
    const detail = result.detail ? ` - ${result.detail}` : "";
    console.log(`${result.status} ${result.name}${detail}`);
    if (result.remediation) console.log(`     Fix: ${result.remediation}`);
  }
  const failed = results.filter((result) => result.status === "FAIL").length;
  const warned = results.filter((result) => result.status === "WARN").length;
  const passed = results.filter((result) => result.status === "PASS").length;
  console.log(`\nSummary: ${passed} passed, ${warned} warned, ${failed} failed.`);
}

function pass(name, detail = "") {
  results.push({ status: "PASS", name, detail });
}

function warn(name, detail = "", remediation = "") {
  results.push({ status: "WARN", name, detail, remediation });
}

function fail(name, detail = "", remediation = "") {
  results.push({ status: "FAIL", name, detail, remediation });
}

function safeSupabaseMessage(data, status) {
  if (data && typeof data === "object") {
    return [
      data.code ? `code=${cleanText(data.code, 80)}` : "",
      data.message ? cleanText(data.message, 220) : "",
      data.hint ? `hint=${cleanText(data.hint, 220)}` : ""
    ].filter(Boolean).join(" ");
  }
  return status ? `HTTP ${status}` : "Supabase request failed.";
}

function safeError(error) {
  return cleanText(error?.message || error || "Unexpected error.", 260);
}

function sanitizeSecret(value, config) {
  let text = String(value || "");
  for (const secret of [config.serviceRoleKey, config.anonKey, config.dbUrl]) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  text = text.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+(@)/gi, "$1[redacted]$2");
  return cleanText(text, 320);
}

function cleanUrl(value) {
  const text = String(value || "").trim().replace(/\/$/, "");
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function cleanText(value, max = 500) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function parseMaybeJson(text) {
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return { message: cleanText(text, 220) };
  }
}

function sqlArray(values) {
  return `array[${values.map((value) => `'${String(value).replace(/'/g, "''")}'`).join(",")}]`;
}

function loadEnvFileFallback(fileName) {
  const envPath = path.join(process.cwd(), fileName);
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    let trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("export ")) trimmed = trimmed.slice(7).trim();
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const rawValue = trimmed.slice(separator + 1).trim();
    if (!key || process.env[key]) continue;
    process.env[key] = unquoteEnvValue(rawValue);
  }
}

function unquoteEnvValue(value) {
  if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}
