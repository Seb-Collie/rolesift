# Security and privacy boundaries

RoleSift processes personal profile information and makes paid provider requests.
Security depends on the combination of user authentication, resource ownership,
database policies, server-side credentials, consent, bounded inputs and correct
accounting. These mechanisms address different boundaries.

The intended data model keeps reviewed structured profile facts and derived
results rather than raw CV documents. Processing may send source text to the AI
provider after confirmation. This is data minimization, not a claim that all data
stays on the device. See the [architecture](../architecture/overview.md) and the
live [privacy notice](https://rolesift.com/site/privacy.html).

## Public repository review

A defensive review on 4 December 2026 covered accessible published branches, PR
refs and tags: 240 reachable commits, 3,836 blobs and OCR of 266 historical image
versions. Automated secret scanning and manual classification found no confirmed
credential exposure. Alerts classified as placeholders or public extension keys
were not treated as leaked secrets.

This is a bounded review, not a security certification. Unknown secret formats,
unavailable history, external services and production access policies remain
outside that conclusion. Historical personal and operational details still exist
in published history and some source files. Removing obsolete evidence from a new
revision does not erase prior commits. No history rewrite or credential rotation
was performed as part of this documentation work.

Existing prompt and scoring implementation is visible in this public repository.
Public visibility is not a licence grant; no licence has been introduced by this
portfolio update.

## Development practice

- Keep private credentials in environment configuration, never browser code,
  fixtures, screenshots, issue bodies or Git.
- Use fictitious data and isolated services for tests. Avoid raw profile/job text
  in logs and analytics.
- Treat public Supabase configuration differently from privileged service keys.
- Verify authorization in privileged server routes as well as database policies.
- Verify billing through signed events and reconciliation, not browser redirects.
- Treat local, sandbox, hosted preview and production evidence separately.

This branch does not change authorization or production configuration. In
particular, candidate-only administration hardening must not be assumed to exist
on main. Report suspected vulnerabilities privately to the repository owner;
do not put credentials or personal evidence in public issues.
