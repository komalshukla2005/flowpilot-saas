import dotenv from "dotenv";

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT || 5000),
  frontendUrl: (process.env.FRONTEND_URL || "http://localhost:3000").replace(
    /\/$/,
    ""
  ),
  mongodbUri:
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/flowpilot",

  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || "dev-only-access-secret-change-me",
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || "dev-only-refresh-secret-change-me",
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
  jwtRefreshExpiresDays: Number(process.env.JWT_REFRESH_EXPIRES_DAYS || 7),

  razorpayKeyId: process.env.RAZORPAY_KEY_ID || "",
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || "",
  razorpayWebhookSecret:
    process.env.RAZORPAY_WEBHOOK_SECRET || "flowpilot_webhook_dev_secret",

  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-3.1-flash-lite-preview",

  pagespeedApiKey: process.env.PAGESPEED_API_KEY || "",

  exposeDevResetLink:
    process.env.EXPOSE_DEV_RESET_LINK === "true" ||
    process.env.NODE_ENV !== "production",
};
