import express from "express";
import dotenv from "dotenv";
import { createRequire } from "node:module";
import { Readable } from "node:stream";

dotenv.config({ path: ".env.local" });

const require = createRequire(import.meta.url);
const { handleStripeWebhook } = require("./api/stripe-webhook");

const app = express();
const PORT = Number(process.env.STRIPE_WEBHOOK_PORT || 4242);
const HOST = process.env.STRIPE_WEBHOOK_HOST || "127.0.0.1";

logStartupEnvStatus();

app.post(
  "/webhook",
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    try {
      await handleStripeWebhook(toNodeWebhookRequest(req), toExpressResponseAdapter(res));
    } catch (error) {
      if (!res.headersSent) {
        res.status(error.statusCode || 500).json({ received: false });
      }
    }
  }
);

app.listen(PORT, HOST, () => {
  console.log(`Stripe webhook server running on http://${HOST}:${PORT}/webhook`);
});

function toNodeWebhookRequest(req) {
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || "");
  const rawReq = Readable.from([body]);
  rawReq.method = req.method;
  rawReq.url = req.originalUrl || req.url || "/webhook";
  rawReq.headers = req.headers || {};
  rawReq.socket = req.socket;
  return rawReq;
}

function toExpressResponseAdapter(res) {
  let statusCode = 200;
  return {
    get headersSent() {
      return res.headersSent;
    },
    setHeader(name, value) {
      res.setHeader(name, value);
    },
    getHeader(name) {
      return res.getHeader(name);
    },
    writeHead(nextStatusCode, headers = {}) {
      statusCode = nextStatusCode;
      for (const [name, value] of Object.entries(headers)) {
        res.setHeader(name, value);
      }
      return this;
    },
    end(body) {
      if (!res.headersSent) {
        res.status(statusCode).send(body);
      }
    }
  };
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
