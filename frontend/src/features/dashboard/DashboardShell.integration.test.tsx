import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { signedInAdmin } from "../../../tests/fixtures";
import { renderWithStore } from "../../../tests/renderWithStore";
import { DashboardShell } from "./DashboardShell";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => router,
}));
vi.mock("next/link", async () => ({
  default: (await import("../../../tests/nextLinkMock")).default,
}));

describe("DashboardShell profile menu", () => {
  it("shows the account and logout action, closing on Escape and outside click", async () => {
    const user = userEvent.setup();
    renderWithStore(
      <DashboardShell>
        <main>Outside profile menu</main>
      </DashboardShell>,
      signedInAdmin,
    );

    const trigger = screen.getByRole("button", { name: "Profile menu" });
    await user.click(trigger);

    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.getByText("admin@acme.com")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Log out" })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByText("Outside profile menu"));
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
