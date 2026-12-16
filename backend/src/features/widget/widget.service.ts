import { AppError } from "../../shared/errors/AppError";
import { env } from "../../config/env";
import { signAccessToken } from "../auth/tokens";
import type { PublicUser } from "../auth/auth.types";
import type { CreateSessionInput } from "./widget.schemas";
import * as repo from "./widget.repository";

export async function createGuestSession(
  input: CreateSessionInput,
): Promise<{ user: PublicUser; accessToken: string }> {
  const tenantId = await repo.findTenantIdByWidgetKey(input.widgetKey);
  if (!tenantId) {
    throw new AppError(404, "Unknown widget key");
  }

  const guest = await repo.createGuestCustomer(tenantId, input.name || null);

  const accessToken = signAccessToken(
    { sub: guest.id, tenantId, role: "customer" },
    env.guestTokenTtlSeconds,
  );

  return {
    user: { id: guest.id, tenantId, email: null, role: "customer" },
    accessToken,
  };
}
