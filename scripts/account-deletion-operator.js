#!/usr/bin/env node

try {
  require("dotenv").config({ path: ".env.local", override: false });
} catch {
  // Environment variables may be supplied directly by the operator.
}

const {
  createDeletionStore,
  inspectAccountDeletion,
  processAccountDeletion
} = require("../api/account-deletion");

main().catch((error) => {
  console.error(JSON.stringify({
    ok: false,
    error: safeCode(error),
    message: safeMessage(error)
  }));
  process.exitCode = 1;
});

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.requestId) return usage(1);

  if (!args.apply) {
    const request = await inspectAccountDeletion(args.requestId);
    if (!request) throw operatorError("ACCOUNT_DELETION_REQUEST_NOT_FOUND", "No deletion request matched that ID.");
    console.log(JSON.stringify(operatorView(request), null, args.json ? 0 : 2));
    return;
  }

  if (args.confirm !== args.requestId) {
    throw operatorError(
      "ACCOUNT_DELETION_CONFIRMATION_REQUIRED",
      "Apply mode requires --confirm with the exact request ID."
    );
  }
  if (isLiveStripeKey() && args.liveConfirmation !== `RETRY-${args.requestId}`) {
    throw operatorError(
      "LIVE_ACCOUNT_DELETION_CONFIRMATION_REQUIRED",
      "Live Stripe retry requires --confirm-live RETRY-<request-id>."
    );
  }

  const store = createDeletionStore();
  const current = await store.inspect(args.requestId);
  if (!current) throw operatorError("ACCOUNT_DELETION_REQUEST_NOT_FOUND", "No deletion request matched that ID.");
  if (["retryable_failure", "manual_review_required"].includes(current.state)) {
    await store.resume(args.requestId);
  }
  const result = await processAccountDeletion(args.requestId, {
    store,
    workerId: `operator-${Date.now()}`
  });
  console.log(JSON.stringify({ ok: result.completed === true, ...result }, null, args.json ? 0 : 2));
  if (!result.completed) process.exitCode = 2;
}

function parseArgs(argv) {
  const result = { apply: false, json: false, requestId: "", confirm: "", liveConfirmation: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") result.apply = true;
    else if (arg === "--json") result.json = true;
    else if (arg === "--request-id") result.requestId = cleanUuid(argv[++index]);
    else if (arg === "--confirm") result.confirm = cleanUuid(argv[++index]);
    else if (arg === "--confirm-live") result.liveConfirmation = String(argv[++index] || "").trim();
    else if (arg === "--help" || arg === "-h") usage(0);
    else throw operatorError("INVALID_ARGUMENT", `Unknown argument: ${String(arg || "").slice(0, 80)}`);
  }
  return result;
}

function operatorView(request) {
  return {
    request_id: request.id,
    state: request.state,
    resume_state: request.resume_state || null,
    attempt_count: Number(request.attempt_count || 0),
    accepted_at: request.accepted_at || null,
    last_attempt_at: request.last_attempt_at || null,
    next_retry_at: request.next_retry_at || null,
    completed_at: request.completed_at || null,
    billing_customer_present: Boolean(request.stripe_customer_id),
    lease_active: Boolean(request.locked_until && Date.parse(request.locked_until) > Date.now()),
    last_error_code: request.last_error_code || null
  };
}

function isLiveStripeKey() {
  return String(process.env.STRIPE_SECRET_KEY || "").trim().startsWith("sk_live_");
}

function cleanUuid(value) {
  const text = String(value || "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text) ? text : "";
}

function operatorError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function safeCode(error) {
  return String(error?.code || "ACCOUNT_DELETION_OPERATOR_FAILED").replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 120);
}

function safeMessage(error) {
  return String(error?.message || "Account deletion operator command failed.")
    .replace(/[\r\n\t]+/g, " ")
    .slice(0, 300);
}

function usage(exitCode) {
  console.log([
    "Usage:",
    "  node scripts/account-deletion-operator.js --request-id <uuid> [--json]",
    "  node scripts/account-deletion-operator.js --request-id <uuid> --apply --confirm <same-uuid>",
    "",
    "Inspection is the default and does not call Stripe or mutate state.",
    "Live Stripe retries additionally require --confirm-live RETRY-<request-id>."
  ].join("\n"));
  process.exit(exitCode);
}
