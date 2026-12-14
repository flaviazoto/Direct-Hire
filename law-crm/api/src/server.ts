import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { config } from "./lib/config";
import { requireAuth } from "./lib/auth";
import { errorHandler } from "./lib/http";
import { runHousekeeping } from "./lib/signing";
import auth from "./routes/auth";
import clients from "./routes/clients";
import templates from "./routes/templates";
import documents from "./routes/documents";
import fees from "./routes/fees";
import invoices from "./routes/invoices";
import dashboard from "./routes/dashboard";
import sign from "./routes/sign";
import verify from "./routes/verify";

export function createApp() {
  const app = express();
  // The web app proxies /api to us; trust that one hop so req.ip is the visitor's address.
  app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS ?? 1));
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const api = express.Router();
  api.get("/health", (_req, res) => res.json({ ok: true }));
  api.use(auth);
  api.use(sign);
  api.use(verify);
  api.use(requireAuth, clients, templates, documents, fees, invoices, dashboard);
  app.use("/api", api);
  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  createApp().listen(config.port, () => console.log(`Law CRM API on http://localhost:${config.port}`));
  if (!config.disableScheduler) {
    const tick = () => runHousekeeping().catch((e) => console.error("Housekeeping failed:", e));
    setTimeout(tick, 10_000);
    setInterval(tick, 60 * 60_000);
  }
}
