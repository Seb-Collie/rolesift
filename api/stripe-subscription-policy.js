const { STRIPE_PLAN_ORDER } = require("./stripe-plan-prices");

const ACTIVE_SUBSCRIPTION_STATUSES = new Set(["active", "trialing"]);
const PAYMENT_ATTENTION_STATUSES = new Set(["past_due", "unpaid"]);
const PENDING_SUBSCRIPTION_STATUSES = new Set(["incomplete"]);
const TERMINAL_SUBSCRIPTION_STATUSES = new Set(["canceled", "incomplete_expired"]);
const KNOWN_SUBSCRIPTION_STATUSES = new Set([
  ...ACTIVE_SUBSCRIPTION_STATUSES,
  ...PAYMENT_ATTENTION_STATUSES,
  ...PENDING_SUBSCRIPTION_STATUSES,
  ...TERMINAL_SUBSCRIPTION_STATUSES,
  "paused"
]);

const BILLING_EXCEPTION_POLICY = Object.freeze({
  disputed: "manual_review_revoke",
  refunded: "manual_review_revoke",
  partially_refunded: "manual_review_revoke"
});

function evaluateSubscriptionEntitlement(subscription, options = {}) {
  const status = subscriptionStatus(subscription);
  const plan = String(options.plan || "").trim().toLowerCase();
  const signals = options.billingSignals || {};
  const exception = billingException(signals);

  if (exception) {
    return policyDecision({
      access: "manual_review",
      accessPlan: "free",
      storedPlan: plan || "free",
      reason: exception,
      status,
      scheduledCancellation: hasScheduledCancellation(subscription),
      policy: BILLING_EXCEPTION_POLICY[exception]
    });
  }

  if (ACTIVE_SUBSCRIPTION_STATUSES.has(status)) {
    if (!plan || !Object.prototype.hasOwnProperty.call(STRIPE_PLAN_ORDER, plan) || plan === "free") {
      return policyDecision({
        access: "manual_review",
        accessPlan: "free",
        storedPlan: "free",
        reason: "missing_or_invalid_plan",
        status,
        scheduledCancellation: hasScheduledCancellation(subscription),
        policy: "manual_review_revoke"
      });
    }
    return policyDecision({
      access: "grant",
      accessPlan: plan,
      storedPlan: plan,
      reason: status === "trialing" ? "trialing" : "active",
      status,
      scheduledCancellation: hasScheduledCancellation(subscription),
      policy: "stripe_status"
    });
  }

  if (PAYMENT_ATTENTION_STATUSES.has(status)) {
    return policyDecision({
      access: "revoke",
      accessPlan: "free",
      storedPlan: plan || "free",
      reason: "payment_failed",
      status,
      scheduledCancellation: false,
      policy: "stripe_status"
    });
  }

  if (PENDING_SUBSCRIPTION_STATUSES.has(status)) {
    return policyDecision({
      access: "revoke",
      accessPlan: "free",
      storedPlan: plan || "free",
      reason: "payment_pending",
      status,
      scheduledCancellation: false,
      policy: "stripe_status"
    });
  }

  if (TERMINAL_SUBSCRIPTION_STATUSES.has(status) || status === "paused") {
    return policyDecision({
      access: "revoke",
      accessPlan: "free",
      storedPlan: plan || "free",
      reason: status || "canceled",
      status,
      scheduledCancellation: false,
      policy: "stripe_status"
    });
  }

  return policyDecision({
    access: "manual_review",
    accessPlan: "free",
    storedPlan: plan || "free",
    reason: status ? "unknown_subscription_status" : "missing_subscription_status",
    status,
    scheduledCancellation: false,
    policy: "manual_review_revoke"
  });
}

function hasScheduledCancellation(subscription) {
  if (TERMINAL_SUBSCRIPTION_STATUSES.has(subscriptionStatus(subscription))) return false;
  return subscription?.cancel_at_period_end === true ||
    (Number.isFinite(subscription?.cancel_at) && subscription.cancel_at > 0);
}

function policyDecision(input) {
  return Object.freeze({
    ...input,
    paidAccess: input.access === "grant",
    requiresManualReview: input.access === "manual_review"
  });
}

function billingException(signals = {}) {
  if (signals.disputed) return "disputed";
  if (signals.partiallyRefunded) return "partially_refunded";
  if (signals.refunded) return "refunded";
  return "";
}

function selectAuthoritativeSubscription(subscriptions, planForSubscription) {
  const valid = (Array.isArray(subscriptions) ? subscriptions : [])
    .filter((subscription) => cleanStripeId(subscription?.id));
  if (!valid.length) return null;

  const active = valid.filter((subscription) => ACTIVE_SUBSCRIPTION_STATUSES.has(subscriptionStatus(subscription)));
  const compare = active.length ? compareActiveSubscriptions : compareInactiveSubscriptions;
  return (active.length ? active : valid).sort((left, right) => compare(left, right, planForSubscription))[0];
}

function compareActiveSubscriptions(left, right, planForSubscription) {
  return compareDescending(planRank(left, planForSubscription), planRank(right, planForSubscription)) ||
    compareDescending(subscriptionPeriodEnd(left), subscriptionPeriodEnd(right)) ||
    compareDescending(subscriptionCreated(left), subscriptionCreated(right)) ||
    compareStableSubscriptionId(left, right);
}

function compareInactiveSubscriptions(left, right, planForSubscription) {
  return compareDescending(subscriptionPeriodEnd(left), subscriptionPeriodEnd(right)) ||
    compareDescending(subscriptionCreated(left), subscriptionCreated(right)) ||
    compareDescending(planRank(left, planForSubscription), planRank(right, planForSubscription)) ||
    compareStableSubscriptionId(left, right);
}

function planRank(subscription, planForSubscription) {
  const plan = typeof planForSubscription === "function" ? planForSubscription(subscription) : "";
  return STRIPE_PLAN_ORDER[plan] || 0;
}

function compareDescending(left, right) {
  return right - left;
}

function compareStableSubscriptionId(left, right) {
  return cleanStripeId(left.id).localeCompare(cleanStripeId(right.id));
}

function subscriptionStatus(subscription) {
  return String(subscription?.status || "").trim().toLowerCase();
}

function subscriptionPeriodEnd(subscription) {
  return Number(subscription?.current_period_end || subscription?.items?.data?.[0]?.current_period_end || 0) || 0;
}

function subscriptionCreated(subscription) {
  return Number(subscription?.created || 0) || 0;
}

function subscriptionPresentation(statusValue) {
  const status = String(statusValue || "none").trim().toLowerCase();
  const presentations = {
    active: { label: "Active", tone: "active", message: "Paid access is active." },
    trialing: { label: "Trial period", tone: "active", message: "Paid access is active during your trial." },
    past_due: { label: "Payment needs attention", tone: "attention", message: "Paid access is paused until Stripe confirms payment recovery. Use Manage billing to review your payment method." },
    unpaid: { label: "Payment needs attention", tone: "attention", message: "Paid access is paused. Use Manage billing to resolve the unpaid subscription." },
    incomplete: { label: "Payment pending", tone: "attention", message: "Paid access has not started because payment setup is incomplete." },
    incomplete_expired: { label: "Payment setup expired", tone: "inactive", message: "Paid access did not start because payment setup expired." },
    canceled: { label: "Cancelled", tone: "inactive", message: "Paid access is not active." },
    paused: { label: "Paused", tone: "attention", message: "Paid access is paused." },
    not_found: { label: "Billing record needs review", tone: "attention", message: "Paid access is paused while billing records are reviewed." },
    none: { label: "No paid subscription", tone: "inactive", message: "No paid subscription is active." }
  };
  return presentations[status] || {
    label: "Billing status needs review",
    tone: "attention",
    message: "Paid access is paused while billing status is reviewed."
  };
}

function cleanStripeId(value) {
  return String(typeof value === "string" ? value : value?.id || "").trim();
}

module.exports = {
  ACTIVE_SUBSCRIPTION_STATUSES,
  PAYMENT_ATTENTION_STATUSES,
  PENDING_SUBSCRIPTION_STATUSES,
  TERMINAL_SUBSCRIPTION_STATUSES,
  KNOWN_SUBSCRIPTION_STATUSES,
  BILLING_EXCEPTION_POLICY,
  evaluateSubscriptionEntitlement,
  hasScheduledCancellation,
  selectAuthoritativeSubscription,
  subscriptionStatus,
  subscriptionPeriodEnd,
  subscriptionCreated,
  subscriptionPresentation
};
