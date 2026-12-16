import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/asyncHandler';
import { validateBody } from '../../shared/middleware/validate';
import { rateLimit, byUser } from '../../shared/middleware/rateLimit';
import { RULES } from '../../shared/utils/rateLimitRules';
import { authenticate, authorize } from '../auth/auth.middleware';
import { searchSchema } from './knowledge.schemas';
import { handleUpload } from './knowledge.upload';
import {
  uploadController,
  listController,
  deleteController,
  reindexController,
  searchController,
} from './knowledge.controller';

const router = Router();

// Staff only. Agents can look and search; only admins change the knowledge base.
router.use(authenticate, authorize('admin', 'agent'));

router.get('/sources', asyncHandler(listController));
router.post(
  '/sources',
  authorize('admin'),
  rateLimit(RULES.upload, byUser),
  handleUpload,
  asyncHandler(uploadController)
);
router.delete('/sources/:id', authorize('admin'), asyncHandler(deleteController));
router.post('/sources/:id/reindex', authorize('admin'), asyncHandler(reindexController));
router.post(
  '/search',
  rateLimit(RULES.knowledgeSearch, byUser),
  validateBody(searchSchema),
  asyncHandler(searchController)
);

export default router;