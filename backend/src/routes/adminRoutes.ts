import { Router } from "express";
import { adminController } from "../controllers/adminController";
import { requireAuth, requireRole } from "../middlewares/auth";
import { asyncHandler } from "../utils/errors";

export const adminRouter = Router();

adminRouter.use(requireAuth, requireRole("admin"));

adminRouter.get("/users", asyncHandler(adminController.listUsers));
adminRouter.patch(
  "/users/:id/status",
  asyncHandler(adminController.updateUserStatus)
);
