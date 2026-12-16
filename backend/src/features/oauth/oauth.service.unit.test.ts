import { describe, it, expect, vi, beforeEach } from "vitest";
import * as authRepo from "../auth/auth.repository";
import { startSession, type AuthResult } from "../auth/auth.service";
import type { UserRecord } from "../auth/auth.types";
import {
  exchangeCode,
  isGoogleConfigured,
  verifyIdToken,
  type GoogleProfile,
} from "./google.client";
import { OAuthError } from "./oauth.errors";
import * as repo from "./oauth.repository";
import { completeGoogle, disconnectGoogle, startGoogle } from "./oauth.service";
import { consumeState, saveState, type OAuthState } from "./oauth.state";
import { challengeFor } from "./pkce";

vi.mock("./oauth.state", () => ({ saveState: vi.fn(), consumeState: vi.fn() }));
vi.mock("./oauth.repository");
vi.mock("../auth/auth.repository");
vi.mock("../auth/auth.service", () => ({ startSession: vi.fn() }));
vi.mock("./google.client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./google.client")>()),
  exchangeCode: vi.fn(),
  verifyIdToken: vi.fn(),
  isGoogleConfigured: vi.fn(),
}));

const repoMock = vi.mocked(repo);
const profile: GoogleProfile = {
  sub: "sub-1",
  email: "ann@example.test",
  emailVerified: true,
  name: "Ann",
};
const entry = (overrides: Partial<OAuthState> = {}): OAuthState => ({
  intent: "login",
  verifier: "verifier-1",
  nonce: "nonce-1",
  ...overrides,
});
const user = (overrides: Partial<UserRecord> = {}): UserRecord => ({
  id: "u1",
  tenant_id: "t1",
  email: "ann@example.test",
  password_hash: null,
  role: "admin",
  created_at: new Date(),
  ...overrides,
});
const session = {
  user: { id: "u1" },
  accessToken: "a",
  refreshToken: "r",
  refreshExpiresAt: new Date(),
} as unknown as AuthResult;
const complete = () => completeGoogle({ state: "state-1", code: "code-1" });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(isGoogleConfigured).mockReturnValue(true);
  vi.mocked(consumeState).mockResolvedValue(entry());
  vi.mocked(exchangeCode).mockResolvedValue("id-token");
  vi.mocked(verifyIdToken).mockResolvedValue(profile);
  vi.mocked(startSession).mockResolvedValue(session);
  repoMock.findUserByGoogleSub.mockResolvedValue(null);
  vi.mocked(authRepo.findUserByEmail).mockResolvedValue(null);
});

describe("startGoogle (unit)", () => {
  it("refuses when Google login is not set up, and saves nothing", async () => {
    vi.mocked(isGoogleConfigured).mockReturnValue(false);

    await expect(startGoogle({ intent: "login" })).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(saveState).not.toHaveBeenCalled();
  });

  it("saves state and PKCE secret, and sends only the hash of the secret to Google", async () => {
    const result = await startGoogle({
      intent: "register",
      companyName: "Acme",
    });

    const [state, saved] = vi.mocked(saveState).mock.calls[0];
    const url = new URL(result.url);
    expect(saved).toMatchObject({ intent: "register", companyName: "Acme" });
    expect(url.searchParams.get("state")).toBe(state);
    expect(result.state).toBe(state);
    expect(url.searchParams.get("nonce")).toBe(saved.nonce);
    expect(url.searchParams.get("code_challenge")).toBe(
      challengeFor(saved.verifier),
    );
    expect(result.url).not.toContain(saved.verifier);
  });

  it("answers 503 when the state cannot be saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(saveState).mockRejectedValue(new Error("Redis down"));

    await expect(startGoogle({ intent: "login" })).rejects.toMatchObject({
      statusCode: 503,
    });
  });
});

describe("completeGoogle (unit)", () => {
  it("refuses an unknown or used-up state without talking to Google", async () => {
    vi.mocked(consumeState).mockResolvedValue(null);
    expect(await complete()).toEqual({
      ok: false,
      intent: null,
      code: "invalid_state",
    });

    vi.mocked(consumeState).mockRejectedValue(new Error("Redis down"));
    expect(await complete()).toEqual({
      ok: false,
      intent: null,
      code: "invalid_state",
    });
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it('answers "access denied" when the person said no at Google', async () => {
    vi.mocked(consumeState).mockResolvedValue(entry({ intent: "register" }));

    expect(
      await completeGoogle({ state: "s", googleError: "access_denied" }),
    ).toEqual({ ok: false, intent: "register", code: "access_denied" });
    expect(await completeGoogle({ state: "s" })).toMatchObject({
      code: "access_denied",
    });
    expect(exchangeCode).not.toHaveBeenCalled();
  });

  it("passes on Google-side failures and unverified emails as short codes", async () => {
    vi.mocked(exchangeCode).mockRejectedValueOnce(
      new OAuthError("exchange_failed"),
    );
    expect(await complete()).toMatchObject({
      ok: false,
      code: "exchange_failed",
    });

    vi.mocked(verifyIdToken).mockRejectedValueOnce(
      new OAuthError("invalid_token"),
    );
    expect(await complete()).toMatchObject({
      ok: false,
      code: "invalid_token",
    });

    vi.mocked(verifyIdToken).mockResolvedValueOnce({
      ...profile,
      emailVerified: false,
    });
    expect(await complete()).toMatchObject({
      ok: false,
      code: "email_not_verified",
    });
  });

  it("lets only a connected Google account log in", async () => {
    repoMock.findUserByGoogleSub.mockResolvedValueOnce(user());
    expect(await complete()).toEqual({ ok: true, kind: "session", session });
    // expect(startSession).toHaveBeenCalledWith(user());
    expect(startSession).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "u1",
        tenant_id: "t1",
        email: "ann@example.test",
      }),
    );

    expect(await complete()).toEqual({
      ok: false,
      intent: "login",
      code: "not_linked",
    });
  });

  it("creates a company for a new Google account, with the company name from the sign-up form", async () => {
    vi.mocked(consumeState).mockResolvedValue(
      entry({ intent: "register", companyName: "Acme Inc" }),
    );
    repoMock.createTenantWithGoogleAdmin.mockResolvedValue(user());

    expect(await complete()).toEqual({ ok: true, kind: "session", session });
    expect(repoMock.createTenantWithGoogleAdmin).toHaveBeenCalledWith({
      companyName: "Acme Inc",
      email: "ann@example.test",
      name: "Ann",
      sub: "sub-1",
    });
  });

  it("never attaches Google to an existing email, and signs in an already connected account", async () => {
    vi.mocked(consumeState).mockResolvedValue(
      entry({ intent: "register", companyName: "Acme" }),
    );

    vi.mocked(authRepo.findUserByEmail).mockResolvedValueOnce(user());
    expect(await complete()).toMatchObject({ ok: false, code: "email_in_use" });

    repoMock.createTenantWithGoogleAdmin.mockRejectedValueOnce({
      code: "23505",
    }); // a simultaneous sign-up
    expect(await complete()).toMatchObject({ ok: false, code: "email_in_use" });

    repoMock.findUserByGoogleSub.mockResolvedValueOnce(user()); // already connected: just log in
    repoMock.createTenantWithGoogleAdmin.mockClear();
    expect(await complete()).toMatchObject({ ok: true, kind: "session" });
    expect(repoMock.createTenantWithGoogleAdmin).not.toHaveBeenCalled();
    expect(repoMock.linkGoogle).not.toHaveBeenCalled();
  });

  it("connects Google to the logged-in user who asked", async () => {
    vi.mocked(consumeState).mockResolvedValue(
      entry({ intent: "link", userId: "u1" }),
    );
    repoMock.googleSubOf.mockResolvedValue(null);

    expect(await complete()).toEqual({ ok: true, kind: "linked" });
    expect(repoMock.linkGoogle).toHaveBeenCalledWith("u1", "sub-1");
    expect(startSession).not.toHaveBeenCalled(); // linking never starts a session
  });

  it("does not connect a Google account that belongs to someone else, or a second one to the same user", async () => {
    vi.mocked(consumeState).mockResolvedValue(
      entry({ intent: "link", userId: "u1" }),
    );

    repoMock.findUserByGoogleSub.mockResolvedValueOnce(
      user({ id: "someone-else" }),
    );
    expect(await complete()).toMatchObject({
      ok: false,
      intent: "link",
      code: "already_linked",
    });

    repoMock.googleSubOf.mockResolvedValueOnce("another-sub"); // u1 already connected a different Google account
    expect(await complete()).toMatchObject({
      ok: false,
      code: "already_linked",
    });

    repoMock.googleSubOf.mockResolvedValueOnce(null);
    repoMock.linkGoogle.mockRejectedValueOnce({ code: "23505" }); // a simultaneous connect
    expect(await complete()).toMatchObject({
      ok: false,
      code: "already_linked",
    });

    expect(repoMock.linkGoogle).toHaveBeenCalledTimes(1);
  });

  it("treats connecting the same Google account twice as done, and a missing user id as a bad state", async () => {
    vi.mocked(consumeState).mockResolvedValue(
      entry({ intent: "link", userId: "u1" }),
    );
    repoMock.findUserByGoogleSub.mockResolvedValueOnce(user({ id: "u1" }));
    expect(await complete()).toEqual({ ok: true, kind: "linked" });
    expect(repoMock.linkGoogle).not.toHaveBeenCalled();

    vi.mocked(consumeState).mockResolvedValue(entry({ intent: "link" }));
    expect(await complete()).toMatchObject({
      ok: false,
      code: "invalid_state",
    });
  });

  it("lets unexpected errors (such as a database outage) reach the controller", async () => {
    repoMock.findUserByGoogleSub.mockRejectedValue(new Error("database down"));

    await expect(complete()).rejects.toThrow("database down");
  });
});

describe("disconnectGoogle (unit)", () => {
  it("disconnects only when the account can still sign in another way", async () => {
    const account = (
      overrides: Partial<repo.AccountRow> = {},
    ): repo.AccountRow => ({
      email: "ann@example.test",
      role: "admin",
      has_password: true,
      google_linked: true,
      ...overrides,
    });

    repoMock.loadAccount.mockResolvedValueOnce(
      account({ google_linked: false }),
    );
    await expect(disconnectGoogle("u1")).rejects.toMatchObject({
      statusCode: 404,
    });

    repoMock.loadAccount.mockResolvedValueOnce(
      account({ has_password: false }),
    );
    await expect(disconnectGoogle("u1")).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(repoMock.unlinkGoogle).not.toHaveBeenCalled();

    repoMock.loadAccount.mockResolvedValueOnce(account());
    await disconnectGoogle("u1");
    expect(repoMock.unlinkGoogle).toHaveBeenCalledWith("u1");
  });
});
