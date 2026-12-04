const crypto = require("node:crypto");
const { fetchSupabaseAuth, getSupabasePublicConfig, extractBearerToken, requireSupabaseUser, verifySupabasePassword } = require("./supabase-auth");
const { getAppBaseUrl } = require("./base-url");
const { enforceRateLimit } = require("./rate-limit");
const { normalizeInviteCode, redeemInviteCodeForUser, verifyInviteCodeAvailable } = require("./invite-codes");
const { allowedCorsOrigin } = require("./cors");
const { requireValidAcquisitionConfig } = require("./acquisition-config");
const {
  PRIVACY_NOTICE_VERSION,
  TERMS_VERSION,
  MINIMUM_USER_AGE
} = require("./privacy-contract");

const MAX_AUTH_BODY_BYTES = 20_000;
const EXTENSION_AUTH_CODE_TTL_MS = 2 * 60_000;
const EXTENSION_AUTH_CODE_VERSION = "v1";
const EXTENSION_AUTH_CODE_TYPE = "rolesift_extension_auth";
const EXTENSION_AUTH_REPLAY_TABLE = "extension_auth_code_exchanges";
const EXTENSION_AUTH_REPLAY_HASH_PREFIX = "rolesift_extension_auth_code_v1";
const ROLESIFT_EXTENSION_ID = "bcfdfkgonaljdogklcbopkpfflbicdol";
const ROLESIFT_PRIVATE_TEST_EXTENSION_ID = "acbejamelfjgaknicnlfpdnlbffggfgi";
const ROLESIFT_ALLOWED_EXTENSION_IDS = [
  ROLESIFT_EXTENSION_ID,
  ROLESIFT_PRIVATE_TEST_EXTENSION_ID
];
const ROLESIFT_EXTENSION_AUTH_PATH = "/auth-callback";
const consumedExtensionAuthCodes = new Map();
const PASSWORD_RECOVERY_STATE_TTL_MS = 30 * 60_000;
const PASSWORD_RECOVERY_STATE_TYPE = "rolesift_password_recovery";

async function handleAuthRoute(req, res, action) {
  setJsonHeaders(req, res);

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
    namespace: `auth:${action}`,
    windowMs: 10 * 60_000,
    max: ["login", "signup", "resend", "recover", "reset-password", "extension-code", "extension-exchange", "invite-code"].includes(action) ? 10 : 30,
    message: "Too many auth requests. Please wait before trying again."
  }))) return;

  if (action === "signup" && !(await enforceRateLimit(req, res, {
    namespace: "auth:signup:capacity",
    windowMs: 60 * 60_000,
    max: 20,
    message: "Too many account creation attempts from this network. Please try again later."
  }))) return;

  try {
    const body = await readJsonBody(req);
    const result = await proxyAuthRequest(req, action, body);
    sendJson(res, 200, result);
  } catch (error) {
    const statusCode = authErrorStatusCode(error);
    const payload = {
      ok: false,
      error: authErrorCode(error, statusCode)
    };
    if (error.code || statusCode >= 500) payload.message = authErrorMessage(error, statusCode);
    sendJson(res, statusCode, payload);
  }
}

async function proxyAuthRequest(req, action, body) {
  if (action === "extension-code") return createExtensionAuthCode(req, body);
  if (action === "extension-exchange") return exchangeExtensionAuthCode(req, body);
  if (action === "invite-code") return redeemInviteCodeForAuthenticatedUser(req, body);
  if (action === "update-user") return updateAuthenticatedUser(req, body);
  if (action === "reset-password") return resetAuthenticatedPassword(req, body);

  let path = "";
  let requestBody = {};
  let authorization = "";
  const inviteCode = action === "signup" ? normalizeInviteCode(body?.inviteCode || body?.invite_code || body?.betaCode || body?.promoCode) : "";

  if (action === "signup") {
    const acquisition = requireValidAcquisitionConfig();
    if (!acquisition.signupEnabled) {
      const error = new Error("RoleSift signup is unavailable until the production privacy-controller details are configured.");
      error.statusCode = 503;
      error.code = "SIGNUP_PRIVACY_CONFIGURATION_REQUIRED";
      throw error;
    }
    const credentials = validateCredentials(body);
    if (body?.termsAccepted !== true && body?.terms_accepted !== true) {
      throw badRequest("You must agree to the RoleSift Terms to create an account.", "SIGNUP_TERMS_REQUIRED");
    }
    if (body?.ageConfirmed !== true && body?.age_confirmed !== true) {
      throw badRequest(`You must confirm that you are at least ${MINIMUM_USER_AGE} to create an account.`, "SIGNUP_AGE_CONFIRMATION_REQUIRED");
    }
    if (acquisition.inviteRequired) {
      const codeAvailability = await verifyInviteCodeAvailable(inviteCode);
      if (!codeAvailability?.ok) throw accessCodeError(codeAvailability);
    }
    path = `/auth/v1/signup?redirect_to=${encodeURIComponent(buildEmailRedirectUrl(req, body?.redirectTo))}`;
    requestBody = {
      email: credentials.email,
      password: credentials.password,
      data: {
        terms_accepted_at: new Date().toISOString(),
        terms_version: TERMS_VERSION,
        privacy_notice_version_presented: PRIVACY_NOTICE_VERSION,
        age_18_confirmed: true
      }
    };
  } else if (action === "login") {
    const credentials = validateCredentials(body);
    path = "/auth/v1/token?grant_type=password";
    requestBody = { email: credentials.email, password: credentials.password };
  } else if (action === "refresh") {
    if (!body.refresh_token) throw badRequest("refresh_token is required.");
    path = "/auth/v1/token?grant_type=refresh_token";
    requestBody = { refresh_token: body.refresh_token };
  } else if (action === "resend") {
    const email = validateEmail(body?.email);
    const redirectTo = buildEmailRedirectUrl(req, body?.redirectTo);
    path = `/auth/v1/resend?redirect_to=${encodeURIComponent(redirectTo)}`;
    requestBody = {
      type: "signup",
      email,
      options: {
        email_redirect_to: redirectTo
      }
    };
  } else if (action === "recover") {
    const email = validateEmail(body?.email);
    const redirectUrl = new URL(buildEmailRedirectUrl(req, body?.redirectTo || "/site/login.html?mode=reset"));
    redirectUrl.searchParams.set("recovery_state", createPasswordRecoveryState(email));
    const redirectTo = redirectUrl.toString();
    path = `/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`;
    requestBody = { email };
  } else if (action === "logout") {
    path = "/auth/v1/logout";
    authorization = req.headers.authorization || "";
    requestBody = {};
  } else {
    throw badRequest("Unknown auth action.");
  }

  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }

  const baseUrl = config.url.replace(/\/$/, "");
  const headers = {
    "apikey": config.anonKey,
    "Content-Type": "application/json"
  };
  if (authorization) headers.Authorization = authorization;

  let response;
  let data;
  try {
    ({ response, data } = await fetchSupabaseAuth(`${baseUrl}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(requestBody)
    }));
  } catch (cause) {
    if (cause?.code === "SUPABASE_AUTH_TIMEOUT") throw cause;
    const error = new Error("Could not reach Supabase Auth. Check NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and your network connection.");
    error.statusCode = 502;
    error.code = "SUPABASE_AUTH_UNAVAILABLE";
    throw error;
  }

  if (!response.ok) {
    const error = new Error(mapHttpAuthError(response.status, data.error || data.error_description || data.msg || data.message || "Supabase auth failed."));
    error.statusCode = response.status;
    throw error;
  }

  // The Auth REST API returns a bare user when email confirmation is required,
  // and a session containing `user` when confirmation is disabled. Our clients
  // consume the same user envelope in both cases; never invent a session.
  if (action === "signup" && !data.user && typeof data.id === "string" &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id) &&
      typeof data.email === "string" && data.email.toLowerCase() === requestBody.email && !data.access_token) {
    data = { user: data };
  }

  if ((action === "signup" || action === "login" || action === "refresh") && data.access_token && data.user) {
    data.profileStatus = await createUserProfileIfMissing(config, data.user, data.access_token);
  } else if (action === "signup") {
    data.profileStatus = {
      ok: false,
      skipped: true,
      reason: "email_confirmation_required_profile_pending",
      minimalFix: "Confirm the email and log in so the RLS-backed profile insert can run."
    };
  }

  if (action === "signup") {
    if (!data.user?.id) throw accessCodeError({
      status: "not_applied",
      message: "Access code could not be applied. Try again or request a fresh code."
    });
    const acquisition = requireValidAcquisitionConfig();
    if (acquisition.inviteRequired) {
      data.inviteCodeStatus = await redeemInviteCodeForUser(data.user, inviteCode);
      data.inviteRecoveryRequired = !data.inviteCodeStatus?.ok;
    } else {
      data.inviteCodeStatus = { ok: true, status: "not_required", message: "Access code not required." };
      data.inviteRecoveryRequired = false;
    }
  }

  return { ok: true, ...data };
}

async function resetAuthenticatedPassword(req, body = {}) {
  const user = await requireSupabaseUser(req);
  verifyPasswordRecoveryState(body.recovery_state || body.recoveryState, user.email);
  const accessToken = extractBearerToken(req);
  const password = String(body.password || body.new_password || body.newPassword || "");
  if (password.length < 8) throw badRequest("New password must be at least 8 characters.");
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }
  const { response, data } = await fetchSupabaseAuth(`${config.url.replace(/\/$/, "")}/auth/v1/user`, {
    method: "PUT",
    headers: {
      "apikey": config.anonKey,
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ password })
  });
  if (!response.ok) {
    const error = new Error(mapHttpAuthError(response.status, data.error || data.error_description || data.msg || data.message || "Could not reset password."));
    error.statusCode = response.status;
    throw error;
  }
  return { ok: true, user: data.user || data };
}

function createPasswordRecoveryState(email, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({
    type: PASSWORD_RECOVERY_STATE_TYPE,
    email: validateEmail(email),
    iat: Math.floor(now / 1000),
    exp: Math.floor((now + PASSWORD_RECOVERY_STATE_TTL_MS) / 1000),
    nonce: crypto.randomBytes(16).toString("base64url")
  })).toString("base64url");
  const signature = crypto.createHmac("sha256", passwordRecoveryStateSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function verifyPasswordRecoveryState(value, authenticatedEmail, now = Date.now()) {
  const [payload, signature, extra] = String(value || "").split(".");
  if (!payload || !signature || extra) throw recoveryProofError();
  const expected = crypto.createHmac("sha256", passwordRecoveryStateSecret()).update(payload).digest();
  let supplied;
  try {
    supplied = Buffer.from(signature, "base64url");
  } catch {
    throw recoveryProofError();
  }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) throw recoveryProofError();
  let decoded;
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw recoveryProofError();
  }
  const email = String(authenticatedEmail || "").trim().toLowerCase();
  if (decoded?.type !== PASSWORD_RECOVERY_STATE_TYPE || decoded.email !== email || !decoded.exp || decoded.exp < Math.floor(now / 1000)) {
    throw recoveryProofError();
  }
  return decoded;
}

function passwordRecoveryStateSecret() {
  const secret = String(process.env.AUTH_RECOVERY_STATE_SECRET || process.env.EXTENSION_AUTH_CODE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (secret.length < 32) {
    const error = new Error("Password recovery state signing is not configured.");
    error.statusCode = 503;
    error.code = "AUTH_RECOVERY_STATE_UNAVAILABLE";
    throw error;
  }
  return secret;
}

function recoveryProofError() {
  const error = new Error("This password recovery link is invalid or expired. Request a new link.");
  error.statusCode = 403;
  error.code = "AUTH_RECOVERY_PROOF_INVALID";
  return error;
}

async function updateAuthenticatedUser(req, body = {}) {
  const user = await requireSupabaseUser(req);
  const accessToken = extractBearerToken(req);
  const patch = {};
  const requestedEmail = body.email === undefined ? "" : validateEmail(body.email);
  const emailChanged = Boolean(requestedEmail && requestedEmail !== String(user.email || "").trim().toLowerCase());
  const newPassword = String(body.new_password || body.newPassword || "");
  if (newPassword && newPassword.length < 8) throw badRequest("New password must be at least 8 characters.");
  if (emailChanged || newPassword) {
    await verifySupabasePassword(user, body.current_password || body.currentPassword);
  }
  if (emailChanged) patch.email = requestedEmail;
  if (newPassword) patch.password = newPassword;
  if (body.full_name !== undefined || body.fullName !== undefined) {
    const fullName = String(body.full_name ?? body.fullName ?? "").trim();
    if (fullName.length > 120) throw badRequest("Full name must be 120 characters or fewer.");
    patch.data = { full_name: fullName };
  }
  if (!Object.keys(patch).length) return { ok: true, user };

  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth is not configured.");
    error.statusCode = 503;
    throw error;
  }
  const { response, data } = await fetchSupabaseAuth(`${config.url.replace(/\/$/, "")}/auth/v1/user`, {
    method: "PUT",
    headers: {
      "apikey": config.anonKey,
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(patch)
  });
  if (!response.ok) {
    const error = new Error(mapHttpAuthError(response.status, data.error || data.error_description || data.msg || data.message || "Could not update account."));
    error.statusCode = response.status;
    throw error;
  }
  return { ok: true, user: data.user || data };
}

async function createExtensionAuthCode(req, body) {
  const user = await requireSupabaseUser(req);
  const accessToken = extractBearerToken(req);
  const state = validateExtensionAuthState(body?.state);
  const redirectAudience = validateExtensionRedirectAudience(body?.redirect_uri || body?.redirectUri);
  const refreshToken = validateExtensionRefreshToken(body?.refresh_token);
  const now = Date.now();
  const expiresAt = normalizeExtensionTokenExpiry(body?.expires_at, body?.expires_in);
  const payload = {
    type: EXTENSION_AUTH_CODE_TYPE,
    state,
    audience: redirectAudience.redirectUri,
    redirect_uri: redirectAudience.redirectUri,
    extension_id: redirectAudience.extensionId,
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: expiresAt,
    expires_in: Math.max(60, expiresAt - Math.floor(now / 1000)),
    user: sanitizeExtensionAuthUser(user),
    iat: Math.floor(now / 1000),
    exp: Math.floor((now + EXTENSION_AUTH_CODE_TTL_MS) / 1000),
    jti: crypto.randomBytes(18).toString("base64url")
  };

  return {
    ok: true,
    code: encryptExtensionAuthPayload(payload),
    expires_in: Math.floor(EXTENSION_AUTH_CODE_TTL_MS / 1000)
  };
}

async function exchangeExtensionAuthCode(req, body) {
  validateExtensionExchangeOrigin(req);
  const state = validateExtensionAuthState(body?.state);
  const code = validateExtensionAuthCode(body?.code);
  const payload = decryptExtensionAuthPayload(code);
  const nowSeconds = Math.floor(Date.now() / 1000);
  const requestedRedirectUri = body?.redirect_uri || body?.redirectUri;

  if (payload.type !== EXTENSION_AUTH_CODE_TYPE) throw badRequest("Invalid extension auth code.");
  validateExtensionPayloadAudience(payload);
  const requestedAudience = validateExtensionRedirectAudience(requestedRedirectUri);
  if (requestedAudience.redirectUri !== payload.redirect_uri) throw badRequest("Invalid extension redirect audience.");
  if (payload.state !== state) throw badRequest("Invalid extension auth state.");
  if (!payload.exp || payload.exp < nowSeconds) throw badRequest("Extension auth code expired.");
  await markExtensionAuthCodeConsumed(payload);
  if (!payload.access_token || !payload.refresh_token || !payload.user?.id) {
    throw badRequest("Extension auth code is missing a valid session.");
  }

  return {
    ok: true,
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: payload.expires_at || nowSeconds + 3600,
    expires_in: payload.expires_in || 3600,
    user: payload.user
  };
}

async function redeemInviteCodeForAuthenticatedUser(req, body) {
  const user = await requireSupabaseUser(req);
  const inviteCode = normalizeInviteCode(body?.inviteCode || body?.invite_code || body?.betaCode || body?.promoCode);
  if (!inviteCode) throw accessCodeError({ status: "required", message: "Enter your access code." });
  const inviteCodeStatus = await redeemInviteCodeForUser(user, inviteCode);
  if (!inviteCodeStatus?.ok) throw accessCodeError(inviteCodeStatus);
  return {
    ok: true,
    inviteCodeStatus
  };
}

function encryptExtensionAuthPayload(payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", extensionAuthCodeKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final()
  ]);
  const tag = cipher.getAuthTag();
  return [
    EXTENSION_AUTH_CODE_VERSION,
    iv.toString("base64url"),
    ciphertext.toString("base64url"),
    tag.toString("base64url")
  ].join(".");
}

function decryptExtensionAuthPayload(code) {
  const [version, ivText, ciphertextText, tagText] = String(code || "").split(".");
  if (version !== EXTENSION_AUTH_CODE_VERSION || !ivText || !ciphertextText || !tagText) {
    throw badRequest("Invalid extension auth code.");
  }

  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", extensionAuthCodeKey(), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextText, "base64url")),
      decipher.final()
    ]).toString("utf8");
    return JSON.parse(plaintext);
  } catch {
    throw badRequest("Invalid extension auth code.");
  }
}

function extensionAuthCodeKey() {
  const secret = String(
    process.env.EXTENSION_AUTH_CODE_SECRET ||
    process.env.JWT_SECRET ||
    process.env.SUPABASE_JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();
  if (secret.length < 32) {
    const error = new Error("EXTENSION_AUTH_CODE_SECRET must be configured server-side for secure extension login.");
    error.statusCode = 503;
    throw error;
  }
  return crypto.createHash("sha256").update(secret).digest();
}

function validateExtensionAuthState(value) {
  const state = String(value || "").trim();
  if (!/^[A-Za-z0-9._~-]{24,160}$/.test(state)) throw badRequest("Invalid extension auth state.");
  return state;
}

function validateExtensionAuthCode(value) {
  const code = String(value || "").trim();
  if (!/^v1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{32,}\.[A-Za-z0-9_-]{16,}$/.test(code)) {
    throw badRequest("Invalid extension auth code.");
  }
  return code;
}

function validateExtensionRedirectAudience(value) {
  const redirectUri = String(value || "").trim();
  try {
    const url = new URL(redirectUri);
    if (url.protocol !== "https:") throw new Error("Invalid protocol.");
    if (url.username || url.password || url.port || url.search || url.hash) throw new Error("Invalid redirect URI.");
    const extensionId = extensionIdFromChromiumAppHost(url.hostname);
    if (!isAllowedExtensionId(extensionId)) throw new Error("Invalid extension host.");
    if (url.pathname !== ROLESIFT_EXTENSION_AUTH_PATH) throw new Error("Invalid extension callback path.");
    return {
      redirectUri: extensionRedirectUri(extensionId),
      extensionId
    };
  } catch {
    throw badRequest("Invalid extension redirect audience.");
  }
}

function validateExtensionPayloadAudience(payload) {
  const extensionId = String(payload?.extension_id || "").trim().toLowerCase();
  const expectedRedirectUri = extensionRedirectUri(extensionId);
  if (
    !expectedRedirectUri ||
    payload?.audience !== expectedRedirectUri ||
    payload?.redirect_uri !== expectedRedirectUri ||
    payload?.extension_id !== extensionId
  ) {
    throw badRequest("Invalid extension redirect audience.");
  }
}

function validateExtensionExchangeOrigin(req) {
  const origin = String(req?.headers?.origin || "").trim().replace(/\/$/, "").toLowerCase();
  if (!origin) throw badRequest("Extension origin is required.");
  if (allowedExtensionIds().some((extensionId) =>
    origin === `chrome-extension://${extensionId}` ||
    origin === extensionRedirectOrigin(extensionId)
  )) return;
  throw badRequest("Invalid extension origin.");
}

function extensionIdFromChromiumAppHost(hostname) {
  const cleanHostname = String(hostname || "").trim().toLowerCase();
  const suffix = ".chromiumapp.org";
  if (!cleanHostname.endsWith(suffix)) return "";
  return cleanHostname.slice(0, -suffix.length);
}

function extensionRedirectOrigin(extensionId) {
  return isAllowedExtensionId(extensionId) ? `https://${extensionId}.chromiumapp.org` : "";
}

function extensionRedirectUri(extensionId) {
  const origin = extensionRedirectOrigin(extensionId);
  return origin ? `${origin}${ROLESIFT_EXTENSION_AUTH_PATH}` : "";
}

function isAllowedExtensionId(extensionId) {
  return allowedExtensionIds().includes(String(extensionId || "").trim().toLowerCase());
}

function allowedExtensionIds() {
  return ROLESIFT_ALLOWED_EXTENSION_IDS
    .concat(String(process.env.ROLESIFT_EXTENSION_IDS || process.env.EXTENSION_ID || "")
      .split(","))
    .map((value) => String(value || "").trim().toLowerCase())
    .filter((value, index, list) => /^[a-p]{32}$/.test(value) && list.indexOf(value) === index);
}

function validateExtensionRefreshToken(value) {
  const token = String(value || "").trim();
  if (!token || token.length > 4096 || /[\r\n]/.test(token)) throw badRequest("A valid refresh token is required.");
  return token;
}

function normalizeExtensionTokenExpiry(expiresAt, expiresIn) {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const normalizedExpiresAt = Number(expiresAt || 0);
  if (Number.isFinite(normalizedExpiresAt) && normalizedExpiresAt > nowSeconds) return Math.floor(normalizedExpiresAt);
  const normalizedExpiresIn = Number(expiresIn || 3600);
  return nowSeconds + Math.min(Math.max(Number.isFinite(normalizedExpiresIn) ? Math.floor(normalizedExpiresIn) : 3600, 60), 60 * 60 * 24 * 30);
}

function sanitizeExtensionAuthUser(user) {
  return {
    id: String(user?.id || ""),
    user_metadata: sanitizeAuthMetadata(user?.user_metadata)
  };
}

function sanitizeAuthMetadata(metadata) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return {};
  return ["display_name", "full_name", "name"].reduce((next, key) => {
    if (metadata[key]) next[key] = String(metadata[key]).replace(/\s+/g, " ").trim().slice(0, 120);
    return next;
  }, {});
}

async function markExtensionAuthCodeConsumed(payload) {
  const jti = payload?.jti;
  const expiresAtSeconds = Number(payload?.exp || 0);
  if (!jti) throw badRequest("Invalid extension auth code.");
  pruneConsumedExtensionAuthCodes();
  if (consumedExtensionAuthCodes.has(jti)) throw extensionAuthCodeAlreadyUsed();

  try {
    await markExtensionAuthCodeConsumedInSharedStore(payload);
    consumedExtensionAuthCodes.set(jti, expiresAtSeconds * 1000);
    return;
  } catch (error) {
    if (error?.code === "AUTH_CODE_REPLAYED") throw error;
    if (extensionAuthReplayStoreRequired()) throw extensionAuthReplayStoreUnavailable(error);
    markExtensionAuthCodeConsumedInMemory(jti, expiresAtSeconds);
  }
}

function markExtensionAuthCodeConsumedInMemory(jti, expiresAtSeconds) {
  if (consumedExtensionAuthCodes.has(jti)) throw extensionAuthCodeAlreadyUsed();
  consumedExtensionAuthCodes.set(jti, Number(expiresAtSeconds || 0) * 1000);
}

async function markExtensionAuthCodeConsumedInSharedStore(payload) {
  const userId = String(payload?.user?.id || "").trim() || null;
  const expiresAtSeconds = Number(payload?.exp || 0);
  const issuedAtSeconds = Number(payload?.iat || 0);
  const row = {
    jti_hash: extensionAuthReplayHash("jti", payload.jti),
    state_hash: extensionAuthReplayHash("state", payload.state),
    user_id: userId,
    issued_at: issuedAtSeconds ? new Date(issuedAtSeconds * 1000).toISOString() : null,
    expires_at: new Date(expiresAtSeconds * 1000).toISOString(),
    metadata: {
      code_type: EXTENSION_AUTH_CODE_TYPE,
      version: EXTENSION_AUTH_CODE_VERSION
    }
  };

  await pruneExpiredExtensionAuthCodeExchanges().catch(() => {});
  try {
    await supabaseAuthServiceRest(EXTENSION_AUTH_REPLAY_TABLE, {
      method: "POST",
      prefer: "return=minimal",
      body: row
    });
  } catch (error) {
    if (error.statusCode === 409 || error.code === "23505") throw extensionAuthCodeAlreadyUsed();
    throw error;
  }
}

async function pruneExpiredExtensionAuthCodeExchanges() {
  await supabaseAuthServiceRest(`${EXTENSION_AUTH_REPLAY_TABLE}?expires_at=lt.${encodeURIComponent(new Date().toISOString())}`, {
    method: "DELETE",
    prefer: "return=minimal"
  });
}

function pruneConsumedExtensionAuthCodes() {
  const now = Date.now();
  consumedExtensionAuthCodes.forEach((expiresAt, jti) => {
    if (!expiresAt || expiresAt < now) consumedExtensionAuthCodes.delete(jti);
  });
}

function extensionAuthReplayHash(kind, value) {
  const text = String(value || "").trim();
  if (!text) throw badRequest("Invalid extension auth code.");
  return crypto
    .createHash("sha256")
    .update(`${EXTENSION_AUTH_REPLAY_HASH_PREFIX}:${kind}:${text}`)
    .digest("hex");
}

function extensionAuthCodeAlreadyUsed() {
  const error = badRequest("Extension auth code already used.", "AUTH_CODE_REPLAYED");
  return error;
}

function extensionAuthReplayStoreRequired() {
  return process.env.ROLESIFT_REQUIRE_EXTENSION_AUTH_REPLAY_STORE === "true" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production";
}

function extensionAuthReplayStoreUnavailable(cause) {
  const error = new Error("Extension auth replay protection is not configured.");
  error.statusCode = 503;
  error.code = "AUTH_REPLAY_STORE_UNAVAILABLE";
  return error;
}

async function supabaseAuthServiceRest(path, options = {}) {
  const config = getSupabasePublicConfig();
  if (!config.configured) {
    const error = new Error(config.configError || "Supabase auth replay storage is not configured.");
    error.statusCode = 503;
    error.code = "AUTH_REPLAY_STORE_UNAVAILABLE";
    throw error;
  }

  const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!serviceRoleKey) {
    const error = new Error("SUPABASE_SERVICE_ROLE_KEY is not configured for extension auth replay protection.");
    error.statusCode = 503;
    error.code = "AUTH_REPLAY_STORE_UNAVAILABLE";
    throw error;
  }

  const headers = {
    "apikey": serviceRoleKey,
    "Authorization": `Bearer ${serviceRoleKey}`,
    "Accept": "application/json",
    "Content-Type": "application/json"
  };
  if (options.prefer) headers.Prefer = options.prefer;

  let response;
  let text = "";
  try {
    response = await fetch(`${config.url.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body)
    });
    text = await response.text();
  } catch {
    const error = new Error("Could not reach extension auth replay storage.");
    error.statusCode = 503;
    error.code = "AUTH_REPLAY_STORE_UNAVAILABLE";
    throw error;
  }

  const data = text ? parseJsonBodyText(text) : null;
  if (!response.ok) {
    const error = new Error(safeSupabaseAuthStoreError(data, response.status));
    error.statusCode = response.status;
    error.code = data?.code || (response.status === 404 ? "AUTH_REPLAY_STORE_UNAVAILABLE" : "AUTH_REPLAY_STORE_ERROR");
    throw error;
  }
  return data;
}

function parseJsonBodyText(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function safeSupabaseAuthStoreError(data, statusCode) {
  if (statusCode === 409) return "Extension auth code already used.";
  if (!data || typeof data !== "object") return "Extension auth replay storage request failed.";
  return data.message || data.hint || "Extension auth replay storage request failed.";
}

function buildEmailRedirectUrl(req, requestedRedirect) {
  const baseUrl = getAppBaseUrl(req);
  const safeRedirect = safeSiteRedirect(requestedRedirect) || "/site/confirm-email.html?confirmed=true";
  return `${baseUrl}${safeRedirect}`;
}

function safeSiteRedirect(value) {
  const redirect = String(value || "").trim();
  if (!redirect) return "";
  if (!redirect.startsWith("/site/")) return "";
  if (/[\r\n]/.test(redirect)) return "";
  return redirect;
}

function validateCredentials(body) {
  const email = validateEmail(body?.email);
  const password = String(body?.password || "");
  if (!email || !password) throw badRequest("Email and password are required.");
  if (password.length < 8) throw badRequest("Password must be at least 8 characters.");
  return { email, password };
}

function validateEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (!email) throw badRequest("Email is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Enter a valid email address.");
  return email;
}

async function createUserProfileIfMissing(config, user, accessToken) {
  if (!accessToken || !user?.id) return { ok: false, skipped: true, reason: "missing_user_session" };

  try {
    const baseUrl = config.url.replace(/\/$/, "");
    const serviceRoleKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
    if (!serviceRoleKey) {
      return {
        ok: false,
        skipped: true,
        reason: "profile_service_role_missing",
        minimalFix: "Configure SUPABASE_SERVICE_ROLE_KEY for server-brokered profile creation."
      };
    }
    const headers = {
      "apikey": serviceRoleKey,
      "Authorization": `Bearer ${serviceRoleKey}`,
      "Accept": "application/json",
      "Content-Type": "application/json"
    };

    const existing = await fetch(`${baseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(user.id)}&select=id,user_id,email,plan&limit=1`, {
      headers
    });
    const existingData = await existing.json().catch(() => []);
    if (existing.ok && Array.isArray(existingData) && existingData.length) {
      return { ok: true, created: false, profile: sanitizeProfile(existingData[0]) };
    }
    if (!existing.ok && isMissingProfileTable(existingData, existing.status)) {
      return { ok: false, skipped: true, reason: "profiles_table_missing" };
    }
    if (!existing.ok) return profileFailureStatus("profile_lookup_failed", existing.status, existingData);

    const created = await fetch(`${baseUrl}/rest/v1/profiles`, {
      method: "POST",
      headers: {
        ...headers,
        "Prefer": "return=minimal"
      },
      body: JSON.stringify({
        user_id: user.id,
        email: user.email || ""
      })
    });
    const createdData = await created.json().catch(() => ({}));
    if (created.ok) return { ok: true, created: true };
    if (created.status === 409) {
      const afterConflict = await fetch(`${baseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(user.id)}&select=id,user_id,email,plan&limit=1`, {
        headers
      });
      const afterConflictData = await afterConflict.json().catch(() => []);
      if (afterConflict.ok && Array.isArray(afterConflictData) && afterConflictData.length) {
        return { ok: true, created: false, profile: sanitizeProfile(afterConflictData[0]) };
      }
      return { ok: true, created: false };
    }
    if (isMissingProfileTable(createdData, created.status)) {
      return { ok: false, skipped: true, reason: "profiles_table_missing" };
    }
    return profileFailureStatus("profile_create_failed", created.status, createdData);
  } catch (error) {
    return {
      ok: false,
      skipped: true,
      reason: "profile_create_failed",
      cause: error.message || "Profile creation failed.",
      minimalFix: "Check that the Supabase migration has been applied and that the profiles table allows authenticated users to insert their own user_id."
    };
  }
}

function sanitizeProfile(profile) {
  if (!profile || typeof profile !== "object") return null;
  return {
    id: profile.id || "",
    user_id: profile.user_id || "",
    email: profile.email || "",
    plan: profile.plan || "free"
  };
}

function isMissingProfileTable(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  return statusCode === 404 || text.includes("profiles") && (text.includes("not found") || text.includes("does not exist"));
}

function mapAuthError(message) {
  const lower = String(message || "").toLowerCase();
  if (lower.includes("already") && lower.includes("registered")) return "That email is already registered. Try logging in instead.";
  if (lower.includes("user already registered")) return "That email is already registered. Try logging in instead.";
  if (lower.includes("invalid email")) return "Enter a valid email address.";
  if (lower.includes("password") && (lower.includes("weak") || lower.includes("at least") || lower.includes("short"))) return "Password is too weak. Use at least 8 characters.";
  if (lower.includes("signup") && lower.includes("disabled")) return "Email/password signup is disabled in Supabase. Enable it in Authentication -> Sign In / Providers.";
  if (lower.includes("email not confirmed") || lower.includes("not confirmed")) return "Email confirmation required. Check your inbox, then log in.";
  if (lower.includes("rate limit") || lower.includes("only request this") || lower.includes("security purposes")) return "Confirmation email was requested too recently. Wait a minute, then try again.";
  if (lower.includes("smtp") || lower.includes("email provider")) return "Supabase could not send the confirmation email. Check the Auth email provider or SMTP settings.";
  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) return "Wrong email or password.";
  if (lower.includes("network") || lower.includes("failed to fetch")) return "Network error. Check the local server and Supabase settings.";
  return message || "Supabase auth failed.";
}

function mapHttpAuthError(statusCode, message) {
  if (statusCode === 404) {
    return "Supabase Auth endpoint returned 404. Check NEXT_PUBLIC_SUPABASE_URL is the project API URL from Supabase Project Settings -> API, for example https://YOUR_PROJECT_REF.supabase.co.";
  }
  return mapAuthError(message);
}

function profileFailureStatus(reason, statusCode, data) {
  return {
    ok: false,
    skipped: true,
    reason: isRlsFailure(data, statusCode) ? "profile_rls_rejected" : reason,
    cause: safeProfileCause(data, statusCode),
    minimalFix: profileMinimalFix(data, statusCode)
  };
}

function safeProfileCause(data, statusCode) {
  if (!data || typeof data !== "object") return `Supabase profile request failed with HTTP ${statusCode}.`;
  return data.message || data.hint || `Supabase profile request failed with HTTP ${statusCode}.`;
}

function profileMinimalFix(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  if (statusCode === 401 || statusCode === 403 || text.includes("row-level security") || text.includes("permission denied")) {
    return "Apply the profiles RLS migration: grant SELECT/INSERT to authenticated and add profiles_select_own/profiles_insert_own policies using auth.uid() = user_id.";
  }
  if (isMissingProfileTable(data, statusCode)) {
    return "Apply the Supabase migration that creates public.profiles before testing profile creation.";
  }
  return "Check the Supabase REST response, profiles table columns, grants, and RLS policies.";
}

function isRlsFailure(data, statusCode) {
  const text = JSON.stringify(data || {}).toLowerCase();
  return statusCode === 401 ||
    statusCode === 403 ||
    text.includes("row-level security") ||
    text.includes("permission denied");
}

function accessCodeError(status = {}) {
  const cleanStatus = String(status.status || "").toLowerCase();
  const message = status.message || "Enter a valid access code to create a RoleSift account.";
  const error = new Error(message);
  error.code = "ACCESS_CODE_REQUIRED";
  error.statusCode = 400;

  if (cleanStatus === "invalid" || cleanStatus === "expired") {
    error.code = "ACCESS_CODE_INVALID_OR_EXPIRED";
    error.statusCode = 403;
  } else if (cleanStatus === "inactive") {
    error.code = "ACCESS_CODE_DISABLED";
    error.statusCode = 403;
  } else if (cleanStatus === "fully_redeemed") {
    error.code = "ACCESS_CODE_USAGE_LIMIT_REACHED";
    error.statusCode = 409;
  } else if (cleanStatus === "unavailable" || cleanStatus === "not_applied") {
    error.code = "ACCESS_CODE_UNAVAILABLE";
    error.statusCode = 503;
  }

  return error;
}

function badRequest(message, code = "") {
  const error = new Error(message);
  error.statusCode = 400;
  if (code) error.code = code;
  return error;
}

function authErrorStatusCode(error) {
  const statusCode = Number(error?.statusCode || 500);
  return [400, 401, 403, 409, 413, 429, 502, 503, 504].includes(statusCode) ? statusCode : 500;
}

function authErrorCode(error, statusCode) {
  if (statusCode >= 500) return error?.code || "AUTH_SERVICE_ERROR";
  return error?.code || error?.message || "Auth request failed.";
}

function authErrorMessage(error, statusCode) {
  if (statusCode >= 500) return "Authentication is temporarily unavailable. Please try again.";
  return error?.message || "Auth request failed.";
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_AUTH_BODY_BYTES) {
        const error = new Error("Request body is too large.");
        error.statusCode = 413;
        reject(error);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        const error = new Error("Request body must be valid JSON.");
        error.statusCode = 400;
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function setJsonHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowedOrigin = allowedCorsOrigin(origin);
  if (allowedOrigin) {
    res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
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
  handleAuthRoute,
  createUserProfileIfMissing,
  proxyAuthRequest,
  __test: {
    authErrorCode,
    authErrorMessage,
    authErrorStatusCode,
    createPasswordRecoveryState,
    verifyPasswordRecoveryState
  }
};
