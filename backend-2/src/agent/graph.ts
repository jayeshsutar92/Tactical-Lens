import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { ChatGroq } from '@langchain/groq';
import { END, START, StateGraph } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { config } from '../config/env.js';
import { AIProviderError, ConfigurationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import { TacticalAgentState, type TacticalAgentStateType } from './state.js';
import { createTacticalAgentTools } from './tools.js';

const OFF_TOPIC_REPLY =
  'I am the TacticalLens football tactics assistant and can only help with football tactics, formations, player positioning, coaching principles, and TacticalLens scenarios. Ask me to build or adjust a tactical board, run spatial geometry analysis, or explain a football concept.';

const EXPLICIT_OFF_TOPIC_PATTERN =
  /\b(cricket|ipl|bcci|wicket|batsman|bowler|leg[-\s]?spin|googly|basketball|nba|three[-\s]?pointer|slam\s+dunk|pick[-\s]?and[-\s]?roll|baseball|mlb|home\s+run|nfl|quarterback|touchdown|tennis|wimbledon|badminton|hockey|rugby|formula\s+1|f1\s+race|golf|chess|python|javascript|typescript|react\s+(hook|component)|html|css|sql\s+query|sorting\s+algorithm|binary\s+search|politics|election|president|prime\s+minister|stock\s+market|bitcoin|crypto|ethereum|recipe|cooking)\b/i;

const FOOTBALL_DOMAIN_PATTERN =
  /\b(football|soccer|tactic|tactics|tactical|formation|lineup|xi|press|pressing|gegenpress|counter[-\s]?press|low[-\s]?block|mid[-\s]?block|high[-\s]?press|build[-\s]?up|buildup|transition|zone\s*14|half[-\s]?space|cover\s+shadow|passing\s+lane|compactness|haramball|offside|pitch|ball|goal|goalkeeper|keeper|defender|center[-\s]?back|centre[-\s]?back|fullback|wingback|midfielder|pivot|winger|striker|forward|gk|cb|lcb|rcb|lb|rb|lwb|rwb|dm|cdm|cm|cam|am|lw|rw|st|cf|lm|rm|scenario|tacticallens|geometry|guardiola|klopp|simeone|mourinho|arteta|bielsa|sacchi|ancelotti|coach|coaching|manager|match|rest\s+defense|third[-\s]?man|overload|switch\s+of\s+play|corner\s+kick|free\s+kick|penalty|set\s+piece|jersey|squad)\b|\b\d-\d-\d(?:-\d)?\b/i;

const GREETING_ONLY_PATTERN =
  /^\s*(hi|hello|hey|good\s+(morning|afternoon|evening)|howdy|help|what\s+can\s+you\s+do)\b[!?. ]*$/i;

/**
 * Evaluates whether an incoming user prompt falls within TacticalLens's football-only domain.
 */
export function evaluateFootballDomain(
  message: string,
  hasActiveScenario = false
): boolean {
  const trimmed = message.trim();
  if (!trimmed) return false;

  if (EXPLICIT_OFF_TOPIC_PATTERN.test(trimmed)) {
    return false;
  }

  if (FOOTBALL_DOMAIN_PATTERN.test(trimmed)) {
    return true;
  }

  if (GREETING_ONLY_PATTERN.test(trimmed)) {
    return true;
  }

  // Short board-action follow-ups on an already loaded scenario without off-topic keywords
  if (
    hasActiveScenario &&
    /\b(move|put|place|shift|drag|push|drop|swap|rename|number|analyze|analyse|check|run|update|where|who|why|how)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }

  return false;
}

export interface AgentModelLike {
  bindTools?: (tools: StructuredToolInterface[]) => {
    invoke: (messages: BaseMessage[]) => Promise<AIMessage>;
  };
  invoke: (messages: BaseMessage[]) => Promise<AIMessage>;
}

export interface TacticalGraphOptions {
  /** Optional model override used for deterministic unit testing without live Groq calls. */
  model?: AgentModelLike;
  maxToolIterations?: number;
}

function getLatestHumanMessageText(messages: BaseMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (msg instanceof HumanMessage || msg._getType() === 'human') {
      return typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
    }
  }
  return '';
}

function buildAgentSystemPrompt(activeScenarioId: string | null): string {
  return [
    'You are the TacticalLens Football Tactical Intelligence Agent.',
    'You strictly assist with football tactics, formations, player instructions, coaching theory, and TacticalLens 105x68m pitch scenarios.',
    '',
    `Active scenario ID: ${activeScenarioId ?? 'none (no scenario selected yet)'}`,
    'Pitch coordinate system: 105m length (x: 1..104, attacking team builds left -> right toward x=105) by 68m width (y: 1..67).',
    '',
    'Tool usage rules:',
    '- Call `search_tactical_rag` when coaching doctrine, tactical theory, or training concepts add authoritative value.',
    '- Call `create_scenario` when the user asks to create/set up a new tactical board or match matchup.',
    '- Call `update_players_and_ball` when the user asks to move players, change names/numbers/roles, or move the ball on the active scenario.',
    '- Call `run_geometry_analysis` BEFORE citing any player distances, passing lanes, cover shadows, compactness dimensions, or Zone 14 density metrics for a scenario.',
    '- Never fabricate player coordinates or spatial distances. If no scenario is active when the user asks to analyze or edit the board, explain clearly or offer to create one first.',
    '- Never mention internal user IDs or raw backend configuration.',
  ].join('\n');
}

function createDefaultGroqModel(): ChatGroq {
  if (
    !config.groqApiKey ||
    config.groqApiKey.trim() === '' ||
    config.groqApiKey.startsWith('your_')
  ) {
    throw new ConfigurationError(
      'GROQ_API_KEY is not configured. Set a valid key to use the TacticalLens AI agent.'
    );
  }

  return new ChatGroq({
    apiKey: config.groqApiKey,
    model: config.groqModel,
    temperature: 0.2,
    maxTokens: 2048,
    maxRetries: config.groqMaxRetries,
  });
}

function parseJsonSafe(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Compiles the TacticalLens LangGraph StateGraph with:
 * - Football-only domain guardrail (`guardrail_node`)
 * - Tool-bound Groq tactical router (`router_agent_node`)
 * - Conditional Zod tool execution loop (`tools_node`)
 */
export function createTacticalAgentGraph(options: TacticalGraphOptions = {}) {
  const maxToolIterations = options.maxToolIterations ?? 6;

  const guardrailNode = async (
    state: TacticalAgentStateType
  ): Promise<Partial<TacticalAgentStateType>> => {
    const latestText = getLatestHumanMessageText(state.messages);
    const allowed = evaluateFootballDomain(latestText, Boolean(state.activeScenarioId));
    return { domainAllowed: allowed };
  };

  const offTopicRedirectNode = async (): Promise<Partial<TacticalAgentStateType>> => {
    return {
      domainAllowed: false,
      messages: [new AIMessage(OFF_TOPIC_REPLY)],
    };
  };

  const routerAgentNode = async (
    state: TacticalAgentStateType
  ): Promise<Partial<TacticalAgentStateType>> => {
    const baseModel = options.model ?? createDefaultGroqModel();
    const tools = createTacticalAgentTools({
      userId: state.userId,
      getActiveScenarioId: () => state.activeScenarioId,
    });

    const systemMessage = new SystemMessage(buildAgentSystemPrompt(state.activeScenarioId));
    const runnable =
      state.toolsUsed.length < maxToolIterations && typeof baseModel.bindTools === 'function'
        ? baseModel.bindTools(tools)
        : baseModel;

    try {
      const response = await runnable.invoke([systemMessage, ...state.messages]);
      return { messages: [response] };
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;
      const errMsg = (err as Error)?.message || String(err);
      logger.error(`LangGraph router_agent_node failed: ${errMsg}`);
      throw new AIProviderError(`Tactical agent inference failed: ${errMsg}`);
    }
  };

  const toolsNode = async (
    state: TacticalAgentStateType
  ): Promise<Partial<TacticalAgentStateType>> => {
    let trackedScenarioId = state.activeScenarioId;
    const tools = createTacticalAgentTools({
      userId: state.userId,
      getActiveScenarioId: () => trackedScenarioId,
    });

    const prebuiltToolNode = new ToolNode(tools);
    const toolOutcome = (await prebuiltToolNode.invoke(state)) as {
      messages?: ToolMessage[];
    };

    const returnedMessages = Array.isArray(toolOutcome?.messages) ? toolOutcome.messages : [];
    const executedToolNames: string[] = [];
    let mutated = false;
    let lastToolResult: Record<string, unknown> | null = state.lastToolResult;

    for (const msg of returnedMessages) {
      if (msg.name) {
        executedToolNames.push(msg.name);
      }
      const parsed = parseJsonSafe(msg.content);
      if (parsed) {
        lastToolResult = parsed;
        if (parsed.boardMutated === true) {
          mutated = true;
        }
        if (typeof parsed.activeScenarioId === 'string' && parsed.activeScenarioId.length > 0) {
          trackedScenarioId = parsed.activeScenarioId;
        }
      }
    }

    return {
      messages: returnedMessages,
      toolsUsed: executedToolNames,
      boardMutated: mutated,
      activeScenarioId: trackedScenarioId,
      lastToolResult,
    };
  };

  const routeAfterGuardrail = (state: TacticalAgentStateType): 'router_agent' | 'off_topic_redirect' => {
    return state.domainAllowed ? 'router_agent' : 'off_topic_redirect';
  };

  const routeAfterRouter = (state: TacticalAgentStateType): 'tools' | typeof END => {
    if (state.toolsUsed.length >= maxToolIterations) {
      return END;
    }
    const lastMessage = state.messages[state.messages.length - 1];
    const aiMsg = lastMessage as AIMessage | undefined;
    if (aiMsg && Array.isArray(aiMsg.tool_calls) && aiMsg.tool_calls.length > 0) {
      return 'tools';
    }
    return END;
  };

  const graph = new StateGraph(TacticalAgentState)
    .addNode('guardrail', guardrailNode)
    .addNode('off_topic_redirect', offTopicRedirectNode)
    .addNode('router_agent', routerAgentNode)
    .addNode('tools', toolsNode)
    .addEdge(START, 'guardrail')
    .addConditionalEdges('guardrail', routeAfterGuardrail, {
      router_agent: 'router_agent',
      off_topic_redirect: 'off_topic_redirect',
    })
    .addEdge('off_topic_redirect', END)
    .addConditionalEdges('router_agent', routeAfterRouter, {
      tools: 'tools',
      [END]: END,
    })
    .addEdge('tools', 'router_agent');

  return graph.compile();
}

export interface AgentChatInput {
  message: string;
  userId: string;
  activeScenarioId?: string | null;
  threadId?: string;
}

export interface AgentChatOutput {
  reply: string;
  activeScenarioId: string | null;
  boardMutated: boolean;
  domainAllowed: boolean;
  toolsUsed: string[];
}

/**
 * Executes a single user turn through the TacticalLens LangGraph StateGraph.
 */
export async function runTacticalAgentTurn(
  input: AgentChatInput,
  options: TacticalGraphOptions = {}
): Promise<AgentChatOutput> {
  const compiled = createTacticalAgentGraph(options);
  const finalState = await compiled.invoke({
    messages: [new HumanMessage(input.message)],
    userId: input.userId,
    activeScenarioId: input.activeScenarioId ?? null,
    domainAllowed: true,
    boardMutated: false,
    lastToolResult: null,
    toolsUsed: [],
  });

  const lastMessage = finalState.messages[finalState.messages.length - 1];
  const reply =
    lastMessage && typeof lastMessage.content === 'string' && lastMessage.content.trim().length > 0
      ? lastMessage.content
      : 'Tactical action completed.';

  return {
    reply,
    activeScenarioId: finalState.activeScenarioId ?? null,
    boardMutated: Boolean(finalState.boardMutated),
    domainAllowed: Boolean(finalState.domainAllowed),
    toolsUsed: Array.isArray(finalState.toolsUsed) ? finalState.toolsUsed : [],
  };
}
