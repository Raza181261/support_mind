import { describe, it, expect, vi } from "vitest";
import { refreshSession } from "@/lib/api";
import { FakeSocket } from "../../../tests/fakeSocket";
import { admin, conversation, message } from "../../../tests/fixtures";
import { sessionEnded } from "../auth/authSlice";
import {
  connectionChanged,
  conversationUpserted,
  messageReceived,
  typingChanged,
} from "../conversations/conversationsSlice";
import { registerStaffRealtime } from "./staffRealtime";
import { ticket } from '../../../tests/ticketFixtures';
import { ticketUpserted } from '../tickets/ticketsSlice';

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  refreshSession: vi.fn(),
}));

function setup(selectedId: string | null = null) {
  const socket = new FakeSocket();
  const dispatch = vi.fn();
  const stop = registerStaffRealtime(
    socket,
    dispatch as never,
    () => selectedId,
  );
  return { socket, dispatch, stop };
}

// How many thunks (functions) were dispatched, as opposed to plain actions
const thunkCalls = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls.filter(([action]) => typeof action === "function").length;

const GUEST_ID = "aaaa1111-0000-4000-8000-000000000001";
const authError = () => new Error("Invalid or expired token");

describe("staff realtime events (unit)", () => {
  it("forwards new messages to the store", () => {
    const { socket, dispatch } = setup();
    const incoming = message("m1", "c1", "customer", "hello");

    socket.trigger("message:new", incoming);

    expect(dispatch).toHaveBeenCalledWith(messageReceived(incoming));
  });

  it("forwards new and updated conversations as upserts", () => {
    const { socket, dispatch } = setup();
    const created = conversation("c1", GUEST_ID);
    const closed = { ...created, status: "closed" as const };

    socket.trigger("conversation:new", created);
    socket.trigger("conversation:updated", closed);

    expect(dispatch).toHaveBeenNthCalledWith(1, conversationUpserted(created));
    expect(dispatch).toHaveBeenNthCalledWith(2, conversationUpserted(closed));
  });

  it("tracks whether the connection is up", () => {
    const { socket, dispatch } = setup();

    socket.trigger("connect");
    expect(dispatch).toHaveBeenCalledWith(connectionChanged(true));

    socket.trigger("disconnect", "transport close");
    expect(dispatch).toHaveBeenCalledWith(connectionChanged(false));
  });

  it("reloads the conversation list after a reconnect, but not on the first connect", () => {
    const { socket, dispatch } = setup();

    socket.trigger("connect");
    expect(thunkCalls(dispatch)).toBe(0);

    socket.trigger("connect");
    expect(thunkCalls(dispatch)).toBe(1);
  });

  it("rejoins and reloads the open conversation when it connects", () => {
    const { socket, dispatch } = setup("c1");

    socket.trigger("connect");

    expect(thunkCalls(dispatch)).toBe(1);
  });

  it("shows typing and clears it by itself after a few seconds", () => {
    vi.useFakeTimers();
    const { socket, dispatch } = setup();

    socket.trigger("typing", { conversationId: "c1", isTyping: true });
    expect(dispatch).toHaveBeenLastCalledWith(
      typingChanged({ conversationId: "c1", isTyping: true }),
    );

    vi.advanceTimersByTime(4999);
    expect(dispatch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(dispatch).toHaveBeenLastCalledWith(
      typingChanged({ conversationId: "c1", isTyping: false }),
    );

    // an explicit "stopped typing" cancels the automatic timer
    socket.trigger("typing", { conversationId: "c2", isTyping: true });
    socket.trigger("typing", { conversationId: "c2", isTyping: false });
    const callsSoFar = dispatch.mock.calls.length;
    vi.advanceTimersByTime(10_000);
    expect(dispatch).toHaveBeenCalledTimes(callsSoFar);
  });

  it("reconnects when the server ends the connection, and only then", () => {
    const { socket } = setup();

    socket.trigger("disconnect", "transport close");
    expect(socket.connect).not.toHaveBeenCalled();

    socket.trigger("disconnect", "io server disconnect");
    expect(socket.connect).toHaveBeenCalledOnce();
  });

  it("refreshes the token and reconnects after an authentication error, but ignores other errors", async () => {
    vi.mocked(refreshSession).mockResolvedValue({
      user: admin,
      accessToken: "new-token",
    });
    const { socket } = setup();

    socket.trigger("connect_error", new Error("xhr poll error"));
    expect(refreshSession).not.toHaveBeenCalled();

    socket.trigger("connect_error", authError());
    await vi.waitFor(() => expect(socket.connect).toHaveBeenCalledTimes(1));
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it("ends the session when the token cannot be refreshed", async () => {
    vi.mocked(refreshSession).mockRejectedValue(new Error("no session"));
    const { socket, dispatch } = setup();

    socket.trigger("connect_error", authError());

    await vi.waitFor(() =>
      expect(dispatch).toHaveBeenCalledWith(sessionEnded()),
    );
    expect(socket.connect).not.toHaveBeenCalled();
  });

  it("gives up after three failed attempts instead of looping forever", () => {
    vi.mocked(refreshSession).mockResolvedValue({
      user: admin,
      accessToken: "new-token",
    });
    const { socket } = setup();

    for (let attempt = 0; attempt < 4; attempt++) {
      socket.trigger("connect_error", authError());
    }

    expect(refreshSession).toHaveBeenCalledTimes(3);
  });

  it("removes every handler when it is stopped", () => {
    const { socket, stop } = setup();
    expect(socket.totalListeners()).toBeGreaterThan(0);

    stop();

    expect(socket.totalListeners()).toBe(0);
  });

    it('forwards ticket events as upserts', () => {
    const { socket, dispatch } = setup();
    const created = ticket('aaaa');
    const resolved = { ...created, status: 'resolved' as const };

    socket.trigger('ticket:new', created);
    socket.trigger('ticket:updated', resolved);

    expect(dispatch).toHaveBeenNthCalledWith(1, ticketUpserted(created));
    expect(dispatch).toHaveBeenNthCalledWith(2, ticketUpserted(resolved));
  });
});
