import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import { db } from "./db/index.js";
import { requestId } from "./middleware/requestId.js";
import { requestLogger } from "./middleware/logger.js";
import { globalLimiter } from "./middleware/rateLimit.js";
import { errorHandler, notFoundHandler } from "./utils/errors.js";
import authRouter from "./routes/auth.js";
import customerRouter from "./routes/customer.js";
import opsRouter from "./routes/ops.js";
import garagesRouter from "./routes/garages.js";
import documentsRouter from "./routes/documents.js";
import adminRouter from "./routes/admin.js";
import agentRouter from "./routes/agent.js";
import plansRouter from "./routes/plans.js";
import publicClaimsRouter from "./routes/publicClaims.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", false);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  app.use(requestId);
  app.use(requestLogger);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Admin-Key", "X-Request-Id"],
      exposedHeaders: ["X-Request-Id"],
      maxAge: 600,
    })
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(globalLimiter);

  app.get("/api/health", (req, res) => {
    try {
      db.prepare("SELECT 1").get();
      res.json({ status: "ok", database: "ok", env: env.nodeEnv, time: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: "degraded", database: "unavailable" });
    }
  });

  app.use("/api/auth", authRouter);
  app.use("/api/customer", customerRouter);
  app.use("/api/ops", agentRouter);
  app.use("/api/ops", opsRouter);
  app.use("/api/claims", publicClaimsRouter);
  app.use("/api/plans", plansRouter);
  app.use("/api/garages", garagesRouter);
  app.use("/api/documents", documentsRouter);
  app.use("/api/admin", adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
