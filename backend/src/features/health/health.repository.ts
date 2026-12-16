import { pool } from "../../config/db";

export async function getDatabaseTime(): Promise<Date> {
  const result = await pool.query("SELECT now() AS time");
  return result.rows[0].time;
}
