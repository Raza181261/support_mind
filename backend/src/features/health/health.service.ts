import { getDatabaseTime } from './health.repository';

export async function checkHealth() {
  const dbTime = await getDatabaseTime();
  return {
    status: 'ok',
    database: 'connected',
    dbTime,
  };
}