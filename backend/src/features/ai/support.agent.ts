import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import type { BaseMessage } from "@langchain/core/messages";
import type {
  AiSettings,
  ChatTurn,
  Decision,
  Outcome,
  Passage,
} from "./ai.types";
import { decideOutcome, escalationOutcome, parseDecision } from "./decision";
import { buildMessages } from "./prompt";

export type AgentDeps = {
  retrieve: (
    tenantId: string,
    question: string,
    limit: number,
  ) => Promise<Passage[]>;
  ask: (messages: BaseMessage[]) => Promise<string>;
};
export type AgentInput = {
  tenantId: string;
  question: string;
  history: ChatTurn[];
  settings: AiSettings;
};
export type SupportAgent = { run: (input: AgentInput) => Promise<Outcome> };

// The shared notebook that every step reads from and writes to
const State = Annotation.Root({
  tenantId: Annotation<string>(),
  question: Annotation<string>(),
  history: Annotation<ChatTurn[]>(),
  settings: Annotation<AiSettings>(),
  passages: Annotation<Passage[]>(),
  decision: Annotation<Decision | undefined>(),
  outcome: Annotation<Outcome | undefined>(),
});

// The graph only DECIDES. Saving messages and tickets is the service's job, so a test can run
// the whole graph with a fake model and nothing else.
export function createSupportAgent(deps: AgentDeps): SupportAgent {
  const graph = new StateGraph(State)
    .addNode("retrieve", async (state) => {
      try {
        const passages = await deps.retrieve(
          state.tenantId,
          state.question,
          state.settings.maxPassages,
        );
        // Nothing came back at all, so this company has no knowledge yet: no point asking the model
        if (passages.length === 0) {
          return {
            passages,
            outcome: escalationOutcome("no_knowledge", state.question),
          };
        }
        return { passages };
      } catch (error) {
        console.error("[ai] retrieval failed:", error);
        return {
          passages: [],
          outcome: escalationOutcome("ai_error", state.question),
        };
      }
    })
    .addNode("generate", async (state) => {
      try {
        const text = await deps.ask(
          buildMessages(state.question, state.history, state.passages),
        );
        const decision = parseDecision(text);
        if (!decision) {
          console.error("[ai] the model sent an unreadable answer");
          return { outcome: escalationOutcome("ai_error", state.question) };
        }
        return { decision };
      } catch (error) {
        console.error("[ai] the model call failed:", (error as Error).message);
        return { outcome: escalationOutcome("ai_error", state.question) };
      }
    })
    .addNode("decide", (state) => ({
      outcome: decideOutcome(
        state.decision!,
        state.passages,
        state.settings,
        state.question,
      ),
    }))
    .addEdge(START, "retrieve")
    // Branches: if a step already reached a verdict (an escalation), skip the rest
    .addConditionalEdges("retrieve", (state) =>
      state.outcome ? END : "generate",
    )
    .addConditionalEdges("generate", (state) =>
      state.outcome ? END : "decide",
    )
    .addEdge("decide", END)
    .compile();

  return {
    async run(input) {
      const result = await graph.invoke(input);
      return result.outcome ?? escalationOutcome("ai_error", input.question);
    },
  };
}
