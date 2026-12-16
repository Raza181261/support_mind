import { describe, it, expect, vi, afterEach } from "vitest";
import { buildMessages } from "./prompt";
import { parseDecision, decideOutcome } from "./decision";
import type { AiSettings, Passage } from "./ai.types";
import { fakeChatModel } from "./llm.fake";

const settings: AiSettings = {
  enabled: true,
  minConfidence: 0.6,
  minMatchScore: 0.25,
  maxPassages: 4,
};
const passages: Passage[] = [
  {
    chunkId: "c1",
    sourceId: "s1",
    title: "returns (1).txt",
    content:
      "Items may be returned within 14 days of delivery. Items must be unused.",
    score: 0.8,
  },
];

// Runs the fake through the same prompt and the same decision rules the real model goes through
async function outcomeFor(question: string, found: Passage[] = passages) {
  const reply = await fakeChatModel.invoke(buildMessages(question, [], found));
  const decision = parseDecision(String(reply.content));
  expect(decision).not.toBeNull();
  return decideOutcome(decision!, found, settings, question);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("fake chat model (unit)", () => {
  it("answers from the first passage when the question shares words with it", async () => {
    const outcome = await outcomeFor("Can items be returned within 14 days?");

    expect(outcome).toMatchObject({
      kind: "answer",
      citations: [{ title: "returns (1).txt" }],
    });
    expect(outcome.kind === "answer" && outcome.reply).toContain(
      "Items may be returned within 14 days of delivery.",
    );
  });

  it("hands over a question the passages do not cover", async () => {
    expect(
      await outcomeFor("What is the weather in Lahore today?"),
    ).toMatchObject({ kind: "escalate", reason: "no_knowledge" });
  });

  it("recognises a request for a person", async () => {
    expect(await outcomeFor("I want to talk to a human")).toMatchObject({
      kind: "escalate",
      reason: "customer_requested",
    });
  });

  it("hands over when there are no passages at all", async () => {
    expect(
      await outcomeFor("Can items be returned within 14 days?", []),
    ).toMatchObject({ kind: "escalate" });
  });

  it("refuses to be switched on in production", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("LLM_PROVIDER", "fake");

    await expect(import("../../config/env")).rejects.toThrow(/tests only/);
  });
});
