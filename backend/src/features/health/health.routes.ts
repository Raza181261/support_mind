// import { Router } from 'express';
// import { healthController } from './health.controller';

// const router = Router();

// router.get('/', healthController);

// export default router;



import { Router } from 'express';
import { env } from '../../config/env';
import { TOPICS } from '../../config/kafka';
import { isConsumerReady } from '../../config/kafkaConsumer';
import { isIngestionWorkerReady } from '../knowledge/ingestion.worker';
import { healthController } from './health.controller';

const router = Router();

// Liveness: "is the process running?" (no database)
router.get('/live', (_req, res) => {
  res.json({ status: 'ok' });
});
// Readiness: "can it do its job?" (checks the database)
router.get('/', healthController);
router.get('/ready', (req, res, next) => {
  const aiReady =
    !env.aiEnabled ||
    isConsumerReady(env.aiConsumerGroup, TOPICS.messageCreated);
  const ingestionReady =
    !env.ingestionWorkerEnabled || isIngestionWorkerReady();
  const workersReady = aiReady && ingestionReady;
  if (env.workersInApi && !workersReady) {
    return res.status(503).json({ status: 'starting', aiReady, ingestionReady });
  }
  return healthController(req, res, next);
});

export default router;