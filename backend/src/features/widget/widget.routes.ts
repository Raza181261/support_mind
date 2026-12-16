import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { validateBody } from '../../shared/middleware/validate';
import { rateLimit, byIp } from '../../shared/middleware/rateLimit';
import { RULES } from '../../shared/utils/rateLimitRules';
import { createSessionSchema } from './widget.schemas';
import { createSessionController } from './widget.controller';

const router = Router();

router.post(
  '/session',
  rateLimit(RULES.widgetSession, byIp),
  validateBody(createSessionSchema),
  asyncHandler(createSessionController)
);

export default router;