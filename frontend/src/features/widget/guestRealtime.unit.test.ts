import { describe, it, expect, vi } from "vitest";
import { FakeSocket } from "../../../tests/fakeSocket";
import { conversation, message } from "../../../tests/fixtures";
import { registerGuestRealtime } from "./guestRealtime";
import {
  conversationUpdated,
  messageReceived,
  typingChanged,
  assistantWorkingChanged,
} from "./widgetSlice";

function setup(conversationId: string | null = "c1") {
  const socket = new FakeSocket();
  const dispatch = vi.fn();
  const onExpired = vi.fn();
  const stop = registerGuestRealtime(
    socket,
    dispatch as never,
    () => conversationId,
    onExpired,
  );
  return { socket, dispatch, onExpired, stop };
}

const thunkCalls = (dispatch: ReturnType<typeof vi.fn>) =>
  dispatch.mock.calls.filter(([action]) => typeof action === "function").length;

describe("guest realtime events (unit)", () => {
  it("rejoins the conversation and catches up whenever it connects", () => {
    const { socket, dispatch } = setup("c1");

    socket.trigger("connect");

    expect(thunkCalls(dispatch)).toBe(1);
  });

  it("does nothing on connect when there is no conversation yet", () => {
    const { socket, dispatch } = setup(null);

    socket.trigger("connect");

    expect(thunkCalls(dispatch)).toBe(0);
  });

  it("forwards new messages to the store", () => {
    const { socket, dispatch } = setup();
    const incoming = message("m1", "c1", "agent", "It ships tomorrow.");

    socket.trigger("message:new", incoming);

    expect(dispatch).toHaveBeenCalledWith(messageReceived(incoming));
  });

  it("forwards conversation updates as an id and a status only", () => {
    const { socket, dispatch } = setup();

    socket.trigger(
      "conversation:updated",
      conversation("c1", "guest-1", { status: "closed" }),
    );

    expect(dispatch).toHaveBeenCalledWith(
      conversationUpdated({ id: "c1", status: "closed" }),
    );
  });

  it("shows that support is typing and clears it by itself", () => {
    vi.useFakeTimers();
    const { socket, dispatch } = setup();

    socket.trigger("typing", { conversationId: "c1", isTyping: true });
    expect(dispatch).toHaveBeenLastCalledWith(typingChanged(true));

    vi.advanceTimersByTime(5000);
    expect(dispatch).toHaveBeenLastCalledWith(typingChanged(false));
  });

  it("ends the guest session when the token expires, and only for token errors", () => {
    const { socket, onExpired } = setup();

    socket.trigger("auth:expired");
    socket.trigger("connect_error", new Error("Invalid or expired token"));
    socket.trigger("connect_error", new Error("xhr poll error"));

    expect(onExpired).toHaveBeenCalledTimes(2);
  });

  it("removes every handler when it is stopped", () => {
    const { socket, stop } = setup();

    stop();

    expect(socket.totalListeners()).toBe(0);
  });

    it('shows that the assistant is working, and clears it by itself after a minute', () => {
    vi.useFakeTimers();
    const { socket, dispatch } = setup();

    socket.trigger('assistant:working', { conversationId: 'c1', working: true });
    expect(dispatch).toHaveBeenLastCalledWith(assistantWorkingChanged(true));

    vi.advanceTimersByTime(59_999);
    expect(dispatch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(dispatch).toHaveBeenLastCalledWith(assistantWorkingChanged(false));
  });

  it("catches up on messages when the assistant finishes", () => {
    const { socket, dispatch } = setup("c1");

    socket.trigger("assistant:working", {
      conversationId: "c1",
      working: false,
    });

    expect(dispatch).toHaveBeenCalledWith(assistantWorkingChanged(false));
    expect(thunkCalls(dispatch)).toBe(1);
  });
});
