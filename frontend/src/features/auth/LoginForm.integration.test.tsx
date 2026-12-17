import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { getAccessToken } from "@/lib/tokenStore";
import { admin } from "../../../tests/fixtures";
import { mockFetch } from "../../../tests/mockFetch";
import { renderWithStore } from "../../../tests/renderWithStore";
import { LoginForm } from "./LoginForm";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

async function fillAndSubmit(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Email"), "admin@acme.com");
  await user.type(screen.getByLabelText("Password"), "Password123");
  await user.click(screen.getByRole("button", { name: "Log in" }));
}

describe("LoginForm (integration)", () => {
  it("logs in, remembers the user and opens the dashboard", async () => {
    const fetchMock = mockFetch({
      "POST /api/auth/login": { body: { user: admin, accessToken: "tok-123" } },
    });
    const user = userEvent.setup();
    const { store } = renderWithStore(<LoginForm />);

    await fillAndSubmit(user);

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard"));
    // expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
    const post = fetchMock.mock.calls.find(
      ([, init]) => init?.method === "POST",
    )!;
    expect(JSON.parse(post[1]!.body as string)).toEqual({
      email: "admin@acme.com",
      password: "Password123",
    });
    expect(store.getState().auth).toEqual({
      status: "authenticated",
      user: admin,
    });
    expect(getAccessToken()).toBe("tok-123");
  });

  it("shows the server message and does not log in when the password is wrong", async () => {
    mockFetch({
      "POST /api/auth/login": {
        status: 401,
        body: { message: "Invalid email or password" },
      },
    });
    const user = userEvent.setup();
    const { store } = renderWithStore(<LoginForm />);

    await fillAndSubmit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password",
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(store.getState().auth.user).toBeNull();
    expect(getAccessToken()).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled(),
    );
  });

  it("disables the button while the request is running", async () => {
    let finish!: () => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            finish = () =>
              resolve({
                ok: true,
                status: 200,
                text: async () =>
                  JSON.stringify({ user: admin, accessToken: "tok" }),
              } as unknown as Response);
          }),
      ),
    );
    const user = userEvent.setup();
    renderWithStore(<LoginForm />);

    await fillAndSubmit(user);
    expect(screen.getByRole("button", { name: "Log in" })).toBeDisabled();

    finish();
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard"));
  });

  it("explains how to get help when password reset is unavailable", async () => {
    const user = userEvent.setup();
    renderWithStore(<LoginForm />);

    await user.click(screen.getByRole("button", { name: "Forgot password?" }));

    expect(screen.getByRole("status")).toHaveTextContent(
      "Password resets aren’t set up yet. Please contact your company administrator for help.",
    );
  });
});
