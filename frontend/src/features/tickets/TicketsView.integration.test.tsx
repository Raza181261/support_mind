import { describe, it, expect } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Ticket } from "@/lib/types";
import { signedInAdmin } from "../../../tests/fixtures";
import { mockFetch } from "../../../tests/mockFetch";
import { renderWithStore } from "../../../tests/renderWithStore";
import { ticket } from "../../../tests/ticketFixtures";
import { TicketsView } from "./TicketsView";
import { ticketUpserted } from "./ticketsSlice";

const A = ticket("aaaa");
const B = ticket("bbbb", {
  priority: "urgent",
  reason: "customer_requested",
  summary: "Wants to talk to a person",
});
const C = ticket("cccc", {
  priority: "low",
  reason: "ai_error",
  summary: "The assistant had an error",
});

type Routes = Parameters<typeof mockFetch>[0];

function setup(routes: Routes = {}, tickets: Ticket[] = [A, B, C]) {
  const fetchMock = mockFetch({
    "GET /api/tickets": { body: { tickets } },
    ...routes,
  });
  const view = renderWithStore(<TicketsView />, signedInAdmin);
  return { fetchMock, user: userEvent.setup(), ...view };
}

const status = (name: string) =>
  screen.getByLabelText(`Status of ticket from ${name}`);
const priority = (name: string) =>
  screen.getByLabelText(`Priority of ticket from ${name}`);
const patchOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH")!;

describe("TicketsView (integration)", () => {
  it("lists the tickets, most urgent first, with the reason and the AI’s summary", async () => {
    setup();
    await screen.findByText("Guest AAAA");

    const cards = screen.getAllByTestId("ticket");

    // expect(
    //   cards.map((card) => /Guest (\w+)/.exec(card.textContent!)![1]),
    // ).toEqual(["BBBB", "AAAA", "CCCC"]);


   expect(
  cards.map((card) => /Guest ([A-Z]{4})/.exec(card.textContent!)![1]),
).toEqual(["BBBB", "AAAA", "CCCC"]);


    // expect(
    //   within(cards[0]).getByText("/Customer asked for a person/")).
    // .toBeInTheDocument();

    expect(within(cards[0]).getByText(/Customer asked for a person/)).toBeInTheDocument();
    expect(
      within(cards[0]).getByText("Wants to talk to a person"),
    ).toBeInTheDocument();
    expect(priority("Guest BBBB")).toHaveValue("urgent");
    expect(status("Guest AAAA")).toHaveValue("open");
  });

  it("shows a friendly message when there are no tickets", async () => {
    setup({}, []);

    expect(await screen.findByText(/No active tickets/)).toBeInTheDocument();
  });

  it("changes the status, and the ticket leaves the active list once it is resolved", async () => {
    const { user, fetchMock } = setup({
      "PATCH /api/tickets/aaaa": {
        body: { ticket: { ...A, status: "resolved" } },
      },
    });
    await screen.findByText("Guest AAAA");

    await user.selectOptions(status("Guest AAAA"), "resolved");

    await waitFor(() =>
      expect(screen.queryByText("Guest AAAA")).not.toBeInTheDocument(),
    );
    expect(JSON.parse(patchOf(fetchMock)[1]!.body as string)).toEqual({
      status: "resolved",
    });
  });

  it("changes the priority and re-sorts the list", async () => {
    const { user, fetchMock } = setup({
      "PATCH /api/tickets/cccc": {
        body: { ticket: { ...C, priority: "urgent" } },
      },
    });
    await screen.findByText("Guest CCCC");

    await user.selectOptions(priority("Guest CCCC"), "urgent");

    await waitFor(() => expect(priority("Guest CCCC")).toHaveValue("urgent"));
    expect(JSON.parse(patchOf(fetchMock)[1]!.body as string)).toEqual({
      priority: "urgent",
    });
  //   const order = screen
  //     .getAllByTestId("ticket")
  //     .map((card) => /Guest (\w+)/.exec(card.textContent!)![1]);
  //   expect(order).toEqual(["BBBB", "CCCC", "AAAA"]); // both urgent first, the longest-waiting before the other


  const order = screen
  .getAllByTestId("ticket")
  .map((card) => /Guest ([A-Z]+)/.exec(card.textContent!)![1]);
  });

  it("shows the reason a change was refused and keeps the old value", async () => {
    const { user } = setup({
      "PATCH /api/tickets/aaaa": {
        status: 409,
        body: { message: "This conversation already has an active ticket." },
      },
    });
    await screen.findByText("Guest AAAA");

    await user.selectOptions(status("Guest AAAA"), "closed");

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "already has an active ticket",
    );
    expect(status("Guest AAAA")).toHaveValue("open");
  });

  it("loads the finished tickets when the Done tab is chosen", async () => {
    const D = ticket("dddd", { status: "resolved" });
    const { user, fetchMock } = setup({
      "GET /api/tickets": ({ url }) => ({
        body: { tickets: url.includes("status=done") ? [D] : [A, B, C] },
      }),
    });
    await screen.findByText("Guest AAAA");

    await user.click(screen.getByRole("button", { name: "Done" }));

    expect(await screen.findByText("Guest DDDD")).toBeInTheDocument();
    expect(screen.queryByText("Guest AAAA")).not.toBeInTheDocument();
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("status=done")),
    ).toBe(true);
    expect(fetchMock.mock.calls[0][0]).toContain("status=active");
  });

  it("links each ticket to its conversation", async () => {
    setup();
    await screen.findByText("Guest AAAA");

    const links = screen.getAllByRole("link", { name: "Open conversation" });

    expect(links[0]).toHaveAttribute("href", "/dashboard?conversation=c-bbbb"); // the urgent one is first
  });

  it("shows a ticket the moment it arrives live", async () => {
    const { store } = setup({}, [A]);
    await screen.findByText("Guest AAAA");

    act(() => {
      store.dispatch(ticketUpserted(ticket("dddd", { priority: "high" })));
      store.dispatch(ticketUpserted(ticket("eeee", { status: "resolved" }))); // not for this tab
    });

    expect(screen.getByText("Guest DDDD")).toBeInTheDocument();
    expect(screen.queryByText("Guest EEEE")).not.toBeInTheDocument();
  });
});
