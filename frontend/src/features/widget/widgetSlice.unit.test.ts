import { describe, it, expect } from "vitest";
import { conversation, message } from "../../../tests/fixtures";
import reducer, {
  conversationStarted,
  conversationUpdated,
  messageReceived,
  catchUpGuest,
  restoreGuest,
  sessionExpired,
  assistantWorkingChanged,
  type WidgetState,
} from "./widgetSlice";

const initial = reducer(undefined, { type: "init" });
const stateWith = (patch: Partial<WidgetState>): WidgetState => ({
  ...initial,
  ...patch,
});
const GUEST_ID = "aaaa1111-0000-4000-8000-000000000001";

describe("widget reducer (unit)", () => {
  it("starting a new conversation clears the old messages and the closed flag", () => {
    const state = reducer(
      stateWith({
        conversationId: "c1",
        closed: true,
        agentTyping: true,
        messages: [message("m1", "c1", "customer", "old")],
      }),
      conversationStarted("c2"),
    );

    expect(state).toMatchObject({
      conversationId: "c2",
      closed: false,
      agentTyping: false,
      messages: [],
    });
  });

  it("adds an incoming message once, and ignores other conversations", () => {
    const m1 = message("m1", "c1", "agent", "hello");
    let state = stateWith({ conversationId: "c1" });

    state = reducer(state, messageReceived(m1));
    state = reducer(state, messageReceived(m1));
    state = reducer(
      state,
      messageReceived(message("m9", "c9", "agent", "not for us")),
    );

    expect(state.messages.map((m) => m.id)).toEqual(["m1"]);
  });

  it("keeps a realtime message received while history is catching up", () => {
    const customerMessage = message("m1", "c1", "customer", "hello");
    const aiMessage = message("m2", "c1", "ai", "Here is an answer");
    const state = reducer(
      stateWith({ conversationId: "c1", messages: [customerMessage, aiMessage] }),
      catchUpGuest.fulfilled(
        { conversationId: "c1", messages: [customerMessage], status: "open" },
        "request-id",
        "c1",
      ),
    );

    expect(state.messages.map((item) => item.id)).toEqual(["m1", "m2"]);
  });

  it("marks the conversation closed when support closes it", () => {
    const state = reducer(
      stateWith({ conversationId: "c1" }),
      conversationUpdated({ id: "c1", status: "closed" }),
    );

    expect(state.closed).toBe(true);
  });

  it("ignores updates for other conversations and updates that do not close it", () => {
    let state = stateWith({ conversationId: "c1" });

    state = reducer(state, conversationUpdated({ id: "c9", status: "closed" }));
    state = reducer(state, conversationUpdated({ id: "c1", status: "open" }));

    expect(state.closed).toBe(false);
  });

  it("forgets the whole session when it expires", () => {
    const state = reducer(
      stateWith({
        status: "ready",
        hasSession: true,
        conversationId: "c1",
        messages: [message("m1", "c1", "customer", "hello")],
      }),
      sessionExpired(),
    );

    expect(state).toEqual({ ...initial, status: "ready" });
  });

  it("restores an open conversation with its messages", () => {
    const m1 = message("m1", "c1", "customer", "hello");

    const state = reducer(
      initial,
      restoreGuest.fulfilled(
        { conversation: conversation("c1", GUEST_ID), messages: [m1] },
        "request-id",
        "key123",
      ),
    );

    expect(state).toMatchObject({
      status: "ready",
      hasSession: true,
      conversationId: "c1",
      messages: [m1],
    });
  });

  it("finishes loading without a session when there is nothing to restore", () => {
    const state = reducer(
      initial,
      restoreGuest.fulfilled(null, "request-id", "key123"),
    );

    expect(state).toMatchObject({
      status: "ready",
      hasSession: false,
      conversationId: null,
    });
  });
  it("remembers that the assistant is working, and forgets it for a new conversation", () => {
    let state = reducer(initial, assistantWorkingChanged(true));
    expect(state.assistantWorking).toBe(true);

    state = reducer(state, conversationStarted("c2"));
    expect(state.assistantWorking).toBe(false);
  });
});
