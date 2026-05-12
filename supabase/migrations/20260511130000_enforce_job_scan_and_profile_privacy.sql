-- Add database-level privacy guards for persisted scan/profile payloads.
--
-- This migration is additive and intentionally keeps existing RLS policies and
-- grants unchanged. Constraints are NOT VALID so legacy rows are preserved,
-- while new inserts and updates must satisfy the tighter privacy shape.

create or replace function public.rolesift_normalized_json_key(key_name text)
returns text
language sql
immutable
as $$
  select regexp_replace(lower(btrim(coalesce(key_name, ''))), '[^a-z0-9]+', '_', 'g');
$$;

comment on function public.rolesift_normalized_json_key(text) is
  'Normalizes JSON object keys for RoleSift database privacy constraint checks.';

create or replace function public.rolesift_jsonb_has_forbidden_raw_payload_key(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  payload_type text;
  item record;
  normalized_key text;
begin
  if payload is null then
    return false;
  end if;

  payload_type := jsonb_typeof(payload);

  if payload_type = 'object' then
    for item in select key, value from jsonb_each(payload)
    loop
      normalized_key := public.rolesift_normalized_json_key(item.key);

      if normalized_key in (
        'address',
        'bank_account',
        'cv_file',
        'cv_file_text',
        'cv_profile_text',
        'cv_text',
        'date_of_birth',
        'dob',
        'email',
        'extracted_cv_text',
        'extracted_text',
        'full_address',
        'full_cv',
        'full_resume',
        'full_text',
        'job_description',
        'job_posting',
        'job_posting_text',
        'job_text',
        'medical',
        'national_insurance',
        'ni_number',
        'original_cv',
        'original_resume',
        'parsed_cv',
        'parsed_resume',
        'parsed_text',
        'passport',
        'phone',
        'phone_number',
        'plain_cv_text',
        'plain_text',
        'plaintext',
        'posting_text',
        'raw_cv',
        'raw_cv_text',
        'raw_job_description',
        'raw_job_text',
        'raw_resume',
        'raw_resume_text',
        'raw_text',
        'requirements_text',
        'references',
        'resume_file',
        'resume_file_text',
        'resume_text',
        'source_text',
        'uploaded_cv',
        'uploaded_resume',
        'cvfile',
        'cvfiletext',
        'cvprofiletext',
        'cvtext',
        'dateofbirth',
        'extractedcvtext',
        'extractedtext',
        'fulladdress',
        'fullcv',
        'fullresume',
        'fulltext',
        'jobdescription',
        'jobposting',
        'jobpostingtext',
        'jobtext',
        'nationalinsurance',
        'ninumber',
        'originalcv',
        'originalresume',
        'parsedcv',
        'parsedresume',
        'parsedtext',
        'phonenumber',
        'plaincvtext',
        'plaintext',
        'postingtext',
        'rawcv',
        'rawcvtext',
        'rawjobdescription',
        'rawjobtext',
        'rawresume',
        'rawresumetext',
        'rawtext',
        'requirementstext',
        'resumefile',
        'resumefiletext',
        'resumetext',
        'sourcetext',
        'uploadedcv',
        'uploadedresume'
      ) then
        return true;
      end if;

      if public.rolesift_jsonb_has_forbidden_raw_payload_key(item.value) then
        return true;
      end if;
    end loop;

    return false;
  end if;

  if payload_type = 'array' then
    for item in select value from jsonb_array_elements(payload)
    loop
      if public.rolesift_jsonb_has_forbidden_raw_payload_key(item.value) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

comment on function public.rolesift_jsonb_has_forbidden_raw_payload_key(jsonb) is
  'Recursively detects JSON keys that indicate raw CV/resume/job text, files, or direct personal identifiers are being persisted.';

create or replace function public.rolesift_jsonb_has_oversized_string_value(payload jsonb, max_string_length integer)
returns boolean
language plpgsql
immutable
as $$
declare
  payload_type text;
  item record;
begin
  if payload is null then
    return false;
  end if;

  if max_string_length is null or max_string_length < 1 then
    return true;
  end if;

  payload_type := jsonb_typeof(payload);

  if payload_type = 'string' then
    return length(payload #>> '{}') > max_string_length;
  end if;

  if payload_type = 'object' then
    for item in select value from jsonb_each(payload)
    loop
      if public.rolesift_jsonb_has_oversized_string_value(item.value, max_string_length) then
        return true;
      end if;
    end loop;

    return false;
  end if;

  if payload_type = 'array' then
    for item in select value from jsonb_array_elements(payload)
    loop
      if public.rolesift_jsonb_has_oversized_string_value(item.value, max_string_length) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

comment on function public.rolesift_jsonb_has_oversized_string_value(jsonb, integer) is
  'Recursively detects oversized JSON string values so allowed structured keys cannot hide raw CV or raw job description payloads.';

create or replace function public.rolesift_jsonb_total_string_length(payload jsonb)
returns integer
language plpgsql
immutable
as $$
declare
  payload_type text;
  item record;
  total integer := 0;
begin
  if payload is null then
    return 0;
  end if;

  payload_type := jsonb_typeof(payload);

  if payload_type = 'string' then
    return length(payload #>> '{}');
  end if;

  if payload_type = 'object' then
    for item in select value from jsonb_each(payload)
    loop
      total := total + public.rolesift_jsonb_total_string_length(item.value);
    end loop;
    return total;
  end if;

  if payload_type = 'array' then
    for item in select value from jsonb_array_elements(payload)
    loop
      total := total + public.rolesift_jsonb_total_string_length(item.value);
    end loop;
    return total;
  end if;

  return 0;
end;
$$;

comment on function public.rolesift_jsonb_total_string_length(jsonb) is
  'Calculates total JSON string content length for DB privacy payload budgets.';

create or replace function public.rolesift_jsonb_object_keys_are_subset(payload jsonb, allowed_keys text[])
returns boolean
language plpgsql
immutable
as $$
begin
  if payload is null
    or coalesce(jsonb_typeof(payload), '') <> 'object'
    or allowed_keys is null
  then
    return false;
  end if;

  return not exists (
    select 1
    from jsonb_object_keys(payload) as keys(key_name)
    where keys.key_name <> all(allowed_keys)
  );
end;
$$;

comment on function public.rolesift_jsonb_object_keys_are_subset(jsonb, text[]) is
  'Checks that a JSON object contains only an explicit allowlist of keys.';

create or replace function public.rolesift_field_confidence_has_safe_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  item record;
  key_count integer;
  value_text text;
begin
  if payload is null or coalesce(jsonb_typeof(payload), '') = 'null' then
    return true;
  end if;

  if jsonb_typeof(payload) <> 'object' then
    return false;
  end if;

  select count(*) into key_count from jsonb_object_keys(payload);
  if key_count > 40 then
    return false;
  end if;

  for item in select key, value from jsonb_each(payload)
  loop
    value_text := btrim(item.value #>> '{}');
    if item.key !~ '^[A-Za-z0-9_.-]{1,80}$' or value_text not in ('low', 'medium', 'high') then
      return false;
    end if;
  end loop;

  return true;
end;
$$;

comment on function public.rolesift_field_confidence_has_safe_shape(jsonb) is
  'Allows only compact field-confidence metadata in structured job-fit profiles.';

create or replace function public.rolesift_role_preferences_has_safe_shape(payload jsonb)
returns boolean
language sql
immutable
as $$
  select payload is null
    or coalesce(jsonb_typeof(payload), '') = 'null'
    or public.rolesift_jsonb_object_keys_are_subset(
      payload,
      array['graduate_scheme', 'internship', 'entry_level', 'placement', 'remote', 'hybrid', 'onsite']
    );
$$;

comment on function public.rolesift_role_preferences_has_safe_shape(jsonb) is
  'Allows only expected boolean role preference keys in job-fit profile JSON.';

create or replace function public.rolesift_work_style_has_safe_shape(payload jsonb)
returns boolean
language sql
immutable
as $$
  select payload is null
    or coalesce(jsonb_typeof(payload), '') = 'null'
    or public.rolesift_jsonb_object_keys_are_subset(payload, array['remote', 'hybrid', 'onsite']);
$$;

comment on function public.rolesift_work_style_has_safe_shape(jsonb) is
  'Allows only expected work-style preference keys in job-fit profile JSON.';

create or replace function public.rolesift_job_preferences_has_safe_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
begin
  if payload is null or coalesce(jsonb_typeof(payload), '') = 'null' then
    return true;
  end if;

  if not public.rolesift_jsonb_object_keys_are_subset(
    payload,
    array[
      'target_roles',
      'target_industries',
      'target_locations',
      'work_authorisation_summary',
      'preferred_work_style',
      'role_preferences',
      'availability',
      'start_availability_type',
      'earliest_start_date',
      'preferred_start_window',
      'graduation_or_course_end_date',
      'start_date_notes',
      'salary_expectation',
      'additional_preferences'
    ]
  ) then
    return false;
  end if;

  return public.rolesift_work_style_has_safe_shape(payload->'preferred_work_style')
    and public.rolesift_role_preferences_has_safe_shape(payload->'role_preferences');
end;
$$;

comment on function public.rolesift_job_preferences_has_safe_shape(jsonb) is
  'Allows only the reviewed structured job preference shape stored in job_fit_profiles.';

create or replace function public.rolesift_compact_profile_summary_has_safe_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
begin
  if payload is null or coalesce(jsonb_typeof(payload), '') = 'null' then
    return true;
  end if;

  if not public.rolesift_jsonb_object_keys_are_subset(
    payload,
    array[
      'version',
      'educationBackground',
      'seniorityLevel',
      'targetRoles',
      'targetIndustries',
      'targetLocations',
      'workPreferences',
      'startDatePreferences',
      'keyExperience',
      'projectsCoursework',
      'skillsTools',
      'leadershipCommunity',
      'strongestEvidence',
      'knownGaps',
      'userConstraints',
      'profileCompleteness',
      'preferencesCompleteness',
      'profileStatus',
      'source',
      'evidenceDetails'
    ]
  ) then
    return false;
  end if;

  if payload ? 'workPreferences'
    and coalesce(jsonb_typeof(payload->'workPreferences'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'workPreferences',
      array['remote', 'hybrid', 'onsite', 'roleTypes', 'rightToWork', 'startDate', 'salaryExpectation']
    )
  then
    return false;
  end if;

  if payload ? 'startDatePreferences'
    and coalesce(jsonb_typeof(payload->'startDatePreferences'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'startDatePreferences',
      array['availabilityType', 'earliestAvailableStartDate', 'preferredStartWindow', 'graduationOrCourseEndDate', 'notes']
    )
  then
    return false;
  end if;

  if payload ? 'evidenceDetails'
    and coalesce(jsonb_typeof(payload->'evidenceDetails'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'evidenceDetails',
      array[
        'educationSummary',
        'experienceEvidence',
        'projectEvidence',
        'commercialEvidence',
        'leadershipEvidence',
        'certifications',
        'extractionCaveats'
      ]
    )
  then
    return false;
  end if;

  return true;
end;
$$;

comment on function public.rolesift_compact_profile_summary_has_safe_shape(jsonb) is
  'Allows only the compact structured profile-summary shape used by scan prompts.';

create or replace function public.rolesift_job_fit_profile_has_safe_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  cv_facts jsonb;
begin
  if not public.rolesift_jsonb_object_keys_are_subset(
    payload,
    array[
      'education_level',
      'degree_subject',
      'graduation_year',
      'education_summary',
      'experience_summary',
      'skills',
      'tools_platforms',
      'leadership_examples',
      'commercial_experience',
      'project_experience',
      'certifications',
      'seniority_level',
      'profile_completeness',
      'missing_cv_context',
      'missing_context',
      'extraction_warnings',
      'unsupported_fields_removed',
      'field_confidence',
      'target_roles',
      'target_industries',
      'target_locations',
      'work_authorisation_summary',
      'role_preferences',
      'job_preferences',
      'cv_facts',
      'source',
      'profile_status',
      'preferences_completeness',
      'created_at',
      'updated_at',
      'profile_summary',
      'profile_summary_version',
      'profile_summary_source_hash',
      'profile_summary_updated_at',
      'profile_summary_source_updated_at'
    ]
  ) then
    return false;
  end if;

  cv_facts := payload->'cv_facts';
  if cv_facts is not null and coalesce(jsonb_typeof(cv_facts), '') <> 'null' then
    if not public.rolesift_jsonb_object_keys_are_subset(
      cv_facts,
      array[
        'education_level',
        'degree_subject',
        'graduation_year',
        'education_summary',
        'experience_summary',
        'skills',
        'tools_platforms',
        'leadership_examples',
        'commercial_experience',
        'project_experience',
        'certifications',
        'seniority_level',
        'profile_completeness',
        'missing_cv_context',
        'missing_context',
        'extraction_warnings',
        'unsupported_fields_removed',
        'field_confidence'
      ]
    ) then
      return false;
    end if;

    if not public.rolesift_field_confidence_has_safe_shape(cv_facts->'field_confidence') then
      return false;
    end if;
  end if;

  return public.rolesift_field_confidence_has_safe_shape(payload->'field_confidence')
    and public.rolesift_role_preferences_has_safe_shape(payload->'role_preferences')
    and public.rolesift_job_preferences_has_safe_shape(payload->'job_preferences')
    and public.rolesift_compact_profile_summary_has_safe_shape(payload->'profile_summary');
end;
$$;

comment on function public.rolesift_job_fit_profile_has_safe_shape(jsonb) is
  'Allows only the reviewed structured job-fit profile JSON shape; unknown raw document containers are rejected.';

create or replace function public.rolesift_scan_analysis_json_has_safe_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
begin
  if payload is null or coalesce(jsonb_typeof(payload), '') = 'null' then
    return true;
  end if;

  if not public.rolesift_jsonb_object_keys_are_subset(
    payload,
    array[
      'scanType',
      'fitScore',
      'riskScore',
      'decision',
      'overallVerdict',
      'overallScore',
      'fitBand',
      'calibration',
      'hardBlockers',
      'strongRequirements',
      'trainableGaps',
      'niceToHaves',
      'transferableEvidence',
      'recruiterRealityCheck',
      'decisionVerdict',
      'decisionLabel',
      'starterDecisionLabel',
      'planBadge',
      'verdictExplanation',
      'recommendedNextStep',
      'upgradePrompt',
      'confidence',
      'confidenceLevel',
      'summary',
      'scores',
      'flags',
      'topReasons',
      'biggestBlocker',
      'summaryCautions',
      'briefTailoringPlan',
      'howToImproveFit',
      'startDateFit',
      'timeWorthiness',
      'estimatedTimeSaved',
      'graduateFitBreakdown',
      'screeningRisks',
      'cvEmphasis',
      'positiveSignals',
      'missingInformation',
      'questionsToAsk',
      'cvFitNotes',
      'cvEvidence',
      'missingRequirements',
      'transferableStrengths',
      'weaknessesToAddress',
      'cvPositioningBullets',
      'lockedPreviews',
      'plusAnalysis',
      'proStrategy',
      'applicationAngle',
      'shouldApply',
      'matchedStrengths',
      'cvGaps',
      'jobRedFlags',
      'companyConcerns',
      'hiddenDangers',
      'likelyApplicationProcess',
      'applicationStrategy',
      'applicationStrategyPlan',
      'tailoredOutreachMessage',
      'interviewPrep',
      'finalRecommendation',
      'deepDive',
      'analysisSource',
      'roleSiftMeta'
    ]
  ) then
    return false;
  end if;

  if payload ? 'scores'
    and coalesce(jsonb_typeof(payload->'scores'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'scores',
      array['cvFit', 'salaryRealism', 'contractClarity', 'scamRisk', 'careerValue', 'commuteFlexibility', 'roleExpectationClarity']
    )
  then
    return false;
  end if;

  if payload ? 'cvFitNotes'
    and coalesce(jsonb_typeof(payload->'cvFitNotes'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'cvFitNotes',
      array['matchedSkills', 'missingSkills', 'seniorityAssessment', 'applicationAdvice']
    )
  then
    return false;
  end if;

  if payload ? 'roleSiftMeta'
    and coalesce(jsonb_typeof(payload->'roleSiftMeta'), '') <> 'null'
    and not public.rolesift_jsonb_object_keys_are_subset(
      payload->'roleSiftMeta',
      array['scanType', 'creditsCharged', 'nominalCredits', 'upgradeApplied', 'upgradeFromScanType', 'upgradeFromScanResultId', 'upgradeCreditDiscount']
    )
  then
    return false;
  end if;

  return true;
end;
$$;

comment on function public.rolesift_scan_analysis_json_has_safe_shape(jsonb) is
  'Allows only the structured scan-analysis result shape in job_scans.analysis_json.';

create or replace function public.rolesift_jsonb_has_invalid_known_value_shape(payload jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  payload_type text;
  item record;
  element jsonb;
  known_keys text[] := array[
    'education_level',
    'degree_subject',
    'graduation_year',
    'education_summary',
    'experience_summary',
    'skills',
    'tools_platforms',
    'leadership_examples',
    'commercial_experience',
    'project_experience',
    'certifications',
    'seniority_level',
    'profile_completeness',
    'missing_cv_context',
    'missing_context',
    'extraction_warnings',
    'unsupported_fields_removed',
    'field_confidence',
    'target_roles',
    'target_industries',
    'target_locations',
    'work_authorisation_summary',
    'preferred_work_style',
    'role_preferences',
    'job_preferences',
    'cv_facts',
    'source',
    'profile_status',
    'preferences_completeness',
    'created_at',
    'updated_at',
    'profile_summary',
    'profile_summary_version',
    'profile_summary_source_hash',
    'profile_summary_updated_at',
    'profile_summary_source_updated_at',
    'graduate_scheme',
    'internship',
    'entry_level',
    'placement',
    'remote',
    'hybrid',
    'onsite',
    'availability',
    'start_availability_type',
    'earliest_start_date',
    'preferred_start_window',
    'graduation_or_course_end_date',
    'start_date_notes',
    'salary_expectation',
    'additional_preferences',
    'version',
    'educationBackground',
    'seniorityLevel',
    'targetRoles',
    'targetIndustries',
    'targetLocations',
    'workPreferences',
    'startDatePreferences',
    'keyExperience',
    'projectsCoursework',
    'skillsTools',
    'leadershipCommunity',
    'strongestEvidence',
    'knownGaps',
    'userConstraints',
    'profileCompleteness',
    'preferencesCompleteness',
    'profileStatus',
    'evidenceDetails',
    'roleTypes',
    'rightToWork',
    'startDate',
    'salaryExpectation',
    'availabilityType',
    'earliestAvailableStartDate',
    'preferredStartWindow',
    'graduationOrCourseEndDate',
    'notes',
    'educationSummary',
    'experienceEvidence',
    'projectEvidence',
    'commercialEvidence',
    'leadershipEvidence',
    'extractionCaveats',
    'scanType',
    'fitScore',
    'riskScore',
    'decision',
    'overallVerdict',
    'overallScore',
    'fitBand',
    'calibration',
    'hardBlockers',
    'strongRequirements',
    'trainableGaps',
    'niceToHaves',
    'transferableEvidence',
    'recruiterRealityCheck',
    'decisionVerdict',
    'decisionLabel',
    'starterDecisionLabel',
    'planBadge',
    'verdictExplanation',
    'recommendedNextStep',
    'upgradePrompt',
    'confidence',
    'confidenceLevel',
    'summary',
    'scores',
    'flags',
    'topReasons',
    'biggestBlocker',
    'summaryCautions',
    'briefTailoringPlan',
    'howToImproveFit',
    'startDateFit',
    'timeWorthiness',
    'estimatedTimeSaved',
    'graduateFitBreakdown',
    'screeningRisks',
    'cvEmphasis',
    'positiveSignals',
    'missingInformation',
    'questionsToAsk',
    'cvFitNotes',
    'cvEvidence',
    'missingRequirements',
    'transferableStrengths',
    'weaknessesToAddress',
    'cvPositioningBullets',
    'lockedPreviews',
    'plusAnalysis',
    'proStrategy',
    'applicationAngle',
    'shouldApply',
    'matchedStrengths',
    'cvGaps',
    'jobRedFlags',
    'companyConcerns',
    'hiddenDangers',
    'likelyApplicationProcess',
    'applicationStrategy',
    'applicationStrategyPlan',
    'tailoredOutreachMessage',
    'interviewPrep',
    'finalRecommendation',
    'deepDive',
    'analysisSource',
    'roleSiftMeta',
    'cvFit',
    'salaryRealism',
    'contractClarity',
    'scamRisk',
    'careerValue',
    'commuteFlexibility',
    'roleExpectationClarity',
    'matchedSkills',
    'missingSkills',
    'seniorityAssessment',
    'applicationAdvice',
    'creditsCharged',
    'nominalCredits',
    'upgradeApplied',
    'upgradeFromScanType',
    'upgradeFromScanResultId',
    'upgradeCreditDiscount',
    'status',
    'label',
    'riskLevel',
    'suggestedAction',
    'evidence',
    'profile',
    'job',
    'factor',
    'category',
    'recruiterImpact',
    'reasoning',
    'mitigation',
    'risk',
    'why_it_matters',
    'severity',
    'point',
    'reason',
    'title',
    'teaser',
    'recruiterRedFlags',
    'biggestRejectionRisk',
    'effortRecommendation',
    'applicationRoi',
    'roleStyleMatch',
    'whatToEmphasise',
    'level',
    'recommended_time_investment',
    'score',
    'tags',
    'hiddenRoleReality',
    'recruiterPriorities',
    'shortlistReasons',
    'rejectionReasons',
    'tailoringPriorityHeatmap',
    'mostImportantMissingCvLine',
    'positioningAngle',
    'cvBulletIdeas',
    'linkedinMessageAngle',
    'finalDecision',
    'area',
    'priority',
    'strategy_label',
    'strategy_title',
    'steps',
    'recruiter_questions',
    'expectationAudit',
    'careerValueRead',
    'riskReview',
    'compensationRisks',
    'interviewRisks',
    'negotiationQuestions',
    'effortWorthiness',
    'decisionSummary',
    'whatWouldChangeRecommendation',
    'positioningStrategy',
    'doNotEmphasise',
    'granularScores'
  ];
  text_scalar_keys text[] := array[
    'education_level',
    'degree_subject',
    'graduation_year',
    'seniority_level',
    'profile_completeness',
    'work_authorisation_summary',
    'availability',
    'start_availability_type',
    'earliest_start_date',
    'preferred_start_window',
    'graduation_or_course_end_date',
    'start_date_notes',
    'salary_expectation',
    'additional_preferences',
    'source',
    'profile_status',
    'preferences_completeness',
    'created_at',
    'updated_at',
    'profile_summary_version',
    'profile_summary_source_hash',
    'profile_summary_updated_at',
    'profile_summary_source_updated_at',
    'version',
    'educationBackground',
    'seniorityLevel',
    'rightToWork',
    'startDate',
    'salaryExpectation',
    'availabilityType',
    'earliestAvailableStartDate',
    'preferredStartWindow',
    'graduationOrCourseEndDate',
    'notes',
    'profileCompleteness',
    'preferencesCompleteness',
    'profileStatus',
    'scanType',
    'decision',
    'overallVerdict',
    'fitBand',
    'decisionVerdict',
    'decisionLabel',
    'starterDecisionLabel',
    'planBadge',
    'verdictExplanation',
    'recommendedNextStep',
    'upgradePrompt',
    'confidence',
    'confidenceLevel',
    'summary',
    'biggestBlocker',
    'timeWorthiness',
    'estimatedTimeSaved',
    'applicationAngle',
    'tailoredOutreachMessage',
    'finalRecommendation',
    'analysisSource',
    'seniorityAssessment',
    'applicationAdvice',
    'status',
    'label',
    'riskLevel',
    'suggestedAction',
    'factor',
    'category',
    'recruiterImpact',
    'reasoning',
    'mitigation',
    'risk',
    'severity',
    'graduate_scheme',
    'internship',
    'entry_level',
    'placement',
    'remote',
    'hybrid',
    'onsite',
    'fitScore',
    'riskScore',
    'overallScore',
    'cvFit',
    'salaryRealism',
    'contractClarity',
    'scamRisk',
    'careerValue',
    'commuteFlexibility',
    'roleExpectationClarity',
    'creditsCharged',
    'nominalCredits',
    'upgradeApplied',
    'upgradeCreditDiscount',
    'score',
    'point',
    'reason'
  ];
  text_array_keys text[] := array[
    'education_summary',
    'experience_summary',
    'skills',
    'tools_platforms',
    'leadership_examples',
    'commercial_experience',
    'project_experience',
    'certifications',
    'missing_cv_context',
    'missing_context',
    'extraction_warnings',
    'unsupported_fields_removed',
    'target_roles',
    'target_industries',
    'target_locations',
    'targetRoles',
    'targetIndustries',
    'targetLocations',
    'roleTypes',
    'keyExperience',
    'projectsCoursework',
    'skillsTools',
    'leadershipCommunity',
    'strongestEvidence',
    'knownGaps',
    'userConstraints',
    'educationSummary',
    'experienceEvidence',
    'projectEvidence',
    'commercialEvidence',
    'leadershipEvidence',
    'extractionCaveats',
    'hardBlockers',
    'strongRequirements',
    'trainableGaps',
    'niceToHaves',
    'transferableEvidence',
    'flags',
    'topReasons',
    'summaryCautions',
    'briefTailoringPlan',
    'howToImproveFit',
    'positiveSignals',
    'missingInformation',
    'questionsToAsk',
    'matchedSkills',
    'missingSkills',
    'cvEvidence',
    'missingRequirements',
    'transferableStrengths',
    'weaknessesToAddress',
    'cvPositioningBullets',
    'matchedStrengths',
    'cvGaps',
    'jobRedFlags',
    'companyConcerns',
    'hiddenDangers',
    'likelyApplicationProcess',
    'applicationStrategy',
    'interviewPrep'
  ];
  array_text_chars integer;
  element_text text;
begin
  if payload is null then
    return false;
  end if;

  payload_type := jsonb_typeof(payload);

  if payload_type = 'object' then
    for item in select key, value from jsonb_each(payload)
    loop
      if item.key <> all(known_keys) then
        return true;
      end if;

      if item.key = 'field_confidence' then
        if not public.rolesift_field_confidence_has_safe_shape(item.value) then
          return true;
        end if;
        continue;
      end if;

      if item.key = 'granularScores' then
        if coalesce(jsonb_typeof(item.value), '') = 'null' then
          continue;
        end if;

        if coalesce(jsonb_typeof(item.value), '') <> 'object' then
          return true;
        end if;

        for element in select value from jsonb_each(item.value)
        loop
          if coalesce(jsonb_typeof(element), '') not in ('number', 'null') then
            return true;
          end if;
        end loop;

        continue;
      end if;

      if item.key = any(text_scalar_keys)
        and coalesce(jsonb_typeof(item.value), '') not in ('string', 'number', 'boolean', 'null')
      then
        return true;
      end if;

      if item.key = any(text_array_keys) then
        if coalesce(jsonb_typeof(item.value), '') = 'null' then
          continue;
        end if;

        if jsonb_typeof(item.value) <> 'array' or jsonb_array_length(item.value) > 20 then
          return true;
        end if;

        array_text_chars := 0;
        for element in select value from jsonb_array_elements(item.value)
        loop
          if coalesce(jsonb_typeof(element), '') not in ('string', 'number', 'boolean', 'null') then
            return true;
          end if;

          element_text := element #>> '{}';
          array_text_chars := array_text_chars + length(coalesce(element_text, ''));
          if length(coalesce(element_text, '')) > 300 or array_text_chars > 2400 then
            return true;
          end if;
        end loop;
      end if;

      if public.rolesift_jsonb_has_invalid_known_value_shape(item.value) then
        return true;
      end if;
    end loop;

    return false;
  end if;

  if payload_type = 'array' then
    if jsonb_array_length(payload) > 40 then
      return true;
    end if;

    for element in select value from jsonb_array_elements(payload)
    loop
      if public.rolesift_jsonb_has_invalid_known_value_shape(element) then
        return true;
      end if;
    end loop;
  end if;

  return false;
end;
$$;

comment on function public.rolesift_jsonb_has_invalid_known_value_shape(jsonb) is
  'Rejects nested document containers under known scalar/string-array fields used by scan and profile JSON.';

alter table public.job_scans
  drop constraint if exists job_scans_encrypted_job_description_envelope;

alter table public.job_scans
  add constraint job_scans_encrypted_job_description_envelope
  check (
    encrypted_job_description is not null
    and public.is_rolesift_encrypted_payload_envelope(encrypted_job_description)
  ) not valid;

comment on constraint job_scans_encrypted_job_description_envelope on public.job_scans is
  'Blocks new plaintext or malformed encrypted_job_description payloads while preserving existing legacy rows until separately reviewed.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_no_raw_payload_keys;

alter table public.job_scans
  add constraint job_scans_analysis_json_no_raw_payload_keys
  check (
    analysis_json is null
    or not public.rolesift_jsonb_has_forbidden_raw_payload_key(analysis_json)
  ) not valid;

comment on constraint job_scans_analysis_json_no_raw_payload_keys on public.job_scans is
  'Prevents scan analysis JSON from becoming an accidental raw CV/resume payload store.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_safe_shape_check;

alter table public.job_scans
  add constraint job_scans_analysis_json_safe_shape_check
  check (
    analysis_json is null
    or public.rolesift_scan_analysis_json_has_safe_shape(analysis_json)
  ) not valid;

comment on constraint job_scans_analysis_json_safe_shape_check on public.job_scans is
  'Requires job_scans.analysis_json to use the structured scan-analysis shape rather than arbitrary document containers.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_known_value_shape_check;

alter table public.job_scans
  add constraint job_scans_analysis_json_known_value_shape_check
  check (
    analysis_json is null
    or not public.rolesift_jsonb_has_invalid_known_value_shape(analysis_json)
  ) not valid;

comment on constraint job_scans_analysis_json_known_value_shape_check on public.job_scans is
  'Rejects nested raw-text chunk containers under known scan-analysis scalar or string-array fields.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_size_check;

alter table public.job_scans
  add constraint job_scans_analysis_json_size_check
  check (
    analysis_json is null
    or length(analysis_json::text) <= 60000
  ) not valid;

comment on constraint job_scans_analysis_json_size_check on public.job_scans is
  'Keeps scan analysis JSON bounded so it cannot be used as a raw job/CV document store.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_string_value_length_check;

alter table public.job_scans
  add constraint job_scans_analysis_json_string_value_length_check
  check (
    analysis_json is null
    or not public.rolesift_jsonb_has_oversized_string_value(analysis_json, 1200)
  ) not valid;

comment on constraint job_scans_analysis_json_string_value_length_check on public.job_scans is
  'Blocks oversized scan analysis JSON string values that could hide raw job descriptions or raw CV text under otherwise allowed keys.';

alter table public.job_scans
  drop constraint if exists job_scans_analysis_json_total_string_length_check;

alter table public.job_scans
  add constraint job_scans_analysis_json_total_string_length_check
  check (
    analysis_json is null
    or public.rolesift_jsonb_total_string_length(analysis_json) <= 12000
  ) not valid;

comment on constraint job_scans_analysis_json_total_string_length_check on public.job_scans is
  'Applies a whole-payload text budget so scan analysis JSON cannot store raw job/CV documents split across fields.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_no_raw_cv_keys;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_no_raw_cv_keys
  check (
    jsonb_typeof(profile_json) = 'object'
    and not public.rolesift_jsonb_has_forbidden_raw_payload_key(profile_json)
  ) not valid;

comment on constraint job_fit_profiles_profile_json_no_raw_cv_keys on public.job_fit_profiles is
  'Allows reviewed structured profile fields such as cv_facts, but blocks raw CV/resume payload keys anywhere in profile_json.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_safe_shape_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_safe_shape_check
  check (public.rolesift_job_fit_profile_has_safe_shape(profile_json)) not valid;

comment on constraint job_fit_profiles_profile_json_safe_shape_check on public.job_fit_profiles is
  'Rejects unknown profile_json keys so raw CV text cannot be hidden in arbitrary JSON containers.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_known_value_shape_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_known_value_shape_check
  check (not public.rolesift_jsonb_has_invalid_known_value_shape(profile_json)) not valid;

comment on constraint job_fit_profiles_profile_json_known_value_shape_check on public.job_fit_profiles is
  'Rejects nested raw-text chunk containers under known structured profile fields.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_size_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_size_check
  check (length(profile_json::text) <= 30000) not valid;

comment on constraint job_fit_profiles_profile_json_size_check on public.job_fit_profiles is
  'Keeps structured job-fit profiles bounded so the table cannot be used as a raw CV document store.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_string_value_length_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_string_value_length_check
  check (
    not public.rolesift_jsonb_has_oversized_string_value(profile_json, 800)
  ) not valid;

comment on constraint job_fit_profiles_profile_json_string_value_length_check on public.job_fit_profiles is
  'Allows compact structured cv_facts and job_preferences while blocking raw CV/resume text hidden in long profile_json string values.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_json_total_string_length_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_json_total_string_length_check
  check (public.rolesift_jsonb_total_string_length(profile_json) <= 7000) not valid;

comment on constraint job_fit_profiles_profile_json_total_string_length_check on public.job_fit_profiles is
  'Applies a whole-profile text budget so raw CV text cannot be split across structured profile fields.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_summary_no_raw_cv_keys;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_summary_no_raw_cv_keys
  check (
    profile_summary is null
    or (
      jsonb_typeof(profile_summary) = 'object'
      and not public.rolesift_jsonb_has_forbidden_raw_payload_key(profile_summary)
      and length(profile_summary::text) <= 16000
    )
  ) not valid;

comment on constraint job_fit_profiles_profile_summary_no_raw_cv_keys on public.job_fit_profiles is
  'Ensures compact profile summaries stay structured and do not carry raw CV/resume payload fields.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_summary_safe_shape_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_summary_safe_shape_check
  check (
    profile_summary is null
    or public.rolesift_compact_profile_summary_has_safe_shape(profile_summary)
  ) not valid;

comment on constraint job_fit_profiles_profile_summary_safe_shape_check on public.job_fit_profiles is
  'Rejects unknown compact summary keys so raw CV text cannot be hidden in arbitrary profile_summary containers.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_summary_known_value_shape_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_summary_known_value_shape_check
  check (
    profile_summary is null
    or not public.rolesift_jsonb_has_invalid_known_value_shape(profile_summary)
  ) not valid;

comment on constraint job_fit_profiles_profile_summary_known_value_shape_check on public.job_fit_profiles is
  'Rejects nested raw-text chunk containers under known compact summary fields.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_summary_string_value_length_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_summary_string_value_length_check
  check (
    profile_summary is null
    or not public.rolesift_jsonb_has_oversized_string_value(profile_summary, 800)
  ) not valid;

comment on constraint job_fit_profiles_profile_summary_string_value_length_check on public.job_fit_profiles is
  'Keeps compact profile summary string values short enough to avoid storing raw CV/resume text.';

alter table public.job_fit_profiles
  drop constraint if exists job_fit_profiles_profile_summary_total_string_length_check;

alter table public.job_fit_profiles
  add constraint job_fit_profiles_profile_summary_total_string_length_check
  check (
    profile_summary is null
    or public.rolesift_jsonb_total_string_length(profile_summary) <= 5000
  ) not valid;

comment on constraint job_fit_profiles_profile_summary_total_string_length_check on public.job_fit_profiles is
  'Applies a whole-summary text budget so raw CV text cannot be split across compact summary fields.';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.job_fit_profiles'::regclass
      and conname = 'job_fit_profiles_no_raw_cv_check'
  ) then
    alter table public.job_fit_profiles
      add constraint job_fit_profiles_no_raw_cv_check
      check (raw_cv_stored is false) not valid;
  end if;
end;
$$;

comment on constraint job_fit_profiles_no_raw_cv_check on public.job_fit_profiles is
  'raw_cv_stored must remain false; raw CV text/files are not stored in job_fit_profiles.';
