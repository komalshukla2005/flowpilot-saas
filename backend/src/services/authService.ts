import bcrypt from "bcryptjs";
import jwt, { type SignOptions } from "jsonwebtoken";
import { env } from "../config/env";
import {
  UserModel,
  serializeUser,
  type IUser,
  type UserRole,
} from "../data/models/User";
import { RefreshTokenModel } from "../data/models/RefreshToken";
import { PasswordResetTokenModel } from "../data/models/PasswordResetToken";
import { AppError } from "../utils/errors";
import { randomToken, sha256 } from "../utils/crypto";
import { emailService } from "./emailService";

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
  type: "access";
}

interface RefreshJwtPayload {
  sub: string;
  jti: string;
  familyId: string;
  type: "refresh";
}

export function signAccessToken(user: IUser): string {
  const payload: AccessTokenPayload = {
    sub: String(user._id),
    role: user.role,
    type: "access",
  };
  return jwt.sign(payload, env.jwtAccessSecret, {
    expiresIn: env.jwtAccessExpiresIn as SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
    if (decoded.type !== "access" || !decoded.sub) {
      throw new AppError("Invalid access token.", 401, "INVALID_TOKEN");
    }
    return decoded;
  } catch {
    throw new AppError("Access token expired or invalid.", 401, "UNAUTHORIZED");
  }
}

async function issueSessionTokens(
  user: IUser,
  meta: { familyId?: string; userAgent?: string; ipAddress?: string } = {}
): Promise<{ accessToken: string; refreshToken: string; refreshExpiresAt: Date }> {
  const familyId = meta.familyId || randomToken(16);
  const jti = randomToken(16);
  const refreshExpiresAt = new Date(
    Date.now() + env.jwtRefreshExpiresDays * 24 * 60 * 60 * 1000
  );

  const refreshPayload: RefreshJwtPayload = {
    sub: String(user._id),
    jti,
    familyId,
    type: "refresh",
  };

  const refreshToken = jwt.sign(refreshPayload, env.jwtRefreshSecret, {
    expiresIn: `${env.jwtRefreshExpiresDays}d`,
  });

  await RefreshTokenModel.create({
    userId: user._id,
    tokenHash: sha256(refreshToken),
    familyId,
    expiresAt: refreshExpiresAt,
    userAgent: meta.userAgent,
    ipAddress: meta.ipAddress,
  });

  const accessToken = signAccessToken(user);
  return { accessToken, refreshToken, refreshExpiresAt };
}

export const authService = {
  async signup(input: { name: string; email: string; password: string }) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError(
        "An account with this email already exists.",
        409,
        "EMAIL_EXISTS"
      );
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const user = await UserModel.create({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: "user",
      plan: "free",
      subscriptionStatus: "active",
    });

    return {
      user: serializeUser(user),
      message: "Account created successfully. Please sign in.",
    };
  },

  async login(input: {
    email: string;
    password: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    const normalizedEmail = input.email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });
    if (!user) {
      throw new AppError(
        "Invalid email or password.",
        401,
        "INVALID_CREDENTIALS"
      );
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new AppError(
        "Invalid email or password.",
        401,
        "INVALID_CREDENTIALS"
      );
    }

    if (user.isDisabled) {
      throw new AppError(
        "Your account has been disabled by an administrator.",
        403,
        "ACCOUNT_DISABLED"
      );
    }

    const tokens = await issueSessionTokens(user, {
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

    return {
      user: serializeUser(user),
      ...tokens,
    };
  },

  /**
   * Implements refresh token rotation with reuse detection:
   * - Valid active token -> revoke old token, issue new token pair in same family.
   * - Replayed (already revoked) token -> revoke entire family to stop token theft.
   */
  async rotateRefreshToken(input: {
    refreshToken: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    let payload: RefreshJwtPayload;
    try {
      payload = jwt.verify(
        input.refreshToken,
        env.jwtRefreshSecret
      ) as RefreshJwtPayload;
    } catch {
      throw new AppError("Refresh token invalid or expired.", 401, "INVALID_REFRESH");
    }

    if (payload.type !== "refresh" || !payload.sub) {
      throw new AppError("Invalid refresh token type.", 401, "INVALID_REFRESH");
    }

    const tokenHash = sha256(input.refreshToken);
    const stored = await RefreshTokenModel.findOne({ tokenHash });

    if (!stored) {
      throw new AppError("Refresh session not found.", 401, "SESSION_NOT_FOUND");
    }

    // Reuse detection: token already rotated/revoked -> revoke entire token family!
    if (stored.revokedAt) {
      await RefreshTokenModel.updateMany(
        { familyId: stored.familyId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      throw new AppError(
        "Refresh token reuse detected. All sessions in this family were revoked.",
        401,
        "TOKEN_REUSE_DETECTED"
      );
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      throw new AppError("Refresh token expired.", 401, "REFRESH_EXPIRED");
    }

    const user = await UserModel.findById(stored.userId);
    if (!user || user.isDisabled) {
      await RefreshTokenModel.updateMany(
        { userId: stored.userId, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      throw new AppError("Account unavailable or disabled.", 403, "ACCOUNT_DISABLED");
    }

    const nextTokens = await issueSessionTokens(user, {
      familyId: stored.familyId,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

    stored.revokedAt = new Date();
    stored.replacedByTokenHash = sha256(nextTokens.refreshToken);
    await stored.save();

    return {
      user: serializeUser(user),
      ...nextTokens,
    };
  },

  async logout(refreshToken?: string) {
    if (!refreshToken) return;
    const tokenHash = sha256(refreshToken);
    await RefreshTokenModel.updateOne(
      { tokenHash, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  },

  async revokeAllUserSessions(userId: string) {
    await RefreshTokenModel.updateMany(
      { userId, revokedAt: null },
      { $set: { revokedAt: new Date() } }
    );
  },

  async forgotPassword(email: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await UserModel.findOne({ email: normalizedEmail });

    // Prevent account enumeration with uniform message
    const genericMessage =
      "If an account exists for that email, a 15-minute single-use password reset link has been sent.";

    if (!user || user.isDisabled) {
      return { message: genericMessage };
    }

    // Invalidate any older unused reset tokens for this user
    await PasswordResetTokenModel.updateMany(
      { userId: user._id, usedAt: null },
      { $set: { usedAt: new Date() } }
    );

    const rawToken = randomToken(32);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash,
      expiresAt,
    });

    const resetPath = `/reset-password?token=${rawToken}`;
    const fullResetUrl = `${env.frontendUrl}${resetPath}`;

    await emailService.send({
      to: user.email,
      subject: "FlowPilot — Reset your password (valid 15 minutes)",
      text: `Hi ${user.name},\n\nUse this single-use link within 15 minutes to reset your FlowPilot password:\n${fullResetUrl}\n\nIf you did not request this, ignore this email.`,
      actionUrl: fullResetUrl,
    });

    return {
      message: genericMessage,
      ...(env.exposeDevResetLink
        ? { devResetUrl: resetPath, devResetToken: rawToken }
        : {}),
    };
  },

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = sha256(token.trim());
    const resetRecord = await PasswordResetTokenModel.findOne({ tokenHash });

    if (
      !resetRecord ||
      resetRecord.usedAt ||
      resetRecord.expiresAt.getTime() < Date.now()
    ) {
      throw new AppError(
        "Password reset link is invalid, expired, or already used.",
        400,
        "INVALID_RESET_TOKEN"
      );
    }

    const user = await UserModel.findById(resetRecord.userId);
    if (!user) {
      throw new AppError("User account not found.", 404, "USER_NOT_FOUND");
    }

    // Mark single-use token consumed atomically
    const consumed = await PasswordResetTokenModel.findOneAndUpdate(
      { _id: resetRecord._id, usedAt: null },
      { $set: { usedAt: new Date() } }
    );
    if (!consumed) {
      throw new AppError(
        "Password reset token has already been used.",
        400,
        "TOKEN_ALREADY_USED"
      );
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();

    // Revoke all refresh tokens across devices after password change
    await this.revokeAllUserSessions(String(user._id));

    return { message: "Password updated successfully. Please sign in." };
  },
};
