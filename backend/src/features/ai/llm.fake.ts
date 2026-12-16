import type { ChatModel } from "./llm";

// A stand-in for the real language model, for automated tests only (LLM_PROVIDER=fake).
// It reads the prompt from prompt.ts and follows three simple rules. No network, no quota.
const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "you",
  "can",
  "are",
  "how",
  "what",
  "who",
  "why",
  "does",
  "this",
  "that",
  "with",
  "have",
  "has",
  "from",
  "about",
  "your",
  "our",
  "may",
  "will",
  "would",
  "could",
  "should",
]);
const words = (text: string) =>
  (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (word) => word.length > 2 && !STOP_WORDS.has(word),
  );

function readPrompt(prompt: string) {
  const question =
    /Customer's new message:\n([\s\S]*?)\n\nReply with the JSON object now\./
      .exec(prompt)?.[1]
      ?.trim() ?? "";
  const passage =
    /\[1\] \(.*\)\n([\s\S]*?)(?:\n\n\[2\]|\n\nConversation so far:)/
      .exec(prompt)?.[1]
      ?.trim() ?? "";
  return { question, passage };
}

function decide(question: string, passage: string) {
  const summary = `Customer asked: ${question.slice(0, 200)}`;

  if (/\b(human|person|agent|representative)\b/i.test(question)) {
    return {
      intent: "human_request",
      answer: "",
      used_passages: [],
      confidence: 0.9,
      escalate: true,
      summary,
      priority: "medium",
    };
  }

  const passageWords = words(passage);
  if (
    words(question).filter((word) => passageWords.includes(word)).length >= 2
  ) {
    const firstSentence = passage.split(/(?<=[.!?])\s/)[0];
    return {
      intent: "question",
      answer: `Here is what our help article says: ${firstSentence}`,
      used_passages: [1],
      confidence: 0.9,
      escalate: false,
      summary,
      priority: "low",
    };
  }

  return {
    intent: "question",
    answer: "",
    used_passages: [],
    confidence: 0.1,
    escalate: true,
    summary,
    priority: "medium",
  };
}

export const fakeChatModel: ChatModel = {
  async invoke(messages) {
    const { question, passage } = readPrompt(
      String(messages[messages.length - 1].content),
    );
    return { content: JSON.stringify(decide(question, passage)) };
  },
};
