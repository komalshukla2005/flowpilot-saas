import type { NextFunction, Request, Response } from "express";
import { UserModel, type IUser, type UserRole } from "../data/models/User";
import { verifyAccessToken } from "../services/authService";
import { AppError } from "../utils/errors";

export interface AuthenticatedRequest extends Request {
  user?: IUser;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
    }

    const token = authHeader.slice(7).trim();
    const payload = verifyAccessToken(token);

    const user = await UserModel.findById(payload.sub);
    if (!user) {
      throw new AppError("User account not found.", 401, "UNAUTHORIZED");
    }

    if (user.isDisabled) {
      throw new AppError(
        "Your account has been disabled by an administrator.",
        403,
        "ACCOUNT_DISABLED"
      );
    }

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): void => {
    if (!req.user) {
      next(new AppError("Authentication required.", 401, "UNAUTHORIZED"));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(
        new AppError(
          "You do not have permission to perform this action.",
          403,
          "FORBIDDEN"
        )
      );
      return;
    }
    next();
  };
}
