import { Request, Response, NextFunction } from 'express';
import { checkHealth } from './health.service';

export async function healthController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const data = await checkHealth();
    res.json(data);
  } catch (error) {
    next(error);
  }
}