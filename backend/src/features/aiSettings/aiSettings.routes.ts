import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { validateBody } from '../../shared/middleware/validate';
import { authenticate, authorize } from '../auth/auth.middleware';
import { aiSettingsSchema } from './aiSettings.schemas';
import { getController, saveController } from './aiSettings.controller';

const router = Router();

router.use(authenticate, authorize('admin'));

router.get('/settings', asyncHandler(getController));
router.put('/settings', validateBody(aiSettingsSchema), asyncHandler(saveController));

export default router;