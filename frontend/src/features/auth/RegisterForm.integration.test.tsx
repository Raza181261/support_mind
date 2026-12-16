import { describe, it, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { admin } from "../../../tests/fixtures";
import { mockFetch } from "../../../tests/mockFetch";
import { renderWithStore } from "../../../tests/renderWithStore";
import { RegisterForm } from "./RegisterForm";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

async function fill(
  user: ReturnType<typeof userEvent.setup>,
  values: { company: string; email: string; password: string },
) {
  await user.type(screen.getByLabelText("Company name"), values.company);
  await user.type(screen.getByLabelText("Email"), values.email);
  await user.type(screen.getByLabelText("Password"), values.password);
  await user.click(screen.getByRole("button", { name: "Create account" }));
}

describe("RegisterForm (integration)", () => {
  it("creates the company, signs the admin in and opens the dashboard", async () => {
    const fetchMock = mockFetch({
      "POST /api/auth/register-tenant": {
        status: 201,
        body: { user: admin, accessToken: "tok-1" },
      },
    });
    const user = userEvent.setup();
    const { store } = renderWithStore(<RegisterForm />);

    await fill(user, {
      company: "Acme Inc",
      email: "admin@acme.com",
      password: "Password123",
    });

    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/dashboard"));

    // console.log(
    //   "FETCH CALLS:",
    //   fetchMock.mock.calls.map(([url, options]) => ({
    //     url,
    //     method: options?.method,
    //     body: options?.body,
    //   })),
    // );

    // expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
    //   companyName: "Acme Inc",
    //   email: "admin@acme.com",
    //   password: "Password123",
    // });

    const registerCall = fetchMock.mock.calls.find(
      ([url, options]) =>
        String(url).includes("/api/auth/register-tenant") &&
        options?.method === "POST",
    );

    expect(registerCall).toBeDefined();

    expect(JSON.parse(registerCall![1]!.body as string)).toEqual({
      companyName: "Acme Inc",
      email: "admin@acme.com",
      password: "Password123",
    });
    expect(store.getState().auth.status).toBe("authenticated");
  });

  it("shows what the server did not like and stays on the page", async () => {
    mockFetch({
      "POST /api/auth/register-tenant": {
        status: 400,
        body: {
          message: "Validation failed",
          errors: [
            { field: "companyName", message: "Company name is too short" },
            {
              field: "password",
              message: "Password must be at least 8 characters",
            },
          ],
        },
      },
    });
    const user = userEvent.setup();
    const { store } = renderWithStore(<RegisterForm />);

    await fill(user, {
      company: "A",
      email: "admin@acme.com",
      password: "short",
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Company name is too short. Password must be at least 8 characters",
    );
    expect(router.push).not.toHaveBeenCalled();
    expect(store.getState().auth.user).toBeNull();
  });
});
