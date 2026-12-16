import { Router } from 'express';
import { z } from 'zod';
import { rateLimit, byIp } from '../../shared/middleware/rateLimit';
import { validateBody } from '../../shared/middleware/validate';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { RULES } from '../../shared/utils/rateLimitRules';
import { authenticate } from '../auth/auth.middleware';
import { callbackController, linkStartController, providersController, startController } from './oauth.controller';

// "link" is not allowed here: it needs a logged-in user, so it has its own route
const startSchema = z.discriminatedUnion('intent', [
  z.object({ intent: z.literal('login') }),
  z.object({
    intent: z.literal('register'),
    companyName: z.string().trim().min(2, 'Company name is too short').max(100),
  }),
]);

const router = Router();

router.get('/providers', asyncHandler(providersController));
router.post('/google/start', rateLimit(RULES.oauthStart, byIp), validateBody(startSchema), asyncHandler(startController));
router.post('/google/link-start', authenticate, rateLimit(RULES.oauthStart, byIp), asyncHandler(linkStartController));
router.get('/google/callback', rateLimit(RULES.oauthCallback, byIp), asyncHandler(callbackController));

export default router;