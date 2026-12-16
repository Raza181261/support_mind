import { Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError';
import { isUuid } from '../../shared/utils/uuid';
import * as service from './knowledge.service';

function sourceId(req: Request): string {
  const id = req.params.id;
  if (!isUuid(id)) {
    throw new AppError(404, 'Source not found');
  }
  return id;
}

export async function uploadController(req: Request, res: Response) {
  const source = await service.uploadSource(req.auth!, req.file);
  res.status(202).json({ source }); // 202 = accepted, processing continues in the background
}

export async function listController(req: Request, res: Response) {
  res.json({ sources: await service.listSources(req.auth!) });
}

export async function deleteController(req: Request, res: Response) {
  await service.deleteSource(req.auth!, sourceId(req));
  res.status(204).send();
}

export async function reindexController(req: Request, res: Response) {
  const source = await service.reindexSource(req.auth!, sourceId(req));
  res.status(202).json({ source });
}

export async function searchController(req: Request, res: Response) {
  const results = await service.searchKnowledge(req.auth!, req.body.query, req.body.limit);
  res.json({ results });
}