# Data-use disclosure checklist

Dashboard-ready wording for every permission, host, remote-code, data-category, processor, and Limited Use field is in `permission-explanations.md`.

- [x] Source notice discloses authentication/session information used to access the user's RoleSift account.
- [x] Source notice and pre-scan disclosure cover job text, metadata, optional URL, and saved profile evidence sent after a user starts a scan.
- [x] Source notice discloses saved structured profile/preferences used for Profile Match and Application Strategy.
- [x] Source notice states that raw CV files/text are not retained after extraction; only the reviewed structured profile is saved after confirmation.
- [x] Source notice states that scan/profile AI processing occurs server-side; no provider key or direct provider request exists in the extension.
- [x] Source notice states that RoleSift does not sell user data or use it for advertising.
- [ ] Verify Store form answers against the current privacy policy and actual production processors.
- [x] Automated data-minimisation and security tests confirm raw job/CV/profile text, secrets, and payment data do not enter analytics or operational logs.
- [x] Source deletion/export wording matches the durable deletion implementation.
- [ ] Confirm the deployed notice and Store form reproduce these source disclosures before publication.
