import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middlewares/auth";
import { websiteService } from "../services/websiteService";

const scheduleEnum = z.enum(["daily", "hourly", "every_15m"]);

const createWebsiteSchema = z.object({
  name: z.string().trim().min(1, "Website name is required").max(120),
  url: z.string().trim().min(4, "Website URL is required"),
  schedule: scheduleEnum.default("daily"),
});

const updateWebsiteSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  schedule: scheduleEnum.optional(),
  isActive: z.boolean().optional(),
});

export const websiteController = {
  async list(req: AuthenticatedRequest, res: Response) {
    const websites = await websiteService.listForUser(req.user!);
    res.json({ websites });
  },

  async getDetail(req: AuthenticatedRequest, res: Response) {
    const detail = await websiteService.getDetailForUser(
      req.user!,
      String(req.params.id)
    );
    res.json(detail);
  },

  async create(req: AuthenticatedRequest, res: Response) {
    const parsed = createWebsiteSchema.parse(req.body);
    const website = await websiteService.createForUser(req.user!, parsed);
    res.status(201).json({ website });
  },

  async update(req: AuthenticatedRequest, res: Response) {
    const parsed = updateWebsiteSchema.parse(req.body);
    const website = await websiteService.updateForUser(
      req.user!,
      String(req.params.id),
      parsed
    );
    res.json({ website });
  },

  async remove(req: AuthenticatedRequest, res: Response) {
    const result = await websiteService.deleteForUser(
      req.user!,
      String(req.params.id)
    );
    res.json(result);
  },

  async triggerAudit(req: AuthenticatedRequest, res: Response) {
    const result = await websiteService.triggerManualAudit(
      req.user!,
      String(req.params.id)
    );
    res.status(202).json(result);
  },
};
