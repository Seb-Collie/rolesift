# Documentation archive policy

The public documentation focuses on the current source, product purpose and clearly bounded verification evidence. Older implementation prompts, dated audits, superseded launch plans, internal operating notes and raw browser/test artifacts have been removed from the current tree. They are not current release certifications.

The historical record remains recoverable in Git history. Copies of the removed material and a checksum inventory were also preserved in a private local archive before curation. This change does not rewrite history or remove application source, database migrations, test scripts or release tooling.

Raw QA output belongs outside the published repository. The ignored `dogfood-output/` and `artifacts/` directories are for local work; do not force-add credentials, account details, private infrastructure data or unsanitised screenshots. Publish only reviewed, synthetic examples and concise evidence with explicit limits.

Start with the [architecture](../architecture/overview.md), [local setup](../development/local-setup.md), [product status](../product/status.md) and [verification notes](../testing/verification.md).
