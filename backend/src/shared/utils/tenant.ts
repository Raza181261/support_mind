import { AppError } from "../errors/AppError";
import type { AccessTokenPayload } from "../../features/auth/auth.types";

// Every company-scoped feature gets its tenant from the signed token, never from user input.
export function requireTenantId(auth: AccessTokenPayload): string {
  if (!auth.tenantId) {
    throw new AppError(403, "This account is not linked to a company");
  }
  return auth.tenantId;
}
