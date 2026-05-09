# Start Date Preferences Test Plan

## What changed

RoleSift now stores optional start date preferences on `public.profiles` and in the saved structured job-fit profile used by Profile Match and Application Strategy scans.

Fields:
- `start_availability_type`
- `earliest_start_date`
- `preferred_start_window`
- `graduation_or_course_end_date`
- `start_date_notes`

## Database

Apply migration:

```bash
supabase db push
```

or run:

```sql
supabase/migrations/20260509010000_add_start_date_preferences_to_profiles.sql
```

The migration is nullable for existing users and keeps billing/credit fields protected by column-level grants.

## Manual QA

1. Open `/site/setup.html` signed in.
2. Go to step 3, choose `Available immediately`, save, and confirm setup completes.
3. Choose `Available from a specific date` without a date and confirm the UI blocks save.
4. Add a valid earliest date and confirm save succeeds.
5. Add notes longer than 500 characters and confirm the browser/API rejects or trims before save.
6. Open `/site/settings.html` and confirm saved start date values load and can be edited.
7. Confirm an older user profile with none of the new fields still loads.
8. Run a Profile Match or Application Strategy scan with a listing that mentions an immediate start.
9. Confirm the result includes `startDateFit` and a `Start date fit` Graduate Fit Breakdown card.
10. Run a scan on a listing with no start date and confirm the result says start date fit is unknown.

## API checks

- `POST /api/profile-settings` with `start_availability_type: "specific_date"` and no `earliest_start_date` should return `400`.
- Invalid date strings should return `400`.
- `start_date_notes` over 500 characters should return `413`.
- `POST /api/analyze-job` should not accept user-supplied plan/credit fields for this feature; start preferences only come through profile/settings context.

## Privacy notes

Start date preferences are personal profile data. Avoid logging values, and do not include blank notes in prompts.
