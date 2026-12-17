import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { hmacSha256, timingSafeEqualHex } from "../utils/crypto";

describe("API Health & Webhook Authenticity", () => {
  const app = createApp();

  it("returns 200 on GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("rejects webhooks with invalid HMAC signatures", async () => {
    const res = await request(app)
      .post("/api/v1/billing/webhook")
      .set("Content-Type", "application/json")
      .set("x-flowpilot-signature", "tampered_signature")
      .send(JSON.stringify({ event: "payment.succeeded", userId: "123" }));

    expect(res.status).toBe(401);
    expect(res.body.code).toBe("INVALID_WEBHOOK_SIGNATURE");
  });

  it("validates constant-time HMAC digests", () => {
    const sig = hmacSha256('{"event":"payment.captured"}', "secret123");
    expect(timingSafeEqualHex(sig, sig)).toBe(true);
    expect(timingSafeEqualHex(sig, `${sig.slice(0, -1)}0`)).toBe(false);
  });
});
