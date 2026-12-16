import { Request, Response } from "express";
import { getMyTenant } from "./tenants.service";

export async function getTenantController(req: Request, res: Response) {
  const tenant = await getMyTenant(req.auth!);
  res.json({ tenant });
}
