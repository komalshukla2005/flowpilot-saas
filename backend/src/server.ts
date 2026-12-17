import { createApp } from "./app";
import { env } from "./config/env";
import { connectDatabase } from "./data/db";
import { startAuditWorker, stopAuditWorker } from "./jobs/auditWorker";

async function bootstrap() {
  await connectDatabase();
  console.log("[MongoDB] Connected successfully.");

  await startAuditWorker();

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(
      `[FlowPilot API] Listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });

  const shutdown = async (signal: string) => {
    console.log(`[FlowPilot] Received ${signal}, shutting down gracefully…`);
    await stopAuditWorker();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("[FlowPilot] Fatal startup error:", err);
  process.exit(1);
});
