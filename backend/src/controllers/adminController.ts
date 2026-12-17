import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../middlewares/auth";
import { adminService } from "../services/adminService";

const statusSchema = z.object({
  isDisabled: z.boolean(),
});

export const adminController = {
  async listUsers(_req: AuthenticatedRequest, res: Response) {
    const overview = await adminService.getUsersOverview();
    res.json(overview);
  },

  async updateUserStatus(req: AuthenticatedRequest, res: Response) {
    const { isDisabled } = statusSchema.parse(req.body);
    const result = await adminService.setUserDisabled(
      req.user!,
      String(req.params.id),
      isDisabled
    );
    res.json(result);
  },
};
