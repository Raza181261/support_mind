import { Router } from "express";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { authenticate, authorize } from "../auth/auth.middleware";
import { getTenantController } from "./tenants.controller";

const router = Router();

router.get(
  "/",
  authenticate,
  authorize("admin"),
  asyncHandler(getTenantController),
);

export default router;
