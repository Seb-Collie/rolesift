const crypto = require("node:crypto");
const {
  ACTIVE_SUBSCRIPTION_STATUSES,
  evaluateSubscriptionEntitlement,
  hasScheduledCancellation,
  selectAuthoritativeSubscription,
  subscriptionStatus
} = require("./stripe-subscription-policy");
const { STRIPE_PLAN_ORDER, stripePlanFromPriceId, subscriptionBillingTerms } = require("./stripe-plan-prices");

const RECONCILIATION_LOCK_KEY = "stripe-subscription-reconciliation";
const DEFAULT_LEASE_SECONDS = 15 * 60;
const MAX_READ_ATTEMPTS = 3;
const APPLY_CONFIRMATION = "APPLY_STRIPE_RECONCILIATION";
const APPLY_ALL_CONFIRMATION = "APPLY_ALL_STRIPE_RECONCILIATION";
const LIVE_READ_CONFIRMATION = "CONTACT_LIVE_STRIPE";

async function runStripeReconciliation(options = {}) {
  const mode = options.mode === "apply" ? "apply" : "dry-run";
  const scope = normalizeScope(options.scope);
  const stripe = requiredAdapter(options.stripe, "Stripe");
  const store = requiredAdapter(options.store, "reconciliation store");
  const operatorId = cleanOperatorId(options.operatorId);
  assertOperatorBoundary({ mode, scope, operatorId, confirmation: options.confirmation });

  const runId = cleanUuid(options.runId) || crypto.randomUUID();
  const ownerToken = cleanUuid(options.ownerToken) || crypto.randomUUID();
  const summary = {
    schemaVersion: 1,
    runId,
    mode,
    scope: scope.type,
    operatorId,
    startedAt: new Date().toISOString(),
    completedAt: null,
    ok: false,
    customersRead: 0,
    subscriptionsRead: 0,
    usersEvaluated: 0,
    discrepancies: 0,
    proposedRepairs: 0,
    appliedRepairs: 0,
    manualReviews: 0,
    failures: 0,
    codes: {}
  };

  const claimed = await store.claimLease({
    lockKey: RECONCILIATION_LOCK_KEY,
    ownerToken,
    leaseSeconds: Number(options.leaseSeconds || DEFAULT_LEASE_SECONDS)
  });
  if (!claimed) throw reconciliationError("STRIPE_RECONCILIATION_LOCKED", "Another Stripe reconciliation run holds the service lease.");

  try {
    const dbSubscriptions = await store.listSubscriptions(scope);
    const stripeState = await collectStripeState(stripe, scope, dbSubscriptions);
    summary.customersRead = stripeState.customers.length;
    summary.subscriptionsRead = stripeState.subscriptionCount;

    for (const orphan of stripeState.unresolvedCustomers) {
      await recordStandaloneDiscrepancy(store, summary, runId, mode, scope, operatorId, orphan);
    }

    const dbByUser = new Map(dbSubscriptions.map((row) => [cleanUuid(row.user_id), row]));
    const userIds = new Set([...stripeState.byUser.keys(), ...dbByUser.keys()].filter(Boolean));
    if (scope.type === "user") userIds.add(scope.userId);

    for (const userId of [...userIds].sort()) {
      const group = stripeState.byUser.get(userId) || emptyStripeUserGroup(userId);
      const dbRow = dbByUser.get(userId) || null;
      summary.usersEvaluated += 1;
      await reconcileUser({ store, summary, runId, mode, scope, operatorId, userId, group, dbRow });
    }

    summary.ok = summary.failures === 0;
    return summary;
  } finally {
    summary.completedAt = new Date().toISOString();
    await store.releaseLease({ lockKey: RECONCILIATION_LOCK_KEY, ownerToken }).catch(() => {});
  }
}

async function collectStripeState(stripe, scope, dbSubscriptions) {
  const allCustomers = scope.type === "customer"
    ? compact([await retryRead(() => stripe.customers.retrieve(scope.customerId))])
    : await paginateStripe((params) => stripe.customers.list(params), {});
  const dbCustomerIds = new Set(dbSubscriptions.map((row) => cleanStripeId(row.stripe_customer_id)).filter(Boolean));
  const candidateCustomers = allCustomers.filter((customer) => {
    if (!customer || customer.deleted) return false;
    if (scope.type === "all" || scope.type === "customer") return true;
    return cleanUuid(customer.metadata?.supabase_user_id) === scope.userId || dbCustomerIds.has(cleanStripeId(customer.id));
  });

  const byUser = new Map();
  const unresolvedCustomers = [];
  let subscriptionCount = 0;

  for (const customer of candidateCustomers) {
    const customerId = cleanStripeId(customer.id);
    const subscriptions = await paginateStripe((params) => stripe.subscriptions.list(params), {
      customer: customerId,
      status: "all"
    });
    const invoices = stripe.invoices?.list
      ? await paginateStripe((params) => stripe.invoices.list(params), { customer: customerId })
      : [];
    const charges = stripe.charges?.list
      ? await paginateStripe((params) => stripe.charges.list(params), { customer: customerId })
      : [];
    await loadLatestInvoicePayments(stripe, invoices, charges);
    subscriptionCount += subscriptions.length;
    const identity = resolveCustomerUserId(customer, subscriptions);
    if (!identity.userId || identity.conflict) {
      unresolvedCustomers.push({
        code: identity.conflict ? "conflicting_user_metadata" : "missing_or_invalid_user_metadata",
        customerId,
        subscriptionCount: subscriptions.length,
        proposedAction: "manual_review",
        result: "unresolved"
      });
      continue;
    }
    if (scope.type === "user" && identity.userId !== scope.userId) {
      unresolvedCustomers.push({
        code: "database_customer_metadata_mismatch",
        userId: scope.userId,
        customerId,
        subscriptionCount: subscriptions.length,
        proposedAction: "manual_review_revoke",
        result: "unresolved"
      });
      continue;
    }
    const group = byUser.get(identity.userId) || emptyStripeUserGroup(identity.userId);
    group.customers.push(customer);
    group.subscriptions.push(...subscriptions);
    group.invoices.push(...invoices);
    group.charges.push(...charges);
    byUser.set(identity.userId, group);
  }

  return { customers: candidateCustomers, byUser, unresolvedCustomers, subscriptionCount };
}

async function reconcileUser(context) {
  const { store, summary, runId, mode, scope, operatorId, userId, group, dbRow } = context;
  const selected = selectAuthoritativeSubscription(group.subscriptions, planFromSubscription);
  const duplicateCustomers = group.customers.length > 1;
  const activeCount = group.subscriptions.filter((subscription) => ACTIVE_SUBSCRIPTION_STATUSES.has(subscriptionStatus(subscription))).length;
  const duplicateActiveSubscriptions = activeCount > 1;
  const signals = billingSignals(selected, group.invoices, group.charges);
  const stripePlan = selected ? planFromSubscription(selected) : "";
  let decision = selected
    ? evaluateSubscriptionEntitlement(selected, { plan: stripePlan, billingSignals: signals })
    : missingSubscriptionDecision(dbRow);

  if (duplicateCustomers || duplicateActiveSubscriptions) {
    decision = {
      ...decision,
      access: "manual_review",
      accessPlan: "free",
      paidAccess: false,
      requiresManualReview: true,
      reason: duplicateCustomers ? "duplicate_customers" : "duplicate_active_subscriptions",
      policy: "manual_review_revoke"
    };
  }

  const desired = desiredEntitlement(userId, selected, stripePlan, decision, group.customers, dbRow);
  const discrepancies = detectDiscrepancies({ dbRow, selected, stripePlan, decision, desired, group, signals, duplicateCustomers, duplicateActiveSubscriptions });
  if (!discrepancies.length) return;

  summary.discrepancies += discrepancies.length;
  const proposedAction = proposedRepairAction(decision, selected);
  if (proposedAction !== "none") summary.proposedRepairs += 1;
  if (decision.requiresManualReview) summary.manualReviews += 1;
  for (const code of discrepancies) incrementCode(summary, code);

  const auditIds = [];
  for (const code of discrepancies) {
    auditIds.push(await store.beginAudit({
      runId,
      mode,
      scope: scope.type,
      operatorId,
      userId,
      customerId: desired.stripeCustomerId,
      subscriptionId: desired.stripeSubscriptionId,
      discrepancyType: code,
      currentStatus: cleanStatus(dbRow?.status || "missing"),
      proposedAction,
      metadata: auditMetadata(group, selected, decision, signals)
    }));
  }

  if (mode === "dry-run") {
    await completeAudits(store, auditIds, { appliedAction: "none", result: "dry_run" });
    return;
  }

  try {
    await store.syncEntitlement(desired);
    summary.appliedRepairs += 1;
    await completeAudits(store, auditIds, {
      appliedAction: proposedAction,
      result: decision.requiresManualReview ? "manual_review_restricted" : "applied"
    });
  } catch (error) {
    summary.failures += 1;
    await completeAudits(store, auditIds, {
      appliedAction: proposedAction,
      result: "failed",
      errorCode: cleanCode(error?.code || "STRIPE_RECONCILIATION_APPLY_FAILED")
    }).catch(() => {});
  }
}

function detectDiscrepancies(input) {
  const { dbRow, selected, stripePlan, decision, desired, signals, duplicateCustomers, duplicateActiveSubscriptions } = input;
  const codes = [];
  if (duplicateCustomers) codes.push("duplicate_customers");
  if (duplicateActiveSubscriptions) codes.push("duplicate_active_subscriptions");
  if (hasScheduledCancellation(selected)) codes.push("scheduled_cancellation");
  if (signals.disputed) codes.push("disputed");
  else if (signals.partiallyRefunded) codes.push("partially_refunded");
  else if (signals.refunded) codes.push("refunded");
  if (signals.paymentRecovered) codes.push("payment_recovered");
  if (selected && !stripePlan) codes.push("missing_or_invalid_plan_metadata");
  if (selected && !dbRow) codes.push("missing_database_subscription");
  if (!selected && dbRow) codes.push("missing_stripe_subscription");
  if (dbRow && desiredDiffers(dbRow, desired)) {
    const oldRank = STRIPE_PLAN_ORDER[String(dbRow.plan || "").toLowerCase()] || 0;
    const newRank = STRIPE_PLAN_ORDER[stripePlan] || 0;
    if (decision.paidAccess && newRank > oldRank) codes.push("upgrade_not_synchronized");
    else if (decision.paidAccess && newRank < oldRank) codes.push("downgrade_not_synchronized");
    else codes.push("stale_database_entitlement");
  }
  return [...new Set(codes)];
}

function desiredDiffers(dbRow, desired) {
  return cleanStripeId(dbRow.stripe_customer_id) !== desired.stripeCustomerId ||
    cleanStripeId(dbRow.stripe_subscription_id) !== desired.stripeSubscriptionId ||
    cleanStatus(dbRow.status) !== desired.status ||
    String(dbRow.plan || "free").toLowerCase() !== desired.storedPlan ||
    String(dbRow.profile_plan || "free").toLowerCase() !== desired.accessPlan ||
    Boolean(dbRow.billing_review_required) !== desired.billingReviewRequired ||
    String(dbRow.billing_model || "legacy") !== desired.billingModel ||
    normalizeIso(dbRow.current_period_start) !== normalizeIso(desired.currentPeriodStart) ||
    normalizeIso(dbRow.current_period_end) !== normalizeIso(desired.currentPeriodEnd);
}

function desiredEntitlement(userId, selected, stripePlan, decision, customers, dbRow) {
  const customerId = cleanStripeId(selected?.customer) || cleanStripeId(customers[0]?.id) || cleanStripeId(dbRow?.stripe_customer_id);
  return {
    userId,
    ...subscriptionBillingTerms(selected),
    stripeCustomerId: customerId,
    stripeSubscriptionId: cleanStripeId(selected?.id) || cleanStripeId(dbRow?.stripe_subscription_id),
    status: selected ? cleanStatus(selected.status) : "not_found",
    storedPlan: decision.storedPlan || stripePlan || String(dbRow?.plan || "free").toLowerCase(),
    accessPlan: decision.accessPlan,
    billingReviewRequired: Boolean(decision.requiresManualReview),
    currentPeriodEnd: selected ? unixToIso(selected.current_period_end || selected.items?.data?.[0]?.current_period_end) : null
  };
}

function missingSubscriptionDecision(dbRow) {
  return {
    access: "revoke",
    accessPlan: "free",
    storedPlan: String(dbRow?.plan || "free").toLowerCase(),
    reason: "missing_stripe_subscription",
    status: "not_found",
    scheduledCancellation: false,
    policy: "stripe_source_of_truth",
    paidAccess: false,
    requiresManualReview: true
  };
}

function billingSignals(subscription, invoices, charges) {
  if (!subscription) return {};
  const subscriptionId = cleanStripeId(subscription.id);
  const relatedInvoices = invoices
    .filter((invoice) => invoiceSubscriptionId(invoice) === subscriptionId)
    .sort((left, right) => Number(right.created || 0) - Number(left.created || 0));
  const latestInvoice = relatedInvoices[0] || null;
  const latestInvoiceId = cleanStripeId(latestInvoice?.id);
  const payments = latestInvoice?.payments?.data || [];
  const paymentIntentIds = new Set(compact([
    cleanStripeId(latestInvoice?.payment_intent),
    ...payments.map((entry) => cleanStripeId(entry.payment?.payment_intent))
  ]));
  const chargeIds = new Set(compact([
    cleanStripeId(latestInvoice?.charge),
    ...payments.map((entry) => cleanStripeId(entry.payment?.charge))
  ]));
  const relatedCharges = charges.filter((charge) => !latestInvoiceId ||
    cleanStripeId(charge.invoice) === latestInvoiceId ||
    paymentIntentIds.has(cleanStripeId(charge.payment_intent)) ||
    chargeIds.has(cleanStripeId(charge.id)));
  const disputed = relatedCharges.some((charge) => Boolean(charge.disputed));
  const refunded = relatedCharges.some((charge) => Boolean(charge.refunded) || (Number(charge.amount || 0) > 0 && Number(charge.amount_refunded || 0) >= Number(charge.amount || 0)));
  const partiallyRefunded = !refunded && relatedCharges.some((charge) => Number(charge.amount_refunded || 0) > 0);
  const latestRecovered = latestInvoice && (latestInvoice.status === "paid" || latestInvoice.paid === true);
  const earlierFailure = relatedInvoices.slice(1).some((invoice) => invoice.status === "open" || invoice.status === "uncollectible" || invoice.paid === false);
  return { disputed, refunded, partiallyRefunded, paymentRecovered: Boolean(latestRecovered && earlierFailure) };
}

async function loadLatestInvoicePayments(stripe, invoices, charges) {
  const latestBySubscription = new Map();
  for (const invoice of invoices) {
    const subscriptionId = invoiceSubscriptionId(invoice);
    if (!subscriptionId) continue;
    const previous = latestBySubscription.get(subscriptionId);
    if (!previous || Number(invoice.created || 0) > Number(previous.created || 0)) {
      latestBySubscription.set(subscriptionId, invoice);
    }
  }
  for (const invoice of latestBySubscription.values()) {
    if (stripe.invoicePayments?.list) {
      // Current Stripe versions link Charges through Invoice Payments rather
      // than charge.invoice. Read every page, including split payments.
      invoice.payments = {
        data: await paginateStripe((params) => stripe.invoicePayments.list(params), { invoice: cleanStripeId(invoice.id) }),
        has_more: false
      };
    } else if (invoice.payments?.has_more ||
      (!invoice.payments && charges.some((charge) => !cleanStripeId(charge.invoice)))) {
      throw reconciliationError("STRIPE_INVOICE_PAYMENTS_UNAVAILABLE", "Could not verify invoice payment associations.");
    }
  }
}

function resolveCustomerUserId(customer, subscriptions) {
  const ids = new Set(compact([
    cleanUuid(customer?.metadata?.supabase_user_id),
    ...subscriptions.map((subscription) => cleanUuid(subscription?.metadata?.supabase_user_id))
  ]));
  return { userId: ids.size === 1 ? [...ids][0] : "", conflict: ids.size > 1 };
}

function planFromSubscription(subscription) {
  const priceIds = (subscription?.items?.data || []).map((item) => cleanStripeId(item?.price?.id)).filter(Boolean);
  const plans = priceIds.map((priceId) => stripePlanFromPriceId(priceId)).filter(Boolean);
  return plans.sort((left, right) => (STRIPE_PLAN_ORDER[right] || 0) - (STRIPE_PLAN_ORDER[left] || 0))[0] || "";
}

function invoiceSubscriptionId(invoice) {
  return cleanStripeId(invoice?.subscription) ||
    cleanStripeId(invoice?.parent?.subscription_details?.subscription) ||
    cleanStripeId(invoice?.lines?.data?.find((line) => cleanStripeId(line?.subscription))?.subscription);
}

async function paginateStripe(listPage, params) {
  const records = [];
  let startingAfter = "";
  do {
    const page = await retryRead(() => listPage({ ...params, limit: 100, ...(startingAfter ? { starting_after: startingAfter } : {}) }));
    const data = Array.isArray(page?.data) ? page.data : [];
    records.push(...data);
    startingAfter = page?.has_more && data.length ? cleanStripeId(data[data.length - 1].id) : "";
    if (page?.has_more && !startingAfter) throw reconciliationError("STRIPE_PAGINATION_INVALID", "Stripe returned an incomplete page without a cursor.");
  } while (startingAfter);
  return records;
}

async function retryRead(operation, maxAttempts = MAX_READ_ATTEMPTS) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableReadError(error)) break;
    }
  }
  throw lastError;
}

function isRetryableReadError(error) {
  const status = Number(error?.statusCode || error?.status || 0);
  return status === 408 || status === 409 || status === 429 || status >= 500 || error?.code === "ETIMEDOUT" || error?.name === "AbortError";
}

async function recordStandaloneDiscrepancy(store, summary, runId, mode, scope, operatorId, discrepancy) {
  summary.discrepancies += 1;
  summary.manualReviews += 1;
  incrementCode(summary, discrepancy.code);
  const auditId = await store.beginAudit({
    runId,
    mode,
    scope: scope.type,
    operatorId,
    userId: discrepancy.userId || null,
    customerId: discrepancy.customerId,
    subscriptionId: "",
    discrepancyType: discrepancy.code,
    currentStatus: "unknown",
    proposedAction: discrepancy.proposedAction,
    metadata: { subscriptionCount: discrepancy.subscriptionCount }
  });
  await store.completeAudit(auditId, { appliedAction: "none", result: mode === "dry-run" ? "dry_run" : "manual_review_required" });
}

function auditMetadata(group, selected, decision, signals) {
  return {
    customerCount: group.customers.length,
    subscriptionCount: group.subscriptions.length,
    selectedStatus: cleanStatus(selected?.status),
    scheduledCancellation: hasScheduledCancellation(selected),
    decisionReason: cleanCode(decision.reason),
    policy: cleanCode(decision.policy),
    disputed: Boolean(signals.disputed),
    refunded: Boolean(signals.refunded),
    partiallyRefunded: Boolean(signals.partiallyRefunded),
    paymentRecovered: Boolean(signals.paymentRecovered)
  };
}

async function completeAudits(store, ids, patch) {
  for (const id of ids) await store.completeAudit(id, patch);
}

function proposedRepairAction(decision, selected) {
  if (decision.requiresManualReview) return "manual_review_revoke";
  if (!selected) return "revoke_stale_entitlement";
  return decision.paidAccess ? "sync_paid_entitlement" : "revoke_paid_entitlement";
}

function assertOperatorBoundary({ mode, scope, operatorId, confirmation }) {
  if (!operatorId) throw reconciliationError("STRIPE_RECONCILIATION_OPERATOR_REQUIRED", "A privacy-safe operator identifier is required.");
  if (mode !== "apply") return;
  const expected = scope.type === "all" ? APPLY_ALL_CONFIRMATION : APPLY_CONFIRMATION;
  if (confirmation !== expected) {
    throw reconciliationError("STRIPE_RECONCILIATION_CONFIRMATION_REQUIRED", `Apply mode requires the exact confirmation phrase ${expected}.`);
  }
}

function assertStripeConnectionMode(secretKey, options = {}) {
  const key = String(secretKey || "").trim();
  if (key.startsWith("sk_test_")) return "test";
  if (!key.startsWith("sk_live_")) throw reconciliationError("STRIPE_RECONCILIATION_KEY_INVALID", "A Stripe test or live secret key is required.");
  if (options.allowLive !== true || options.liveConfirmation !== LIVE_READ_CONFIRMATION) {
    throw reconciliationError("STRIPE_RECONCILIATION_LIVE_BLOCKED", `Live Stripe reads require both an enabled environment guard and ${LIVE_READ_CONFIRMATION}.`);
  }
  return "live";
}

function normalizeScope(scope = {}) {
  const type = ["user", "customer", "all"].includes(scope.type) ? scope.type : "";
  if (type === "user") {
    const userId = cleanUuid(scope.userId);
    if (!userId) throw reconciliationError("STRIPE_RECONCILIATION_SCOPE_INVALID", "User scope requires a valid user UUID.");
    return { type, userId };
  }
  if (type === "customer") {
    const customerId = cleanStripeId(scope.customerId);
    if (!/^cus_[a-zA-Z0-9]+$/.test(customerId)) throw reconciliationError("STRIPE_RECONCILIATION_SCOPE_INVALID", "Customer scope requires a valid Stripe customer ID.");
    return { type, customerId };
  }
  if (type === "all") return { type };
  throw reconciliationError("STRIPE_RECONCILIATION_SCOPE_REQUIRED", "Choose exactly one reconciliation scope: user, customer, or all.");
}

function emptyStripeUserGroup(userId) {
  return { userId, customers: [], subscriptions: [], invoices: [], charges: [] };
}

function incrementCode(summary, code) {
  summary.codes[code] = Number(summary.codes[code] || 0) + 1;
}

function requiredAdapter(value, label) {
  if (value && typeof value === "object") return value;
  throw reconciliationError("STRIPE_RECONCILIATION_ADAPTER_REQUIRED", `${label} adapter is required.`);
}

function reconciliationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function cleanUuid(value) {
  const clean = String(value || "").trim().toLowerCase();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(clean) ? clean : "";
}

function cleanOperatorId(value) {
  const clean = String(value || "").trim();
  return /^[a-zA-Z0-9_.:@-]{2,80}$/.test(clean) ? clean : "";
}

function cleanStripeId(value) {
  return String(typeof value === "string" ? value : value?.id || "").replace(/[^a-zA-Z0-9_]/g, "").slice(0, 160);
}

function cleanStatus(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40);
}

function cleanCode(value) {
  return String(value || "").trim().toLowerCase().replace(/[^a-z0-9_.:-]/g, "").slice(0, 120);
}

function unixToIso(value) {
  const seconds = Number(value || 0);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

function normalizeIso(value) {
  if (!value) return "";
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : "";
}

function compact(values) {
  return values.filter(Boolean);
}

module.exports = {
  RECONCILIATION_LOCK_KEY,
  DEFAULT_LEASE_SECONDS,
  APPLY_CONFIRMATION,
  APPLY_ALL_CONFIRMATION,
  LIVE_READ_CONFIRMATION,
  runStripeReconciliation,
  collectStripeState,
  billingSignals,
  planFromSubscription,
  paginateStripe,
  retryRead,
  assertOperatorBoundary,
  assertStripeConnectionMode,
  normalizeScope
};
