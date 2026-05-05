# RoleCheck Pre-Testing Preparation Plan

This plan covers what needs to be completed before the first university/course-based MVP test.

The intended testing stage is:

- Speak to a university course leader first.
- Recruit a small group of student testers.
- Share RoleCheck with around 20-30 students.
- Measure whether students change their application decision after using the scanner.

The goal is not to prove the business is already right. The goal is to learn whether the core product promise is strong enough:

> Know if a grad job is worth applying to before you spend 45 minutes on it.

## 1. Define The Test Clearly

Before speaking to anyone, write down the exact validation question.

Primary question:

- Do students change their application decision after using RoleCheck?

Secondary questions:

- Do students trust the result?
- Do they find the result useful?
- Do they scan more than one job?
- Does it feel better than asking ChatGPT manually?
- Would they pay during application season?

Do not present this as a finished product. Present it as a private student beta.

Success for this stage means useful evidence, not perfect metrics.

## 2. Confirm The MVP Scope

Before testing, freeze the product scope.

Must be included:

- Login/account flow.
- Job scan flow.
- High Potential / Needs Review / Low Potential verdict.
- Top 3 reasons.
- Biggest blocker.
- How to improve fit.
- Graduate fit breakdown.
- Estimated time saved.
- Confidence level.
- Before-scan decision question.
- After-result decision question.
- Feedback questions.
- Privacy warning near CV/profile input.
- Export/delete controls where already implemented.

Do not add before testing:

- Job tracker.
- Cover letter generator.
- Auto-apply.
- Complex dashboard.
- Referral system.
- More pricing experiments.
- More extension features unless current scan flow is broken.

## 3. Apply Required Database Migrations

Before testing with real students, confirm these Supabase migrations have been applied:

- `scan_results`
- `scan_credit_events`
- `scan_validation_events`
- profile/settings preferences migration if not already applied
- privacy/export/delete related migrations if required by current code

Required validation table:

- `supabase/migrations/20260504000000_create_scan_validation_events.sql`

This table is needed to store:

- decision before scan
- decision after result
- usefulness score
- trust score
- scan-again intent
- willingness-to-pay answer
- ChatGPT comparison
- short feedback comments

It should not store:

- raw CV text
- raw job description text
- passwords
- secrets
- payment card data

## 4. Verify Environment And Deployment

Before asking anyone to test, verify local and deployed environments.

Local checks:

```bash
npm run check
npm run build:vercel
npm run smoke
```

Deployed checks:

- `/site/index.html` loads.
- `/site/privacy-policy.html` loads.
- `/site/terms.html` loads if present.
- `/site/contact.html` loads.
- `/site/security.html` or `/site/trust-security.html` loads.
- `/api/account-status` returns 401 when logged out.
- `/api/account-status` returns real plan/credit data when logged in.
- `/api/analyze-job` requires auth.
- `/api/analyze-job` does not deduct credits on failed scans.
- duplicate cached scan returns no extra charge.

Vercel environment variables to verify by name only:

- `APP_BASE_URL`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ROLECHECK_USE_OPENAI`
- `OPENAI_API_KEY`
- `OPENAI_MODEL`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_STARTER_PRICE_ID`
- `STRIPE_PRO_PRICE_ID`
- `STRIPE_SPRINT_PRICE_ID`

Do not print or share their values.

## 5. Verify The Core Scan Flow

Run the full flow yourself before involving a course leader.

Checklist:

- Log in as a normal test user.
- Confirm email if required.
- Paste or select a job description.
- Answer: "Before seeing the result, would you apply?"
- Run a Quick scan.
- Confirm result shows High Potential / Needs Review / Low Potential.
- Confirm result includes useful, specific student-focused reasoning.
- Submit after-result decision.
- Submit feedback.
- Confirm dashboard validation metrics update.
- Repeat the same scan and confirm cache prevents duplicate charge.
- Try a low-potential role and confirm the main blocker feels justified.
- Try a high-potential role and confirm the positive signal feels justified.
- Try a needs-review role and confirm the blocker/improvement advice is useful.

If the first scan does not feel useful, do not recruit students yet.

## 6. Prepare The Student Tester Flow

The tester flow should take less than 10 minutes for the first useful result.

Recommended first-use flow:

1. Open RoleCheck.
2. Create account or log in.
3. Read short beta/privacy warning.
4. Paste a job description.
5. Optionally paste a redacted CV/profile summary.
6. Answer before-scan decision.
7. Run scan.
8. Read High Potential / Needs Review / Low Potential result.
9. Answer after-result decision.
10. Submit feedback.
11. Optionally scan another job.

Tester instructions should say:

- Use a real graduate job, internship, or entry-level role you are considering.
- Use a redacted CV or short profile summary.
- Do not paste sensitive personal information.
- The result is a decision aid, not careers advice or a guarantee.
- The most important feedback is whether it changed what you would do next.

## 7. Prepare Privacy And Trust Materials

Before sharing with students, make sure the public site has working links to:

- Privacy Policy
- Terms
- Contact/Support
- Trust and Security
- Refund/Cancellation if payment pages are visible
- Cookie Policy if present

The privacy copy must clearly say:

- Supabase handles authentication/database.
- Vercel hosts the site/backend functions.
- Stripe handles payments/subscriptions.
- OpenAI may process job/CV/profile text server-side for scan analysis.
- Users should avoid sensitive personal information.
- Users can export/delete supported account data.
- Raw CV storage is not production-ready unless explicit consent/export/deletion controls are in place.

Before the test, check there are no public prototype/test credentials on the site.

## 8. Prepare University Conversation

Speak to the course leader before sending the app broadly if you want course-level support.

Position it as:

- a student-built private beta
- an entrepreneurship/product validation project
- a feedback request
- a limited test with voluntary student participation

Do not position it as:

- a finished university-approved product
- official careers advice
- guaranteed job guidance
- a replacement for the careers service

Important IP/ownership caution:

- University IP policies differ.
- Check your university's student IP policy before formally involving staff, university branding, course resources, or university-funded support.
- Avoid implying the university owns, endorses, or sponsors RoleCheck unless that is formally agreed.

## 9. Course Leader Message Draft

Subject: Quick feedback request for student job-application tool

Hi [Name],

I am building a small private beta of RoleCheck, a student-focused job-fit scanner for graduate jobs and internships.

The idea is simple: students often spend 30-90 minutes applying to roles that may not be worth their time. RoleCheck scans a job description against a student's profile and gives a High Potential / Needs Review / Low Potential verdict, with reasons and the biggest blocker.

I would like to test whether students actually find this useful before building further. The key question is whether the result changes or clarifies their application decision.

Would you be open to me asking a small number of students on the course to try it and complete a short feedback form? I would make clear that it is a private beta, not official careers advice, and that students should not paste sensitive personal information.

I am also checking the university's student IP and project guidance before using any formal university resources or branding.

Thanks,
[Your Name]

## 10. Student Tester Message Draft

Subject: Test a student job-scan tool?

Hi,

I am testing RoleCheck, a student-focused tool that helps you decide whether a grad job, internship, or entry-level role is worth applying to before you spend 45 minutes on it.

You paste a job description, optionally add a redacted CV/profile summary, and get a High Potential / Needs Review / Low Potential verdict with reasons.

The test should take around 10 minutes. The main thing I want to know is whether it changes or clarifies your application decision.

Please do not paste sensitive information such as national insurance numbers, passport details, home address, bank details, medical information, or anything you would not want processed by an AI system.

If you are interested, here is the link:

[RoleCheck private beta link]

Thanks,
[Your Name]

## 11. Prepare Feedback Questions

The app now captures the core feedback, but keep a backup external form as well.

Suggested external feedback form:

1. What year/course are you in?
2. What kind of role did you scan?
3. Before seeing the result, would you have applied?
4. What verdict did RoleCheck give?
5. After seeing the result, what will you do?
6. Did the result change or clarify your decision?
7. How useful was it? 1-10
8. How much did you trust it? 1-10
9. What was the most useful part?
10. What felt wrong, vague, or missing?
11. Was this better than asking ChatGPT manually?
12. Would you scan another job?
13. Would you pay GBP 4.99 during application season?
14. What would make this a must-use tool?

Do not collect:

- full CV files
- phone numbers unless necessary
- addresses
- national insurance numbers
- passport details
- banking details
- medical information
- unnecessary demographic data

## 12. Decide The Test Group

Target tester group:

- 20-30 students.
- Preferably final-year students, master's students, internship applicants, or graduate scheme applicants.
- Ideally people actively applying now or soon.

Avoid a mixed audience that is too broad.

Good first segments:

- students actively applying for graduate schemes
- final-year business/management students
- MSc students applying to analyst/consulting/product/tech roles
- students who have already applied to several jobs and feel application fatigue

## 13. Pre-Test Go / No-Go Checklist

Go only if:

- Site loads without dangerous-site warning.
- Google Search Console verification and review are handled or in progress.
- Privacy/contact/security pages are live.
- Login works.
- Email confirmation works or is clearly explained.
- Scan flow works.
- Credits do not deduct on failed scans.
- Duplicate cached scans do not deduct again.
- Feedback saves.
- Dashboard validation metrics are visible.
- Extension can connect to backend.
- No secrets are exposed client-side.
- No public test credentials are visible.
- You have a short tester instruction message ready.
- You have checked university IP/policy basics.

No-go if:

- scan result feels generic
- feedback does not save
- auth is confusing
- users see scary browser warnings
- privacy/legal pages 404
- extension cannot connect
- OpenAI timeouts are frequent
- raw CV text is logged or unnecessarily stored

## 14. What To Measure During Testing

Primary metric:

- Percentage of completed scans where the student changes or clarifies their decision.

Important secondary metrics:

- scan completion rate
- average usefulness score
- average trust score
- percentage who scan more than one job
- percentage who say they would scan another job
- percentage who say yes/maybe to paying during application season
- percentage who say it is better than ChatGPT manually
- number of Low Potential verdicts
- estimated hours saved

Qualitative evidence to look for:

- "This saved me applying."
- "I would have applied, but now I see the blocker."
- "This told me what to fix before applying."
- "This is faster than asking ChatGPT."
- "I would use this during graduate scheme season."

Warning signs:

- "This is generic."
- "I do not trust the verdict."
- "ChatGPT can do this."
- "I would not pay for this."
- "It did not change anything."

## 15. Testing Stage Plan

Suggested sequence:

1. Internal self-test with 5-10 jobs.
2. One trusted friend/student test.
3. Fix only obvious blockers.
4. Speak to course leader.
5. Recruit 5 early testers.
6. Review results.
7. Recruit remaining 15-25 testers.
8. Review metrics and comments.
9. Decide whether to continue, narrow, pivot, or pause.

Do not invite all 30 students before the first 5 have completed a scan.

## 16. Minimum Evidence To Continue Building

Continue if:

- 20+ students complete at least one scan.
- 60%+ usefulness score is 7/10 or higher.
- 50%+ trust score is 7/10 or higher.
- 30%+ say the result changed or clarified their decision.
- 40%+ say they would scan another job.
- several users say it saved time or helped them avoid a weak application.

Pause or pivot if:

- users do not complete scans
- users do not trust the result
- users say ChatGPT is just as good
- users do not scan more than once
- no one would pay or recommend it
- the strongest requested feature is unrelated to job-fit triage

## 17. Final Pre-Testing Action List

Complete these in order:

1. Apply the `scan_validation_events` migration.
2. Verify deployed legal/trust/contact pages.
3. Verify auth and email confirmation.
4. Verify scan flow and feedback persistence.
5. Verify dashboard validation metrics.
6. Verify extension connection.
7. Prepare course leader message.
8. Prepare student tester message.
9. Prepare backup feedback form.
10. Check university IP/student project policy.
11. Recruit 3-5 initial testers.
12. Only then recruit the wider 20-30 student group.
