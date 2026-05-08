const { getAdminAuthorization } = require("./admin-validation");
const { requireSupabaseUser } = require("./supabase-auth");

const MAX_BODY_BYTES = 16_000;
const MAX_PROMPT_CHARS = 1_600;
const DEFAULT_IMAGE_SIZE = "1024x1024";
const DEFAULT_IMAGE_FORMAT = "png";
const DEFAULT_IMAGE_TIMEOUT_MS = 60_000;
const MIN_IMAGE_TIMEOUT_MS = 5_000;
const MAX_IMAGE_TIMEOUT_MS = 110_000;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX_ATTEMPTS = 4;

const ALLOWED_IMAGE_SIZES = new Set([
  "256x256",
  "512x512",
  "1024x1024",
  "1024x1536",
  "1536x1024",
  "1024x1792",
  "1792x1024"
]);
const ALLOWED_FORMATS = new Set(["png", "jpeg", "webp"]);
const imageAttemptsByUser = new Map();

async function handleGenerateImage(req, res) {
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

  try {
    const user = await requireSupabaseUser(req);
    const admin = await getAdminAuthorization(user);
    if (!admin.allowed) {
      sendJson(res, 403, {
        ok: false,
        error: "NOT_AUTHORISED",
        message: admin.reason || "Image generation is restricted to internal admins."
      });
      return;
    }

    const rateLimit = checkImageRateLimit(user.id);
    if (!rateLimit.allowed) {
      sendJson(res, 429, {
        ok: false,
        error: "IMAGE_GENERATION_RATE_LIMITED",
        message: "Too many image generation attempts. Please wait before trying again.",
        retryAfterSeconds: rateLimit.retryAfterSeconds
      });
      return;
    }

    const payload = parseJsonBody(await readRequestBody(req));
    const input = validateImagePayload(payload);
    const result = await generateImageServerSide(input);
    sendJson(res, 200, {
      ok: true,
      image: result,
      model: input.model,
      size: input.size,
      format: input.format,
      stored: false
    });
  } catch (error) {
    const status = Number(error.statusCode || 500);
    const code = error.code || (status === 401 ? "AUTHENTICATION_REQUIRED" : status >= 500 ? "IMAGE_GENERATION_SERVICE_ERROR" : "IMAGE_GENERATION_REQUEST_FAILED");
    if (String(code).startsWith("OPENAI_IMAGE_")) {
      logSafeImageError(error);
    }
    sendJson(res, status, {
      ok: false,
      error: code,
      message: safeErrorMessage(error, status)
    });
  }
}

async function generateImageServerSide(input) {
  if (!process.env.OPENAI_API_KEY) {
    const error = new Error("Image generation backend is not configured.");
    error.statusCode = 503;
    error.code = "IMAGE_BACKEND_NOT_CONFIGURED";
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), openAIImageTimeoutMs());
  let response;
  try {
    response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(openAIImagePayload(input)),
      signal: controller.signal
    });
  } catch (error) {
    if (error?.name === "AbortError") {
      throw createOpenAIImageError("OPENAI_IMAGE_TIMEOUT", "OpenAI image generation timed out.", 504);
    }
    throw createOpenAIImageError("OPENAI_IMAGE_NETWORK_ERROR", "OpenAI image generation could not be reached from the backend.", 502);
  } finally {
    clearTimeout(timeout);
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw classifyOpenAIImageResponse(response.status, data);
  }

  return normalizeOpenAIImageResult(data, input.format);
}

function openAIImagePayload(input) {
  const body = {
    model: input.model,
    prompt: input.prompt,
    size: input.size,
    n: 1,
    response_format: "b64_json"
  };
  if (input.format && input.format !== DEFAULT_IMAGE_FORMAT && /^gpt-image/i.test(input.model)) {
    body.output_format = input.format;
  }
  return body;
}

function normalizeOpenAIImageResult(data, format) {
  const first = Array.isArray(data?.data) ? data.data[0] : null;
  if (!first) {
    throw createOpenAIImageError("OPENAI_IMAGE_EMPTY_RESPONSE", "OpenAI returned no image.", 502);
  }

  if (first.b64_json) {
    const base64 = String(first.b64_json || "");
    return {
      mime_type: mimeTypeFor(format),
      base64,
      data_url: `data:${mimeTypeFor(format)};base64,${base64}`,
      revised_prompt: safeOptionalText(first.revised_prompt, 1000)
    };
  }

  if (first.url) {
    return {
      url: String(first.url),
      mime_type: mimeTypeFor(format),
      revised_prompt: safeOptionalText(first.revised_prompt, 1000)
    };
  }

  throw createOpenAIImageError("OPENAI_IMAGE_BAD_RESPONSE", "OpenAI returned an image response the backend could not parse.", 502);
}

function validateImagePayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    const error = new Error("Request body must be a JSON object.");
    error.statusCode = 400;
    error.code = "INVALID_IMAGE_REQUEST";
    throw error;
  }

  const prompt = cleanPrompt(payload.prompt);
  const size = cleanImageSize(payload.size);
  const format = cleanImageFormat(payload.format || payload.output_format || payload.outputFormat);
  const model = openAIImageModel();

  if (!model) {
    const error = new Error("Image generation model is not configured. Set OPENAI_IMAGE_MODEL server-side.");
    error.statusCode = 503;
    error.code = "IMAGE_MODEL_NOT_CONFIGURED";
    throw error;
  }

  return { prompt, size, format, model };
}

function openAIImageModel() {
  return String(
    process.env.OPENAI_IMAGE_MODEL ||
    process.env.OPENAI_IMAGE_GENERATION_MODEL ||
    process.env.OPENAI_MODEL_IMAGE ||
    process.env.OPENAI_ASSET_IMAGE_MODEL ||
    "gpt-image-2"
  ).trim();
}

function cleanPrompt(value) {
  const prompt = String(value || "").replace(/\s+/g, " ").trim();
  if (prompt.length < 12) {
    const error = new Error("Prompt must be at least 12 characters.");
    error.statusCode = 400;
    error.code = "IMAGE_PROMPT_TOO_SHORT";
    throw error;
  }
  if (prompt.length > MAX_PROMPT_CHARS) {
    const error = new Error(`Prompt must be ${MAX_PROMPT_CHARS} characters or fewer.`);
    error.statusCode = 400;
    error.code = "IMAGE_PROMPT_TOO_LONG";
    throw error;
  }
  return prompt;
}

function cleanImageSize(value) {
  const size = String(value || DEFAULT_IMAGE_SIZE).trim().toLowerCase();
  if (!ALLOWED_IMAGE_SIZES.has(size)) {
    const error = new Error(`Unsupported image size. Use one of: ${Array.from(ALLOWED_IMAGE_SIZES).join(", ")}.`);
    error.statusCode = 400;
    error.code = "IMAGE_SIZE_UNSUPPORTED";
    throw error;
  }
  return size;
}

function cleanImageFormat(value) {
  const format = String(value || DEFAULT_IMAGE_FORMAT).trim().toLowerCase().replace("jpg", "jpeg");
  if (!ALLOWED_FORMATS.has(format)) {
    const error = new Error("Unsupported image format. Use png, jpeg, or webp.");
    error.statusCode = 400;
    error.code = "IMAGE_FORMAT_UNSUPPORTED";
    throw error;
  }
  return format;
}

function classifyOpenAIImageResponse(status, data) {
  const providerType = String(data?.error?.type || data?.error?.code || "").toLowerCase();
  if (status === 401 || status === 403) return createOpenAIImageError("OPENAI_IMAGE_AUTH_FAILED", "OpenAI rejected the server credentials or model access.", 502, status, providerType);
  if (status === 404 || providerType.includes("model")) return createOpenAIImageError("OPENAI_IMAGE_MODEL_NOT_FOUND", "OpenAI could not find or access the configured image model.", 502, status, providerType);
  if (status === 429) return createOpenAIImageError("OPENAI_IMAGE_RATE_LIMITED", "OpenAI rate-limited the image generation request. Try again shortly.", 429, status, providerType);
  if (status >= 500) return createOpenAIImageError("OPENAI_IMAGE_PROVIDER_UNAVAILABLE", "OpenAI image generation is temporarily unavailable.", 502, status, providerType);
  return createOpenAIImageError("OPENAI_IMAGE_REQUEST_REJECTED", "OpenAI rejected the image generation request. Check the image model, prompt, size, and format.", 400, status, providerType);
}

function createOpenAIImageError(code, message, statusCode = 502, providerStatus = 0, providerErrorType = "") {
  const error = new Error(message);
  error.code = code;
  error.statusCode = statusCode;
  error.providerStatus = providerStatus;
  error.providerErrorType = providerErrorType;
  return error;
}

function checkImageRateLimit(userId) {
  const now = Date.now();
  const key = String(userId || "anonymous");
  const retained = (imageAttemptsByUser.get(key) || []).filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);
  if (retained.length >= RATE_LIMIT_MAX_ATTEMPTS) {
    imageAttemptsByUser.set(key, retained);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((RATE_LIMIT_WINDOW_MS - (now - retained[0])) / 1000))
    };
  }
  retained.push(now);
  imageAttemptsByUser.set(key, retained);
  return { allowed: true };
}

async function readRequestBody(req) {
  let total = 0;
  const chunks = [];
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      error.code = "IMAGE_BODY_TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseJsonBody(rawBody) {
  if (!rawBody) return {};
  try {
    return JSON.parse(rawBody);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    error.code = "INVALID_JSON";
    throw error;
  }
}

function openAIImageTimeoutMs() {
  const configured = Number(process.env.OPENAI_IMAGE_TIMEOUT_MS || process.env.OPENAI_TIMEOUT_MS || DEFAULT_IMAGE_TIMEOUT_MS);
  if (!Number.isFinite(configured)) return DEFAULT_IMAGE_TIMEOUT_MS;
  return Math.max(MIN_IMAGE_TIMEOUT_MS, Math.min(MAX_IMAGE_TIMEOUT_MS, Math.round(configured)));
}

function mimeTypeFor(format) {
  if (format === "jpeg") return "image/jpeg";
  if (format === "webp") return "image/webp";
  return "image/png";
}

function safeOptionalText(value, maxLength) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function safeErrorMessage(error, statusCode) {
  if (statusCode === 401) return "Log in before generating internal assets.";
  if (statusCode === 403) return error.message || "Image generation is restricted to internal admins.";
  if (statusCode === 429) return error.message || "Too many image generation attempts. Please wait before trying again.";
  if (statusCode < 500) return error.message || "Image generation request could not be processed.";
  return error.message || "Image generation is temporarily unavailable.";
}

function logSafeImageError(error) {
  console.warn("RoleSift image generation error", JSON.stringify({
    code: error.code || "",
    providerStatus: Number(error.providerStatus || 0),
    providerErrorType: String(error.providerErrorType || "").slice(0, 120)
  }));
}

function setCorsHeaders(req, res) {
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

function allowedCorsOrigin(origin) {
  if (!origin) return "*";
  const configured = String(process.env.ROLESIFT_ALLOWED_ORIGINS || process.env["ROLE" + "CHECK_ALLOWED_ORIGINS"] || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length && configured.includes(origin)) return origin;
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
  return "";
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

module.exports = {
  handleGenerateImage,
  validateImagePayload,
  openAIImageModel
};
