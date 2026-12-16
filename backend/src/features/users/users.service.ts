import { AppError } from "../../shared/errors/AppError";
import { isUniqueViolation } from "../../shared/utils/dbErrors";
import { requireTenantId } from "../../shared/utils/tenant";
import { hashPassword } from "../auth/password";
import type { AccessTokenPayload } from "../auth/auth.types";
import type { CreateUserInput } from "./users.schemas";
import * as repo from "./users.repository";
import type { StaffRow } from "./users.repository";

function toStaffUser(row: StaffRow) {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

export async function createStaffUser(
  auth: AccessTokenPayload,
  input: CreateUserInput,
) {
  const tenantId = requireTenantId(auth);
  const passwordHash = await hashPassword(input.password);

  try {
    const row = await repo.createStaffUser(
      tenantId,
      input.email,
      passwordHash,
      input.role,
    );
    return toStaffUser(row);
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError(409, "Email is already registered");
    }
    throw error;
  }
}

export async function listStaff(auth: AccessTokenPayload) {
  const rows = await repo.listStaff(requireTenantId(auth));
  return rows.map(toStaffUser);
}

export async function deleteStaffUser(
  auth: AccessTokenPayload,
  userId: string,
): Promise<void> {
  const tenantId = requireTenantId(auth);

  if (userId === auth.sub) {
    throw new AppError(400, "You cannot delete your own account");
  }

  const deleted = await repo.deleteStaffUser(tenantId, userId);
  if (!deleted) {
    throw new AppError(404, "User not found");
  }
}
