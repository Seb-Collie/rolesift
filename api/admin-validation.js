const {
  getSupabasePublicConfig,
  requireSupabaseUser
} = require("./supabase-auth");
const { enforceRateLimit } = require("./rate-limit");
const { allowedCorsOrigin } = require("./cors");

const MAX_ROWS = 2000;
const DEFAULT_ADMIN_EMAILS = ["sebcolliedog@gmail.com"];
const DEFAULT_ADMIN_TEST_CREDIT_EMAIL = "sebcolliedog@gmail.com";
const DEFAULT_ADMIN_TEST_CREDIT_AMOUNT = 1000;
const MAX_ADMIN_TEST_CREDIT_AMOUNT = 1000;
const ADMIN_TEST_CREDIT_EVENT = "admin_test_credit_grant";
const ADMIN_TEST_CREDIT_SOURCE = "admin_test";

async function handleAdminValidation(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "GET") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "admin-validation:ip",
    windowMs: 10 * 60_000,
    max: 5
  }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "admin-validation:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 5
    }))) return;

    const admin = await getAdminAuthorization(user);
    if (!admin.allowed) {
      sendJson(res, 403, {
        ok: false,
        error: "NOT_AUTHORISED",
        message: admin.reason || "This internal dashboard is restricted."
      });
      return;
    }

    const data = await buildAdminValidationSummary(admin);
    sendJson(res, 200, data);
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 503 ? 503 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : statusCode === 503 ? "ADMIN_BACKEND_NOT_CONFIGURED" : "ADMIN_VALIDATION_ERROR",
      message: statusCode === 401 ? "Log in before opening the admin validation dashboard." : "Could not load admin validation data."
    });
  }
}

async function handleAdminGrantTestCredits(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "METHOD_NOT_ALLOWED", message: "Method not allowed." });
    return;
  }

  if (!(await enforceRateLimit(req, res, {
    namespace: "admin-grant-test-credits:ip",
    windowMs: 10 * 60_000,
    max: 5
  }))) return;

  try {
    const user = await requireSupabaseUser(req);
    if (!(await enforceRateLimit(req, res, {
      namespace: "admin-grant-test-credits:user",
      key: user.id,
      windowMs: 10 * 60_000,
      max: 5
    }))) return;

    const admin = await getAdminAuthorization(user);
    if (!admin.allowed) {
      sendJson(res, 403, {
        ok: false,
        error: "NOT_AUTHORISED",
        message: admin.reason || "Only an admin can grant test credits."
      });
      return;
    }

    const creditAmount = adminTestCreditAmount();
    const target = await resolveAdminTestCreditTarget(user);
    if (!target?.user_id) {
      sendJson(res, 404, {
        ok: false,
        error: "ADMIN_TEST_USER_NOT_FOUND",
        message: "Could not find the configured admin test account profile."
      });
      return;
    }

    const existingGrant = await findExistingAdminTestGrant(target.user_id);
    if (existingGrant) {
      sendJson(res, 200, {
        ok: true,
        already_granted: true,
        credits_granted: Number(existingGrant.credits_delta || creditAmount),
        target_user_id: target.user_id,
        message: "Admin testing credits were already granted for this account."
      });
      return;
    }

    const grant = await insertAdminTestCreditGrant(target.user_id, creditAmount);
    sendJson(res, 200, {
      ok: true,
      already_granted: false,
      credits_granted: creditAmount,
      credit_event_id: grant?.id || null,
      target_user_id: target.user_id,
      message: "Admin testing credits granted."
    });
  } catch (error) {
    const statusCode = error.statusCode === 401 ? 401 : error.statusCode === 503 ? 503 : 500;
    sendJson(res, statusCode, {
      ok: false,
      error: statusCode === 401 ? "AUTHENTICATION_REQUIRED" : statusCode === 503 ? "ADMIN_BACKEND_NOT_CONFIGURED" : "ADMIN_TEST_CREDIT_GRANT_ERROR",
      message: statusCode === 401 ? "Log in before granting admin test credits." : "Could not grant admin test credits."
    });
  }
}

async function getAdminAuthorization(user) {
  const email = cleanEmail(user.email);
  const allowedEmails = adminEmailSet();
  if (email && allowedEmails.has(email)) {
    return { allowed: true, user, method: "ADMIN_EMAILS", email };
  }

  const profile = await readAdminProfile(user.id);
  if (String(profile?.role || "").trim().toLowerCase() === "admin") {
    return { allowed: true, user, method: "profiles.role", email };
  }

  return {
    allowed: false,
    reason: allowedEmails.size
      ? "Your account is not on the admin allowlist."
      : "Set ADMIN_EMAILS on the server to allow internal dashboard access."
  };
}

async function buildAdminValidationSummary(admin) {
  const [profiles, scans, validationEvents, betaFeedback] = await Promise.all([
    readProfiles(),
    readScanResults(),
    readValidationEvents(),
    readBetaFeedback()
  ]);

  const exclusion = buildInternalDataExclusion(admin, profiles);
  const visibleProfiles = profiles.filter((profile) => !isExcludedInternalRow(profile, exclusion));
  const visibleScans = scans.filter((scan) => !isExcludedInternalRow(scan, exclusion));
  const visibleValidationEvents = validationEvents.filter((event) => !isExcludedInternalRow(event, exclusion));
  const visibleBetaFeedback = betaFeedback.filter((item) => !isExcludedInternalRow(item, exclusion));

  const profileMap = new Map(visibleProfiles.map((profile) => [profile.user_id, profile]));
  const scanMap = new Map(visibleScans.map((scan) => [scan.id, scan]));
  const rows = buildOutcomeRows(visibleScans, visibleValidationEvents, profileMap, scanMap);
  const metrics = calculateValidationMetrics(visibleScans, visibleValidationEvents, rows);

  return {
    ok: true,
    generated_at: new Date().toISOString(),
    admin: {
      method: admin.method
    },
    metrics,
    verdict_distribution: calculateVerdictDistribution(rows),
    decision_changes: calculateDecisionChanges(visibleValidationEvents),
    feedback_distribution: calculateFeedbackDistribution(visibleValidationEvents),
    beta_feedback_metrics: calculateBetaFeedbackMetrics(visibleBetaFeedback),
    beta_feedback_distribution: calculateBetaFeedbackDistribution(visibleBetaFeedback),
    rows: rows.slice(0, 500),
    recent_feedback: recentFeedback(visibleValidationEvents, profileMap, scanMap),
    recent_beta_feedback: recentBetaFeedback(visibleBetaFeedback, profileMap),
    internal_data_exclusion: internalDataExclusionSummary(exclusion, {
      profiles,
      scans,
      validationEvents,
      betaFeedback,
      visibleProfiles,
      visibleScans,
      visibleValidationEvents,
      visibleBetaFeedback
    }),
    privacy_note: "Admin validation data excludes raw CV/profile text, raw job descriptions, and configured internal participant rows by default. Review scan outcomes, decision changes, usefulness/trust scores, and general early-access feedback without exposing original CV content."
  };
}

function buildInternalDataExclusion(admin, profiles) {
  const emails = internalValidationExcludedEmails();
  const userIds = new Set();
  profiles.forEach((profile) => {
    if (emails.has(cleanEmail(profile.email))) userIds.add(String(profile.user_id || ""));
  });

  if (emails.has(cleanEmail(admin?.email))) {
    const adminUserId = String(admin?.user?.id || admin?.id || "");
    if (adminUserId) userIds.add(adminUserId);
  }

  return {
    enabled: emails.size > 0 || userIds.size > 0,
    emails,
    userIds
  };
}

function internalValidationExcludedEmails() {
  return new Set([
    adminTestCreditEmail(),
    ...DEFAULT_ADMIN_EMAILS,
    ...String(process.env.ADMIN_VALIDATION_EXCLUDED_EMAILS || "")
      .split(",")
      .map(cleanEmail)
      .filter(Boolean)
  ].map(cleanEmail).filter(Boolean));
}

function isExcludedInternalRow(row, exclusion) {
  if (!row || !exclusion?.enabled) return false;
  const userId = String(row.user_id || "");
  const email = cleanEmail(row.email || "");
  return Boolean((userId && exclusion.userIds.has(userId)) || (email && exclusion.emails.has(email)));
}

function internalDataExclusionSummary(exclusion, counts) {
  const removedRows = (
    (counts.profiles.length - counts.visibleProfiles.length) +
    (counts.scans.length - counts.visibleScans.length) +
    (counts.validationEvents.length - counts.visibleValidationEvents.length) +
    (counts.betaFeedback.length - counts.visibleBetaFeedback.length)
  );
  return {
    enabled: Boolean(exclusion?.enabled),
    excluded_email_count: exclusion?.emails?.size || 0,
    excluded_user_count: exclusion?.userIds?.size || 0,
    excluded_rows: Math.max(0, removedRows),
    note: exclusion?.enabled
      ? "Internal participant data is excluded from validation metrics by default."
      : "No internal participant exclusion is configured."
  };
}

function buildOutcomeRows(scans, validationEvents, profileMap, scanMap) {
  const rows = [];
  const validationScanIds = new Set();

  validationEvents.forEach((event) => {
    if (event.scan_result_id) validationScanIds.add(event.scan_result_id);
    const scan = event.scan_result_id ? scanMap.get(event.scan_result_id) : null;
    const profile = profileMap.get(event.user_id) || {};
    rows.push(sanitizeOutcomeRow({
      scan,
      event,
      profile,
      createdAt: event.created_at || scan?.created_at
    }));
  });

  scans.forEach((scan) => {
    if (validationScanIds.has(scan.id)) return;
    const profile = profileMap.get(scan.user_id) || {};
    rows.push(sanitizeOutcomeRow({
      scan,
      event: null,
      profile,
      createdAt: scan.created_at
    }));
  });

  return rows
    .filter(Boolean)
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
}

function sanitizeOutcomeRow({ scan, event, profile, createdAt }) {
  const scanSummary = scan ? sanitizeScanSummary(scan) : {};
  const verdict = normalizeDecision(event?.verdict || scanSummary.verdict);
  const decisionBefore = normalizeDecision(event?.decision_before);
  const decisionAfter = normalizeDecision(event?.decision_after);
  const userId = event?.user_id || scan?.user_id || profile?.user_id || "";
  return {
    scan_id: cleanText(event?.scan_result_id || scan?.id || "", 80),
    validation_id: cleanText(event?.id || "", 80),
    created_at: createdAt || null,
    user_id: cleanText(userId, 80),
    user_label: participantLabel(profile, userId),
    user_email: cleanEmail(profile?.email || ""),
    role_title: cleanText(event?.job_title || scan?.job_title || "Untitled role", 160),
    company: cleanText(event?.company || scan?.company || "Unknown company", 160),
    scan_type: normalizeScanType(event?.scan_type || scan?.scan_type),
    verdict,
    decision_before: decisionBefore,
    decision_after: decisionAfter,
    decision_changed: hasDecisionChanged(decisionBefore, decisionAfter),
    usefulness_score: scoreOrNull(event?.usefulness_score),
    trust_score: scoreOrNull(event?.trust_score),
    would_scan_again: normalizeYesMaybeNo(event?.scan_another),
    willingness_to_pay: normalizeYesMaybeNo(event?.would_pay),
    used_chatgpt: normalizeYesNo(event?.used_chatgpt),
    chatgpt_comparison: normalizeChatgptComparison(event?.chatgpt_comparison),
    estimated_time_saved_minutes: minutesOrNull(event?.estimated_minutes_saved) ?? scanSummary.estimated_minutes_saved ?? null,
    most_useful_part: cleanText(event?.most_useful || "", 1000),
    wrong_vague_missing: cleanText(event?.wrong_vague_missing || "", 1000),
    summary: scanSummary.summary || "",
    top_reasons: scanSummary.top_reasons || [],
    biggest_blocker: scanSummary.biggest_blocker || ""
  };
}

function sanitizeScanSummary(scan) {
  const result = scan?.result_json && typeof scan.result_json === "object" ? scan.result_json : {};
  return {
    verdict: normalizeDecision(result.decisionVerdict || result.overallVerdict),
    summary: cleanText(result.verdictExplanation || result.summary || "", 500),
    top_reasons: arrayOfText(result.topReasons, 3, 240),
    biggest_blocker: cleanText(result.biggestBlocker || "", 500),
    estimated_minutes_saved: minutesFromEstimatedTime(result.estimatedTimeSaved)
  };
}

function calculateValidationMetrics(scans, validationEvents, rows) {
  const uniqueUsers = new Set(rows.map((row) => row.user_id).filter(Boolean));
  const withBothDecisions = rows.filter((row) => row.decision_before && row.decision_after);
  const changed = withBothDecisions.filter((row) => row.decision_changed).length;
  const usefulnessScores = validationEvents.map((event) => event.usefulness_score).map(Number).filter(Number.isFinite);
  const trustScores = validationEvents.map((event) => event.trust_score).map(Number).filter(Number.isFinite);
  const wouldPayAnswered = validationEvents.filter((event) => normalizeYesMaybeNo(event.would_pay));
  const scanAnotherAnswered = validationEvents.filter((event) => normalizeYesMaybeNo(event.scan_another));
  const totalMinutesSaved = rows.reduce((sum, row) => sum + Math.max(0, Number(row.estimated_time_saved_minutes || 0)), 0);

  return {
    total_scans: rows.length,
    completed_scans: rows.length,
    unique_participants: uniqueUsers.size,
    feedback_submissions: validationEvents.length,
    decisions_recorded: withBothDecisions.length,
    decision_changed_count: changed,
    decision_changed_percentage: percentage(changed, withBothDecisions.length),
    average_usefulness_score: average(usefulnessScores),
    average_trust_score: average(trustScores),
    willing_to_pay_yes_percentage: percentage(wouldPayAnswered.filter((event) => normalizeYesMaybeNo(event.would_pay) === "yes").length, wouldPayAnswered.length),
    willing_to_pay_yes_or_maybe_percentage: percentage(wouldPayAnswered.filter((event) => ["yes", "maybe"].includes(normalizeYesMaybeNo(event.would_pay))).length, wouldPayAnswered.length),
    would_scan_another_yes_percentage: percentage(scanAnotherAnswered.filter((event) => normalizeYesMaybeNo(event.scan_another) === "yes").length, scanAnotherAnswered.length),
    estimated_total_minutes_saved: totalMinutesSaved,
    estimated_total_hours_saved: Math.round((totalMinutesSaved / 60) * 10) / 10
  };
}

function calculateVerdictDistribution(rows) {
  const counts = { apply: 0, maybe: 0, skip: 0 };
  rows.forEach((row) => {
    const verdict = normalizeDecision(row.verdict);
    if (verdict) counts[verdict] += 1;
  });
  const total = counts.apply + counts.maybe + counts.skip;
  return {
    total,
    apply: distributionItem(counts.apply, total),
    maybe: distributionItem(counts.maybe, total),
    skip: distributionItem(counts.skip, total)
  };
}

function calculateDecisionChanges(events) {
  const changes = {
    total_with_both_decisions: 0,
    changed_count: 0,
    changed_percentage: null,
    yes_to_maybe_or_skip: 0,
    maybe_to_apply_or_skip: 0,
    no_to_maybe_or_apply: 0
  };

  events.forEach((event) => {
    const before = normalizeDecision(event.decision_before);
    const after = normalizeDecision(event.decision_after);
    if (!before || !after) return;
    changes.total_with_both_decisions += 1;
    if (before === after) return;
    changes.changed_count += 1;
    if (before === "apply" && (after === "maybe" || after === "skip")) changes.yes_to_maybe_or_skip += 1;
    if (before === "maybe" && (after === "apply" || after === "skip")) changes.maybe_to_apply_or_skip += 1;
    if (before === "skip" && (after === "maybe" || after === "apply")) changes.no_to_maybe_or_apply += 1;
  });

  changes.changed_percentage = percentage(changes.changed_count, changes.total_with_both_decisions);
  return changes;
}

function calculateFeedbackDistribution(events) {
  return {
    result_useful: countUsefulScores(events),
    chatgpt_comparison: countChoice(events, "chatgpt_comparison")
  };
}

function calculateBetaFeedbackMetrics(feedback) {
  const overallScores = feedback.map((item) => item.overall_usefulness).map(Number).filter(Number.isFinite);
  const trustScores = feedback.map((item) => item.trust_score).map(Number).filter(Number.isFinite);
  const reuseScores = feedback.map((item) => item.likelihood_to_use_again).map(Number).filter(Number.isFinite);
  const willingnessAnswered = feedback.filter((item) => normalizeYesMaybeNo(item.willingness_to_pay));
  return {
    total_feedback: feedback.length,
    average_overall_usefulness: average(overallScores),
    average_trust_score: average(trustScores),
    average_likelihood_to_use_again: average(reuseScores),
    willing_to_pay_yes_percentage: percentage(willingnessAnswered.filter((item) => normalizeYesMaybeNo(item.willingness_to_pay) === "yes").length, willingnessAnswered.length),
    willing_to_pay_yes_or_maybe_percentage: percentage(willingnessAnswered.filter((item) => ["yes", "maybe"].includes(normalizeYesMaybeNo(item.willingness_to_pay))).length, willingnessAnswered.length)
  };
}

function calculateBetaFeedbackDistribution(feedback) {
  return {
    changed_application_decision: countBetaChoice(feedback, "changed_application_decision"),
    willingness_to_pay: countChoice(feedback, "willingness_to_pay")
  };
}

function recentFeedback(events, profileMap, scanMap) {
  return events
    .filter((event) => event.most_useful || event.wrong_vague_missing)
    .slice(0, 30)
    .map((event) => {
      const scan = event.scan_result_id ? scanMap.get(event.scan_result_id) : null;
      const profile = profileMap.get(event.user_id) || {};
      return {
        scan_id: cleanText(event.scan_result_id || "", 80),
        created_at: event.created_at || null,
        user_label: participantLabel(profile, event.user_id),
        user_email: cleanEmail(profile.email || ""),
        verdict: normalizeDecision(event.verdict),
        usefulness_score: scoreOrNull(event.usefulness_score),
        trust_score: scoreOrNull(event.trust_score),
        most_useful_part: cleanText(event.most_useful || "", 1000),
        wrong_vague_missing: cleanText(event.wrong_vague_missing || "", 1000),
        role_title: cleanText(event.job_title || scan?.job_title || "Untitled role", 160),
        company: cleanText(event.company || scan?.company || "Unknown company", 160)
      };
    });
}

function recentBetaFeedback(feedback, profileMap) {
  return feedback
    .slice(0, 30)
    .map((item) => {
      const profile = profileMap.get(item.user_id) || {};
      return {
        id: cleanText(item.id || "", 80),
        created_at: item.created_at || null,
        user_label: participantLabel(profile, item.user_id),
        user_email: cleanEmail(item.email || profile.email || ""),
        overall_usefulness: scoreOrNull(item.overall_usefulness),
        trust_score: scoreOrNull(item.trust_score),
        likelihood_to_use_again: scoreOrNull(item.likelihood_to_use_again),
        changed_application_decision: normalizeBetaDecisionChange(item.changed_application_decision),
        most_useful_part: cleanText(item.most_useful_part || "", 1000),
        confusing_or_wrong: cleanText(item.confusing_or_wrong || "", 1000),
        parts_used: Array.isArray(item.parts_used) ? item.parts_used.map((part) => cleanText(part, 80)).filter(Boolean).slice(0, 8) : [],
        willingness_to_pay: normalizeYesMaybeNo(item.willingness_to_pay),
        worth_paying_for: cleanText(item.worth_paying_for || "", 1000),
        additional_comments: cleanText(item.additional_comments || "", 1000)
      };
    });
}

async function readAdminProfile(userId) {
  try {
    const rows = await supabaseServiceRest(`profiles?user_id=eq.${encodeValue(userId)}&select=user_id,email,role&limit=1`);
    return rows[0] || null;
  } catch (error) {
    if (isMissingColumnOrTable(error)) {
      const rows = await supabaseServiceRest(`profiles?user_id=eq.${encodeValue(userId)}&select=user_id,email&limit=1`).catch(() => []);
      return rows[0] || null;
    }
    throw error;
  }
}

async function readProfiles() {
  try {
    return await supabaseServiceRest(`profiles?select=user_id,email,display_name,plan,role&limit=${MAX_ROWS}`);
  } catch (error) {
    if (isMissingColumnOrTable(error)) {
      return supabaseServiceRest(`profiles?select=user_id,email,display_name,plan&limit=${MAX_ROWS}`).catch(() => []);
    }
    throw error;
  }
}

async function resolveAdminTestCreditTarget(user) {
  const targetEmail = adminTestCreditEmail();
  if (cleanEmail(user.email) === targetEmail) {
    return { user_id: user.id, email: targetEmail };
  }

  const rows = await supabaseServiceRest(
    `profiles?email=eq.${encodeValue(targetEmail)}&select=user_id,email&limit=1`
  ).catch((error) => {
    if (isMissingColumnOrTable(error)) return [];
    throw error;
  });
  return rows[0] || null;
}

async function findExistingAdminTestGrant(userId) {
  const rows = await supabaseServiceRest(
    `scan_credit_events?user_id=eq.${encodeValue(userId)}&event_type=eq.${ADMIN_TEST_CREDIT_EVENT}&source=eq.${ADMIN_TEST_CREDIT_SOURCE}&select=id,credits_delta,created_at&limit=1`
  ).catch((error) => {
    if (isMissingColumnOrTable(error)) return [];
    throw error;
  });
  return rows[0] || null;
}

async function insertAdminTestCreditGrant(userId, creditAmount = adminTestCreditAmount()) {
  const rows = await supabaseServiceRest("scan_credit_events", {
    method: "POST",
    prefer: "return=representation",
    body: {
      user_id: userId,
      event_type: ADMIN_TEST_CREDIT_EVENT,
      scan_type: null,
      credits_delta: creditAmount,
      scan_result_id: null,
      source: ADMIN_TEST_CREDIT_SOURCE
    }
  });
  return rows[0] || null;
}

async function readScanResults() {
  return supabaseServiceRest(
    `scan_results?select=id,user_id,scan_type,job_title,company,result_json,credits_charged,created_at,expires_at&order=created_at.desc&limit=${MAX_ROWS}`
  ).catch((error) => {
    if (isMissingColumnOrTable(error)) return [];
    throw error;
  });
}

async function readValidationEvents() {
  return supabaseServiceRest(
    `scan_validation_events?select=id,user_id,scan_result_id,scan_type,job_title,company,verdict,decision_before,decision_after,decision_changed,usefulness_score,trust_score,most_useful,wrong_vague_missing,scan_another,would_pay,used_chatgpt,chatgpt_comparison,estimated_minutes_saved,created_at&order=created_at.desc&limit=${MAX_ROWS}`
  ).catch((error) => {
    if (isMissingColumnOrTable(error)) return [];
    throw error;
  });
}

async function readBetaFeedback() {
  return supabaseServiceRest(
    `beta_feedback?select=id,user_id,email,overall_usefulness,trust_score,likelihood_to_use_again,changed_application_decision,most_useful_part,confusing_or_wrong,parts_used,willingness_to_pay,worth_paying_for,additional_comments,status,created_at&order=created_at.desc&limit=${MAX_ROWS}`
  ).catch((error) => {
    if (isMissingColumnOrTable(error)) return [];
    throw error;
  });
}

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config.configured || !serviceRoleKey) {
    const error = new Error("Supabase admin backend is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers: {
      "apikey": serviceRoleKey,
      "Authorization": `Bearer ${serviceRoleKey}`,
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...(options.prefer ? { "Prefer": options.prefer } : {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;
  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    throw error;
  }
  return Array.isArray(data) ? data : data ? [data] : [];
}

function adminEmailSet() {
  return new Set([
    ...DEFAULT_ADMIN_EMAILS,
    ...String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map(cleanEmail)
    .filter(Boolean)
  ]);
}

function adminTestCreditEmail() {
  return cleanEmail(process.env.ADMIN_TEST_CREDIT_EMAIL || DEFAULT_ADMIN_TEST_CREDIT_EMAIL) || DEFAULT_ADMIN_TEST_CREDIT_EMAIL;
}

function adminTestCreditAmount() {
  const raw = String(process.env.ADMIN_TEST_CREDIT_AMOUNT || "").trim();
  if (!raw) return DEFAULT_ADMIN_TEST_CREDIT_AMOUNT;
  const amount = Number(raw);
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_ADMIN_TEST_CREDIT_AMOUNT) {
    throw new Error(`ADMIN_TEST_CREDIT_AMOUNT must be an integer from 1 to ${MAX_ADMIN_TEST_CREDIT_AMOUNT}.`);
  }
  return amount;
}

function normalizeDecision(value) {
  const clean = String(value || "").trim().toLowerCase().replace(/_/g, " ");
  if (clean === "yes" || clean === "apply" || clean === "strong fit" || clean === "high potential" || clean === "prioritise" || clean === "prioritize") return "apply";
  if (clean === "maybe" || clean.includes("maybe") || clean === "partial fit" || clean === "needs review" || clean === "consider") return "maybe";
  if (clean === "no" || clean === "skip" || clean === "high risk" || clean === "poor fit" || clean === "low potential" || clean === "deprioritise" || clean === "deprioritize") return "skip";
  return "";
}

function hasDecisionChanged(before, after) {
  const cleanBefore = normalizeDecision(before);
  const cleanAfter = normalizeDecision(after);
  return Boolean(cleanBefore && cleanAfter && cleanBefore !== cleanAfter);
}

function normalizeScanType(value) {
  const scanType = String(value || "").trim().toLowerCase();
  if (scanType === "quick" || scanType === "deep") return scanType;
  if (scanType === "full" || scanType === "full_cv") return "full_cv";
  return "";
}

function normalizeYesMaybeNo(value) {
  const clean = String(value || "").trim().toLowerCase();
  return ["yes", "maybe", "no"].includes(clean) ? clean : "";
}

function normalizeYesNo(value) {
  const clean = String(value || "").trim().toLowerCase();
  return ["yes", "no"].includes(clean) ? clean : "";
}

function normalizeChatgptComparison(value) {
  const clean = String(value || "").trim().toLowerCase();
  return ["more_useful", "about_same", "less_useful"].includes(clean) ? clean : "";
}

function normalizeBetaDecisionChange(value) {
  const clean = String(value || "").trim().toLowerCase();
  return [
    "changed_decision",
    "confirmed_thought",
    "made_less_sure",
    "did_not_help",
    "not_tested_enough"
  ].includes(clean) ? clean : "";
}

function distributionItem(count, total) {
  return {
    count,
    percentage: percentage(count, total)
  };
}

function countChoice(events, field) {
  return events.reduce((counts, event) => {
    const value = field === "chatgpt_comparison" ? normalizeChatgptComparison(event[field]) : normalizeYesMaybeNo(event[field]);
    if (!value) return counts;
    counts[value] = (counts[value] || 0) + 1;
    counts.total += 1;
    return counts;
  }, { yes: 0, maybe: 0, no: 0, more_useful: 0, about_same: 0, less_useful: 0, total: 0 });
}

function countUsefulScores(events) {
  return events.reduce((counts, event) => {
    const score = Number(event.usefulness_score);
    if (!Number.isFinite(score)) return counts;
    if (score >= 8) counts.yes += 1;
    else if (score >= 4) counts.somewhat += 1;
    else counts.no += 1;
    counts.total += 1;
    return counts;
  }, { yes: 0, somewhat: 0, no: 0, total: 0 });
}

function countBetaChoice(items, field) {
  return items.reduce((counts, item) => {
    const value = field === "changed_application_decision"
      ? normalizeBetaDecisionChange(item[field])
      : normalizeYesMaybeNo(item[field]);
    if (!value) return counts;
    counts[value] = (counts[value] || 0) + 1;
    counts.total += 1;
    return counts;
  }, { total: 0 });
}

function percentage(numerator, denominator) {
  if (!denominator) return null;
  return Math.round((numerator / denominator) * 100);
}

function average(values) {
  const numbers = values.map(Number).filter(Number.isFinite);
  if (!numbers.length) return null;
  return Math.round((numbers.reduce((sum, value) => sum + value, 0) / numbers.length) * 10) / 10;
}

function minutesFromEstimatedTime(value) {
  if (!value) return null;
  if (typeof value === "object") {
    return minutesFromEstimatedTime(value.range || value.copy || "");
  }
  const numbers = String(value || "").match(/\d+/g)?.map(Number).filter(Number.isFinite) || [];
  if (!numbers.length) return null;
  return Math.round(numbers.reduce((sum, number) => sum + number, 0) / numbers.length);
}

function minutesOrNull(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(180, Math.round(number)));
}

function scoreOrNull(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(1, Math.min(10, Math.round(number)));
}

function participantLabel(profile, userId) {
  const displayName = cleanText(profile?.display_name || "", 80);
  if (displayName) return displayName;
  const email = cleanEmail(profile?.email || "");
  if (email) return email;
  return userId ? `user_${String(userId).slice(0, 8)}` : "unknown";
}

function arrayOfText(value, limit, maxLength) {
  return Array.isArray(value)
    ? value.map((item) => cleanText(item, maxLength)).filter(Boolean).slice(0, limit)
    : [];
}

function cleanEmail(value) {
  return String(value || "").replace(/\s+/g, "").trim().toLowerCase().slice(0, 254);
}

function cleanText(value, maxLength) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function encodeValue(value) {
  return encodeURIComponent(String(value));
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const error = new Error("Database response was not valid JSON.");
    error.statusCode = 502;
    throw error;
  }
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Database request failed.";
  return data.message || data.hint || "Database request failed.";
}

function isMissingColumnOrTable(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("schema cache") ||
    message.includes("does not exist") ||
    message.includes("not found") ||
    message.includes("column");
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = {
  handleAdminValidation,
  handleAdminGrantTestCredits,
  getAdminAuthorization,
  adminTestCreditEmail,
  adminTestCreditAmount,
  normalizeDecision,
  hasDecisionChanged,
  calculateValidationMetrics
};
