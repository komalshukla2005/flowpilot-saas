import { Router } from "express";
import { websiteController } from "../controllers/websiteController";
import { requireAuth } from "../middlewares/auth";
import { asyncHandler } from "../utils/errors";

export const websiteRouter = Router();

websiteRouter.use(requireAuth);

websiteRouter.get("/", asyncHandler(websiteController.list));
websiteRouter.get("/:id", asyncHandler(websiteController.getDetail));
websiteRouter.post("/", asyncHandler(websiteController.create));
websiteRouter.patch("/:id", asyncHandler(websiteController.update));
websiteRouter.delete("/:id", asyncHandler(websiteController.remove));
websiteRouter.post("/:id/audit", asyncHandler(websiteController.triggerAudit));
