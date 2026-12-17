import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "./config/env";
import { authRouter } from "./routes/authRoutes";
import { websiteRouter } from "./routes/websiteRoutes";
import { billingRouter } from "./routes/billingRoutes";
import { adminRouter } from "./routes/adminRoutes";
import { billingController } from "./controllers/billingController";
import { errorHandler } from "./middlewares/errorHandler";
import { asyncHandler } from "./utils/errors";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl.split(",").map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(cookieParser());

  // Webhook endpoint MUST receive raw Buffer BEFORE express.json() for HMAC verification
  app.post(
    "/api/v1/billing/webhook",
    express.raw({ type: "application/json", limit: "256kb" }),
    asyncHandler(billingController.handleWebhook)
  );

  app.use(express.json({ limit: "256kb" }));

  // Auth rate limiter to mitigate brute-force / credential stuffing
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: "RATE_LIMITED",
      message: "Too many authentication requests. Please try again later.",
    },
  });

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "flowpilot-backend",
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/v1/auth", authLimiter, authRouter);
  app.use("/api/v1/websites", websiteRouter);
  app.use("/api/v1/billing", billingRouter);
  app.use("/api/v1/admin", adminRouter);

  app.use((_req, res) => {
    res.status(404).json({ code: "NOT_FOUND", message: "Route not found." });
  });

  app.use(errorHandler);

  return app;
}
