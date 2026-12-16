import { Router } from "express";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { validateBody } from "../../shared/middleware/validate";
import { authenticate, authorize } from "../auth/auth.middleware";
import { createUserSchema } from "./users.schemas";
import {
  createUserController,
  listUsersController,
  deleteUserController,
} from "./users.controller";

const router = Router();

// Every route in this feature is admin-only
router.use(authenticate, authorize("admin"));

router.post(
  "/",
  validateBody(createUserSchema),
  asyncHandler(createUserController),
);
router.get("/", asyncHandler(listUsersController));
router.delete("/:id", asyncHandler(deleteUserController));

export default router;
