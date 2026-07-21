# Emergency rollback procedure

Chrome Web Store versions cannot be downgraded. Recovery therefore requires a known-good source boundary packaged with a version higher than the faulty public version.

1. Pause acquisition/checkout using the approved configuration control if user harm is possible.
2. Select the last accepted source boundary and apply only the smallest reviewed compatibility fix required for the current production schema/API.
3. Increase the manifest/package version above every version already submitted to the Store.
4. Rebuild on Node 22, run the complete preflight, package validation, reproducibility check, and targeted regression for the incident.
5. Record the new SHA/inventory and obtain explicit upload authorization.
6. Submit through the existing public item and use the fastest review/rollout option available to the account.
7. Do not restore old server code blindly after `20260720200000_broker_user_writes_and_delete_account.sql`; it depends on direct writes that the migration revokes.
