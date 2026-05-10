const { getSupabasePublicConfig } = require("./supabase-auth");

const INVITE_CODE_GRANT_EVENT = "invite_code_credit_grant";
const MAX_INVITE_CODE_LENGTH = 64;

async function redeemInviteCodeForUser(userOrId, rawCode) {
  const userId = typeof userOrId === "string" ? userOrId : userOrId?.id;
  const code = normalizeInviteCode(rawCode);
  if (!userId || !isUuid(userId)) return inviteStatus("not_applied", "Invite code could not be applied.");
  if (!code) return null;
  if (!isValidInviteCodeFormat(code)) {
    return inviteStatus("invalid", "That code could not be applied.");
  }

  try {
    const rows = await supabaseServiceRest("rpc/redeem_invite_code", {
      method: "POST",
      prefer: "return=representation",
      body: {
        target_user_id: userId,
        target_code: code
      }
    });
    return formatInviteRedemption(rows[0] || null);
  } catch (error) {
    if (isMissingInviteSchemaError(error) || isServiceRoleUnavailable(error)) {
      return inviteStatus("not_applied", "Account created, but the invite code could not be applied yet.");
    }
    return inviteStatus("not_applied", "Account created, but the invite code could not be applied.");
  }
}

function normalizeInviteCode(value) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .slice(0, MAX_INVITE_CODE_LENGTH);
}

function isValidInviteCodeFormat(code) {
  return /^[A-Z0-9][A-Z0-9_-]{2,63}$/.test(String(code || ""));
}

function formatInviteRedemption(row) {
  const status = String(row?.status || "").toLowerCase();
  const creditsGranted = Math.max(0, Math.floor(Number(row?.credits_granted || 0)));
  if (row?.ok === true && creditsGranted > 0) {
    return inviteStatus("redeemed", `${creditsGranted} bonus credits added.`, {
      ok: true,
      creditsGranted,
      redemptionId: row.redemption_id || "",
      creditEventId: row.credit_event_id || ""
    });
  }
  if (status === "already_redeemed") {
    return inviteStatus("already_redeemed", "That code was already used on this account.", { creditsGranted: 0 });
  }
  if (status === "expired") {
    return inviteStatus("expired", "That code has expired.", { creditsGranted: 0 });
  }
  if (status === "inactive") {
    return inviteStatus("inactive", "That code is not active.", { creditsGranted: 0 });
  }
  if (status === "fully_redeemed") {
    return inviteStatus("fully_redeemed", "That code has already been fully redeemed.", { creditsGranted: 0 });
  }
  return inviteStatus("invalid", "That code could not be applied.", { creditsGranted: 0 });
}

function inviteStatus(status, message, extra = {}) {
  return {
    ok: Boolean(extra.ok),
    status,
    message,
    creditsGranted: Math.max(0, Math.floor(Number(extra.creditsGranted || 0))),
    redemptionId: extra.redemptionId || "",
    creditEventId: extra.creditEventId || ""
  };
}

async function supabaseServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceRoleKey) {
    const error = new Error("SUPABASE_SERVICE_ROLE_KEY is not configured for invite code redemption.");
    error.statusCode = 503;
    error.code = "SERVICE_ROLE_UNAVAILABLE";
    throw error;
  }

  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  const response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  });
  const text = await response.text();
  const data = text ? parseJson(text) : null;

  if (!response.ok) {
    const error = new Error(safeDatabaseError(data));
    error.statusCode = response.status;
    error.code = data?.code || "";
    throw error;
  }
  if (Array.isArray(data)) return data;
  if (!data) return [];
  return [data];
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeDatabaseError(data) {
  if (!data || typeof data !== "object") return "Supabase invite code request failed.";
  return data.message || data.hint || "Supabase invite code request failed.";
}

function isMissingInviteSchemaError(error) {
  const message = String(error?.message || "").toLowerCase();
  return error?.statusCode === 404 ||
    message.includes("redeem_invite_code") ||
    message.includes("invite_codes") ||
    message.includes("invite_code_redemptions") ||
    message.includes("schema cache");
}

function isServiceRoleUnavailable(error) {
  return error?.code === "SERVICE_ROLE_UNAVAILABLE" || /service_role|service role/i.test(String(error?.message || ""));
}

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}

module.exports = {
  INVITE_CODE_GRANT_EVENT,
  isValidInviteCodeFormat,
  normalizeInviteCode,
  redeemInviteCodeForUser
};
