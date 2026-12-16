import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { authenticate, authorize } from '../auth/auth.middleware';
import { accountController, disconnectController } from './oauth.controller';

const router = Router();

router.use(authenticate, authorize('admin', 'agent'));

router.get('/', asyncHandler(accountController));
router.delete('/google', asyncHandler(disconnectController));

export default router;