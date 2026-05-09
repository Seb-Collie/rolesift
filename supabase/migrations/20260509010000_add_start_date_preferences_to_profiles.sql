-- Add nullable start-date preference fields for profile setup and account editing.
-- Existing users are unaffected because every column is optional unless the
-- user explicitly chooses "specific_date".

alter table public.profiles
  add column if not exists start_availability_type text,
  add column if not exists earliest_start_date date,
  add column if not exists preferred_start_window text,
  add column if not exists graduation_or_course_end_date date,
  add column if not exists start_date_notes text;

alter table public.profiles
  drop constraint if exists profiles_start_availability_type_check,
  add constraint profiles_start_availability_type_check
    check (
      start_availability_type is null
      or start_availability_type in (
        'available_immediately',
        'specific_date',
        'after_graduation',
        'flexible',
        'not_sure'
      )
    );

alter table public.profiles
  drop constraint if exists profiles_preferred_start_window_check,
  add constraint profiles_preferred_start_window_check
    check (
      preferred_start_window is null
      or preferred_start_window in (
        'immediately',
        'within_1_month',
        '1_3_months',
        '3_6_months',
        '6_plus_months',
        'graduate_scheme_intake',
        'flexible'
      )
    );

alter table public.profiles
  drop constraint if exists profiles_start_date_notes_length_check,
  add constraint profiles_start_date_notes_length_check
    check (start_date_notes is null or char_length(start_date_notes) <= 500);

alter table public.profiles
  drop constraint if exists profiles_specific_start_date_requires_date_check,
  add constraint profiles_specific_start_date_requires_date_check
    check (start_availability_type is distinct from 'specific_date' or earliest_start_date is not null);

grant insert (
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;

grant update (
  start_availability_type,
  earliest_start_date,
  preferred_start_window,
  graduation_or_course_end_date,
  start_date_notes
) on public.profiles to authenticated;

grant all on public.profiles to service_role;

comment on column public.profiles.start_availability_type is
  'User-stated availability category used for RoleSift start-date fit checks.';
comment on column public.profiles.earliest_start_date is
  'Earliest date the user says they can start when a specific date is known.';
comment on column public.profiles.preferred_start_window is
  'User-stated preferred start window for matching and scan context.';
comment on column public.profiles.graduation_or_course_end_date is
  'Optional graduation or course end date used to interpret after-graduation availability.';
comment on column public.profiles.start_date_notes is
  'Short user note about notice periods, exams, part-time starts, or other start-date constraints.';
