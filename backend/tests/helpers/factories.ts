import request from "supertest";
import app from "../../src/app";

const PASSWORD = "Password123";

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export type Company = {
  tenantId: string;
  adminId: string;
  adminToken: string;
  widgetKey: string;
};
export type Person = { id: string; token: string };

function expectStatus(res: request.Response, expected: number, action: string) {
  if (res.status !== expected) {
    throw new Error(
      `${action} failed: expected ${expected}, got ${res.status} ${JSON.stringify(res.body)}`,
    );
  }
}

export async function createCompany(
  companyName: string,
  email: string,
): Promise<Company> {
  const reg = await request(app)
    .post("/api/auth/register-tenant")
    .send({ companyName, email, password: PASSWORD });
  expectStatus(reg, 201, "createCompany");

  const adminToken: string = reg.body.accessToken;
  const tenant = await request(app).get("/api/tenant").set(bearer(adminToken));
  expectStatus(tenant, 200, "read tenant");

  return {
    tenantId: reg.body.user.tenantId,
    adminId: reg.body.user.id,
    adminToken,
    widgetKey: tenant.body.tenant.widgetKey,
  };
}

export async function createAgent(
  adminToken: string,
  email: string,
): Promise<Person> {
  const created = await request(app)
    .post("/api/users")
    .set(bearer(adminToken))
    .send({ email, password: PASSWORD, role: "agent" });
  expectStatus(created, 201, "createAgent");

  const login = await request(app)
    .post("/api/auth/login")
    .send({ email, password: PASSWORD });
  expectStatus(login, 200, "agent login");

  return { id: created.body.user.id, token: login.body.accessToken };
}

export async function createGuest(
  widgetKey: string,
  name?: string,
): Promise<Person> {
  const res = await request(app)
    .post("/api/widget/session")
    .send({ widgetKey, name });
  expectStatus(res, 201, "createGuest");
  return { id: res.body.user.id, token: res.body.accessToken };
}

export async function startConversation(
  customerToken: string,
): Promise<string> {
  const res = await request(app)
    .post("/api/conversations")
    .set(bearer(customerToken));
  expectStatus(res, 201, "startConversation");
  return res.body.conversation.id;
}

export async function sendMessage(
  token: string,
  conversationId: string,
  content: string,
) {
  const res = await request(app)
    .post(`/api/conversations/${conversationId}/messages`)
    .set(bearer(token))
    .send({ content });
  expectStatus(res, 201, "sendMessage");
  return res.body.message;
}
