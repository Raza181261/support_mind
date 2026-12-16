import { Router } from "express";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { validateBody } from "../../shared/middleware/validate";
import {
  rateLimit,
  byIp,
  byIpAndEmail,
} from "../../shared/middleware/rateLimit";
import { RULES } from "../../shared/utils/rateLimitRules";
import { authenticate } from "./auth.middleware";
import { registerTenantSchema, loginSchema } from "./auth.schemas";
import {
  registerTenantController,
  loginController,
  refreshController,
  logoutController,
  meController,
} from "./auth.controller";

const router = Router();

router.post(
  "/register-tenant",
  rateLimit(RULES.register, byIp),
  validateBody(registerTenantSchema),
  asyncHandler(registerTenantController),
);
router.post(
  "/login",
  validateBody(loginSchema),
  rateLimit(RULES.login, byIpAndEmail),
  asyncHandler(loginController),
);
router.post("/refresh", asyncHandler(refreshController));
router.post("/logout", asyncHandler(logoutController));
router.get("/me", authenticate, asyncHandler(meController));

export default router;
