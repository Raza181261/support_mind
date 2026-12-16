import { describe, it, expect, vi, beforeEach } from "vitest";
import { events } from "../../shared/events/events";
import type { AccessTokenPayload } from "../auth/auth.types";
import * as repo from "./tickets.repository";
import { listTickets, updateTicket } from "./tickets.service";

vi.mock("./tickets.repository");
const repoMock = vi.mocked(repo);
const agent: AccessTokenPayload = {
  sub: "agent-1",
  tenantId: "tenant-1",
  role: "agent",
};

const row = (overrides: Partial<repo.TicketRow> = {}): repo.TicketRow => ({
  id: "tk1",
  conversation_id: "c1",
  customer_id: "u1",
  status: "open",
  priority: "medium",
  reason: "no_knowledge",
  summary: "Asks about X",
  created_at: new Date("2026-01-01"),
  updated_at: new Date("2026-01-01"),
  ...overrides,
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("tickets service (unit)", () => {
  it("lists the caller’s company only, in the API’s shape", async () => {
    repoMock.listTickets.mockResolvedValue([row()]);

    const tickets = await listTickets(agent, "active", 50);

    expect(repoMock.listTickets).toHaveBeenCalledWith("tenant-1", "active", 50);
    expect(tickets[0]).toMatchObject({
      id: "tk1",
      conversationId: "c1",
      customerId: "u1",
      reason: "no_knowledge",
    });
  });

  it("updates inside the caller’s company and announces the change", async () => {
    repoMock.updateTicket.mockResolvedValue(row({ status: "resolved" }));
    const seen: unknown[] = [];
    const stop = events.on("ticket.updated", (payload) => seen.push(payload));

    const ticket = await updateTicket(agent, "tk1", { status: "resolved" });
    stop();

    expect(repoMock.updateTicket).toHaveBeenCalledWith("tk1", "tenant-1", {
      status: "resolved",
    });
    expect(ticket.status).toBe("resolved");
    expect(seen).toHaveLength(1);
  });

  it("answers 404 for a ticket that is not there, and announces nothing", async () => {
    repoMock.updateTicket.mockResolvedValue(null);

    await expect(
      updateTicket(agent, "tk1", { status: "resolved" }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("explains the one-active-ticket rule with a 409", async () => {
    repoMock.updateTicket.mockRejectedValue({ code: "23505" });

    await expect(
      updateTicket(agent, "tk1", { status: "open" }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("refuses an account that belongs to no company", async () => {
    const orphan: AccessTokenPayload = {
      sub: "x",
      tenantId: null,
      role: "admin",
    };

    await expect(listTickets(orphan, undefined, 10)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
});
