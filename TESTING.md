# Testing RoleSift

The current public test entry points are the [local setup guide](docs/development/local-setup.md) and [verification evidence](docs/testing/verification.md). Start with the credential-free fixture workflow before connecting external services.

The repository includes JavaScript syntax and regression checks, API smoke checks, extension package validation and reproducibility checks, and disposable PostgreSQL migration, credit-ledger and access-control tests. [package.json](package.json) lists the commands; [credit ledger invariants](docs/credit-ledger-invariants.md) explains the accounting properties they should preserve.

For user-facing review, use synthetic job and profile data to check:

- Profile processing consent, fact review, storage consent and deletion.
- Manual job-description entry, analysis presentation and clear failure states.
- Scan costs and allowance updates, duplicate requests and failed-operation refunds.
- Desktop and mobile layouts, keyboard access and readable errors.
- Extension packaging and the intended backend before installation.

Real authentication delivery, provider output quality, hosted database access and billing lifecycle behaviour require separate acceptance in an explicitly isolated environment. Fixture results do not establish production readiness or customer traction. Never use personal CVs, production accounts or live payment credentials for routine repository checks.

Historical release reports and internal validation plans were removed from the current documentation tree; see the [archive policy](docs/archive/README.md).
