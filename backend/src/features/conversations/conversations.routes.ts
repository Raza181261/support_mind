import { Router } from "express";
import { asyncHandler } from "../../shared/utils/asyncHandler";
import { validateBody, validateQuery } from "../../shared/middleware/validate";
import { rateLimit, byUser } from "../../shared/middleware/rateLimit";
import { RULES } from "../../shared/utils/rateLimitRules";
import { authenticate, authorize } from "../auth/auth.middleware";
import {
  sendMessageSchema,
  listConversationsQuery,
  listMessagesQuery,
} from "./conversations.schemas";
import {
  startConversationController,
  listConversationsController,
  getConversationController,
  listMessagesController,
  sendMessageController,
  assignConversationController,
  closeConversationController,
} from "./conversations.controller";

const router = Router();

router.use(authenticate, authorize("customer", "agent", "admin"));

router.post(
  "/",
  authorize("customer"),
  asyncHandler(startConversationController),
);
router.get(
  "/",
  validateQuery(listConversationsQuery),
  asyncHandler(listConversationsController),
);
router.get("/:id", asyncHandler(getConversationController));
router.get(
  "/:id/messages",
  validateQuery(listMessagesQuery),
  asyncHandler(listMessagesController),
);
router.post(
  "/:id/messages",
  rateLimit(RULES.message, byUser),
  validateBody(sendMessageSchema),
  asyncHandler(sendMessageController),
);
router.post(
  "/:id/assign",
  authorize("agent", "admin"),
  asyncHandler(assignConversationController),
);
router.post(
  "/:id/close",
  authorize("agent", "admin"),
  asyncHandler(closeConversationController),
);

export default router;
