import { pool } from '../src/config/db';
import { closeRedis } from '../src/config/redis';
import { isAutomationConfigured } from '../src/features/automation/automation.client';
import { runDailySummary } from '../src/features/automation/daily.summary';

(async () => {
  if (!isAutomationConfigured()) {
    console.log('Automation is off: set N8N_WEBHOOK_BASE_URL and N8N_WEBHOOK_TOKEN in .env');
    return;
  }
  const sent = await runDailySummary(new Date());
  console.log(`Sent ${sent} daily summar${sent === 1 ? 'y' : 'ies'} to n8n.`);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
    await closeRedis();
  });