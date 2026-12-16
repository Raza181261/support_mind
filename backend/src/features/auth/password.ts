import { hash, compare } from "bcryptjs";
import { env } from "../../config/env";

// Cost factor: each +1 doubles the work. Tests use the minimum to stay fast.
const SALT_ROUNDS = env.nodeEnv === "test" ? 4 : 12;

const dummyHash = hash("dummy-password-for-timing", SALT_ROUNDS);

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, SALT_ROUNDS);
}

export function verifyPassword(
  plain: string,
  hashed: string,
): Promise<boolean> {
  return compare(plain, hashed);
}

// Used when the email doesn't exist, so "unknown email" takes as long as "wrong password"
export async function burnPasswordCheck(plain: string): Promise<void> {
  await compare(plain, await dummyHash);
}
