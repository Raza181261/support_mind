import { Request, Response } from "express";
import { createGuestSession } from "./widget.service";

export async function createSessionController(req: Request, res: Response) {
  const result = await createGuestSession(req.body);
  res.status(201).json(result);
}
