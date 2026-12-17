import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env";
import { AppError } from "../utils/errors";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      code: "VALIDATION_ERROR",
      message: err.issues[0]?.message || "Invalid request payload.",
      details: err.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    return;
  }

  // MongoDB duplicate key error
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  ) {
    res.status(409).json({
      code: "DUPLICATE_RESOURCE",
      message: "A record with this unique value already exists.",
    });
    return;
  }

  // Mongoose invalid ObjectId
  if (err instanceof Error && err.name === "CastError") {
    res.status(400).json({
      code: "INVALID_ID",
      message: "Invalid resource identifier.",
    });
    return;
  }

  console.error("[Unhandled API Error]", err);
  res.status(500).json({
    code: "INTERNAL_ERROR",
    message: env.isProd
      ? "An unexpected error occurred."
      : err instanceof Error
        ? err.message
        : "Internal server error",
  });
}
