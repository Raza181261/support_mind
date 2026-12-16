import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { validateBody, validateQuery } from '../../shared/middleware/validate';
import { authenticate, authorize } from '../auth/auth.middleware';
import { listTicketsQuery, updateTicketSchema } from './tickets.schemas';
import { listController, updateController } from './tickets.controller';

const router = Router();

router.use(authenticate, authorize('admin', 'agent'));

router.get('/', validateQuery(listTicketsQuery), asyncHandler(listController));
router.patch('/:id', validateBody(updateTicketSchema), asyncHandler(updateController));

export default router;