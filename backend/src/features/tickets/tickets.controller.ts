import { Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError';
import { isUuid } from '../../shared/utils/uuid';
import * as service from './tickets.service';

export async function listController(req: Request, res: Response) {
  const { status, limit } = res.locals.query as { status?: 'active' | 'done'; limit: number };
  res.json({ tickets: await service.listTickets(req.auth!, status, limit) });
}

export async function updateController(req: Request, res: Response) {
  const id = req.params.id;
  if (!isUuid(id)) {
    throw new AppError(404, 'Ticket not found');
  }
  res.json({ ticket: await service.updateTicket(req.auth!, id, req.body) });
}