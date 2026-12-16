import { Request, Response } from 'express';
import * as service from './aiSettings.service';

export async function getController(req: Request, res: Response) {
  res.json({ settings: await service.getAiSettings(req.auth!) });
}

export async function saveController(req: Request, res: Response) {
  res.json({ settings: await service.saveAiSettings(req.auth!, req.body) });
}