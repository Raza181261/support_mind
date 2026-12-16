export type Role = "customer" | "agent" | "admin" | "super_admin";

export type UserRecord = {
  id: string;
  tenant_id: string | null;
  // email: string;
  email: string | null;
  password_hash: string | null;
  role: Role;
  created_at: Date;
};

export type RefreshTokenRecord = {
  id: string;
  user_id: string;
  expires_at: Date;
  revoked_at: Date | null;
};

// What we are willing to send to the client (never the password hash)
export type PublicUser = {
  id: string;
  tenantId: string | null;
  // email: string;
  email: string | null;
  role: Role;
};

// What we put inside the access token
export type AccessTokenPayload = {
  sub: string;
  tenantId: string | null;
  role: Role;
};
