import { Request, Response } from "express";
import { AppError } from "../../shared/errors/AppError";
import { isUuid } from "../../shared/utils/uuid";
import * as service from "./users.service";

export async function createUserController(req: Request, res: Response) {
  const user = await service.createStaffUser(req.auth!, req.body);
  res.status(201).json({ user });
}

export async function listUsersController(req: Request, res: Response) {
  const users = await service.listStaff(req.auth!);
  res.json({ users });
}

export async function deleteUserController(req: Request, res: Response) {
  const id = req.params.id;
  if (!isUuid(id)) {
    throw new AppError(404, "User not found");
  }
  await service.deleteStaffUser(req.auth!, id);
  res.status(204).send();
}
