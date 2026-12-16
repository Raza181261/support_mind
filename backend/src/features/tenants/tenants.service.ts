import { AppError } from "../../shared/errors/AppError";
import { requireTenantId } from "../../shared/utils/tenant";
import type { AccessTokenPayload } from "../auth/auth.types";
import { findTenantById } from "./tenants.repository";

export async function getMyTenant(auth: AccessTokenPayload) {
  const tenant = await findTenantById(requireTenantId(auth));
  if (!tenant) {
    throw new AppError(404, "Company not found");
  }
  return {
    id: tenant.id,
    name: tenant.name,
    plan: tenant.plan,
    widgetKey: tenant.widget_key,
  };
}
