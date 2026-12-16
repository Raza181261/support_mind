// import { Router } from 'express';
// import { healthController } from './health.controller';

// const router = Router();

// router.get('/', healthController);

// export default router;



import { Router } from 'express';
import { healthController } from './health.controller';

const router = Router();

// Liveness: "is the process running?" (no database)
router.get('/live', (_req, res) => {
  res.json({ status: 'ok' });
});
// Readiness: "can it do its job?" (checks the database)
router.get('/', healthController);

export default router;