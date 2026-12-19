import type { BaseMessage } from '@langchain/core/messages';
import { Annotation, messagesStateReducer } from '@langchain/langgraph';

/**
 * Strictly typed LangGraph state contract for TacticalLens agent execution.
 * `userId` is populated exclusively from authenticated server identity (`req.user.userId`)
 * and is never writable by tool calls or model prompts.
 */
export const TacticalAgentState = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  userId: Annotation<string>({
    reducer: (prev, next) => prev || next,
    default: () => '',
  }),
  activeScenarioId: Annotation<string | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  domainAllowed: Annotation<boolean>({
    reducer: (_prev, next) => next,
    default: () => true,
  }),
  boardMutated: Annotation<boolean>({
    reducer: (prev, next) => prev || next,
    default: () => false,
  }),
  lastToolResult: Annotation<Record<string, unknown> | null>({
    reducer: (_prev, next) => next,
    default: () => null,
  }),
  toolsUsed: Annotation<string[]>({
    reducer: (prev, next) => Array.from(new Set([...prev, ...next])),
    default: () => [],
  }),
});

export type TacticalAgentStateType = typeof TacticalAgentState.State;
