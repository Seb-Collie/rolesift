import dotenv from "dotenv";
import { createRequire } from "node:module";
import http from "node:http";

dotenv.config({ path: ".env.local" });

const require = createRequire(import.meta.url);
const { handleStripeWebhook } = require("./api/stripe-webhook");

const PORT = Number(process.env.STRIPE_WEBHOOK_PORT || 4242);
const HOST = process.env.STRIPE_WEBHOOK_HOST || "127.0.0.1";

logStartupEnvStatus();

const server = http.createServer(async (req, res) => {
  const pathname = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`).pathname;
  if (pathname !== "/webhook") {
    sendJson(res, 404, { received: false });
    return;
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    sendJson(res, 405, { received: false });
    return;
  }

  try {
    await handleStripeWebhook(req, res);
  } catch (error) {
    if (!res.headersSent) sendJson(res, Number(error?.statusCode || 500), { received: false });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Stripe webhook server running on http://${HOST}:${PORT}/webhook`);
});

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function logStartupEnvStatus() {
  const status = {
    STRIPE_SECRET_KEY: Boolean(process.env.STRIPE_SECRET_KEY),
    STRIPE_WEBHOOK_SECRET: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    NEXT_PUBLIC_SUPABASE_URL: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)
  };
  console.log(`Stripe webhook env status ${JSON.stringify(status)}`);
}
