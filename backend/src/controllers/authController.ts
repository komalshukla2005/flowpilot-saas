import type { Request, Response } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { serializeUser } from "../data/models/User";
import type { AuthenticatedRequest } from "../middlewares/auth";
import { authService } from "../services/authService";
import { AppError } from "../utils/errors";

const REFRESH_COOKIE_NAME = "fp_refresh_token";

function setRefreshCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? "none" : "lax",
    expires: expiresAt,
    path: "/api/v1/auth",
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.isProd,
    sameSite: env.isProd ? "none" : "lax",
    path: "/api/v1/auth",
  });
}

const signupSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Enter a valid email address"),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

const forgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
});

const resetSchema = z.object({
  token: z.string().trim().min(10, "Reset token is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(128),
});

export const authController = {
  async signup(req: Request, res: Response) {
    const parsed = signupSchema.parse(req.body);
    const result = await authService.signup(parsed);
    res.status(201).json({
      user: result.user,
      message: result.message,
    });
  },

  async login(req: Request, res: Response) {
    const parsed = loginSchema.parse(req.body);
    const result = await authService.login({
      ...parsed,
      userAgent: req.get("user-agent"),
      ipAddress: req.ip,
    });
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
    });
  },

  async refresh(req: Request, res: Response) {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as
      | string
      | undefined;
    const bodyToken =
      typeof req.body?.refreshToken === "string"
        ? req.body.refreshToken
        : undefined;
    const refreshToken = cookieToken || bodyToken;

    if (!refreshToken) {
      throw new AppError("Refresh token missing.", 401, "NO_REFRESH_TOKEN");
    }

    try {
      const result = await authService.rotateRefreshToken({
        refreshToken,
        userAgent: req.get("user-agent"),
        ipAddress: req.ip,
      });
      setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      res.json({
        user: result.user,
        accessToken: result.accessToken,
      });
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  },

  async logout(req: Request, res: Response) {
    const refreshToken = req.cookies?.[REFRESH_COOKIE_NAME] as
      | string
      | undefined;
    await authService.logout(refreshToken);
    clearRefreshCookie(res);
    res.json({ message: "Logged out successfully." });
  },

  async me(req: AuthenticatedRequest, res: Response) {
    res.json({ user: serializeUser(req.user!) });
  },

  async forgotPassword(req: Request, res: Response) {
    const { email } = forgotSchema.parse(req.body);
    const result = await authService.forgotPassword(email);
    res.json(result);
  },

  async resetPassword(req: Request, res: Response) {
    const { token, newPassword } = resetSchema.parse(req.body);
    const result = await authService.resetPassword(token, newPassword);
    res.json(result);
  },
};
