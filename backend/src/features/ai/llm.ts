import { ChatOpenAI } from "@langchain/openai";
import type { BaseMessage } from "@langchain/core/messages";
import { env } from "../../config/env";
import { fakeChatModel } from "./llm.fake";

// The small part of a chat model we use. A plain object with an invoke() works too, which tests rely on.
export type ChatModel = {
  invoke(messages: BaseMessage[]): Promise<{ content: unknown }>;
};

export class LlmError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LlmError";
  }
}

let current: ChatModel | null = null;

// Built on first use, so the server starts even without a key
// export function getChatModel(): ChatModel {
//   if (!current) {
//     current = new ChatOpenAI({
//       model: env.llmModel,
//       apiKey: env.llmApiKey,
//       temperature: 0,
//       maxTokens: env.llmMaxTokens,
//       timeout: env.llmTimeoutMs,
//       maxRetries: 0, // hidden retries would burn the free daily limit
//       configuration: { baseURL: env.llmBaseUrl },
//     }) as unknown as ChatModel;
//   }
//   return current;
// }

export function getChatModel(): ChatModel {
  if (!current) {
    current =
      env.llmProvider === "fake"
        ? fakeChatModel
        : (new ChatOpenAI({
            model: env.llmModel,
            apiKey: env.llmApiKey,
            temperature: 0,
            maxTokens: env.llmMaxTokens,
            timeout: env.llmTimeoutMs,
            maxRetries: 0, // hidden retries would burn the free daily limit
            configuration: { baseURL: env.llmBaseUrl },
          }) as unknown as ChatModel);
  }
  return current;
}

export function setChatModel(model: ChatModel | null): void {
  current = model;
}

export function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        typeof part === "string"
          ? part
          : typeof part?.text === "string"
            ? part.text
            : "",
      )
      .join("");
  }
  return "";
}

function describeFailure(error: unknown): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 429)
    return "The language model is busy, or its free limit is used up (429).";
  if (status === 401 || status === 403)
    return "The language model rejected the API key.";
  if (status === 402) return "The language model account has no credits.";
  return "The language model request failed.";
}

export async function askModel(
  messages: BaseMessage[],
  model?: ChatModel,
): Promise<string> {
  try {
    const reply = await (model ?? getChatModel()).invoke(messages);
    return contentToText(reply.content);
  } catch (error) {
    throw new LlmError(describeFailure(error));
  }
}
