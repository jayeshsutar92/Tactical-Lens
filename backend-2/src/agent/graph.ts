import crypto from 'crypto';
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import { ChatGroq } from '@langchain/groq';
import { Command, END, MemorySaver, START, StateGraph, interrupt } from '@langchain/langgraph';
import { ToolNode } from '@langchain/langgraph/prebuilt';
import { config } from '../config/env.js';
import { PresetService } from '../services/presetService.js';
import { ScenarioService } from '../services/scenarioService.js';
import {
  AIProviderError,
  ConfigurationError,
  EntityNotFoundError,
  ForbiddenError,
} from '../utils/errors.js';
import { logger } from '../utils/logger.js';
import {
  type PendingConfirmation,
  TacticalAgentState,
  type TacticalAgentStateType,
} from './state.js';
import {
  createTacticalAgentTools,
  executeDeletePresetAfterConfirmation,
  executeDeleteScenarioAfterConfirmation,
} from './tools.js';

const OFF_TOPIC_REPLY =
  'I am the TacticalLens football tactics assistant and can only help with football tactics, formations, player positioning, coaching principles, and TacticalLens scenarios. Ask me to build or adjust a tactical board, run spatial geometry analysis, or explain a football concept.';

const EXPLICIT_OFF_TOPIC_PATTERN =
  /\b(cricket|ipl|bcci|wicket|batsman|bowler|leg[-\s]?spin|googly|basketball|nba|three[-\s]?pointer|slam\s+dunk|pick[-\s]?and[-\s]?roll|baseball|mlb|home\s+run|nfl|quarterback|touchdown|tennis|wimbledon|badminton|hockey|rugby|formula\s+1|f1\s+race|golf|chess|python|javascript|typescript|react\s+(hook|component)|html|css|sql\s+query|sorting\s+algorithm|binary\s+search|coding|programming|math\s+homework|homework|politics|election|president|prime\s+minister|stock\s+market|bitcoin|crypto|ethereum|recipe|cooking)\b/i;

const FOOTBALL_DOMAIN_PATTERN =
  /\b(football|soccer|tactic|tactics|tactical|formation|preset|presets|lineup|xi|press|pressing|gegenpress|counter[-\s]?press|low[-\s]?block|mid[-\s]?block|high[-\s]?press|build[-\s]?up|buildup|transition|zone\s*14|half[-\s]?space|cover\s+shadow|passing\s+lane|compactness|haramball|offside|pitch|ball|goal|goalkeeper|keeper|defender|center[-\s]?back|centre[-\s]?back|fullback|wingback|midfielder|pivot|winger|striker|forward|gk|cb|lcb|rcb|lb|rb|lwb|rwb|dm|cdm|cm|cam|am|lw|rw|st|cf|lm|rm|scenario|tacticallens|geometry|guardiola|klopp|simeone|mourinho|arteta|bielsa|sacchi|ancelotti|coach|coaching|manager|match|rest\s+defense|third[-\s]?man|overload|switch\s+of\s+play|corner\s+kick|free\s+kick|penalty|set\s+piece|jersey|squad)\b|\b\d-\d-\d(?:-\d)?\b/i;

const CONVERSATIONAL_CLAUSE_PATTERN =
  /^(?:hi|hello|hey|yo|sup|howdy|greetings|good\s+(?:morning|afternoon|evening|night)|what'?s\s+up|how\s+are\s+you(?:\s+doing)?|how'?s\s+it\s+going|who\s+are\s+you|what\s+are\s+you|what\s+can\s+you\s+do|what\s+do\s+you\s+do|help(?:\s+me)?|thanks?(?:\s+(?:a\s+lot|so\s+much))?|thank\s+you(?:\s+(?:very\s+much|so\s+much))?|thx|ty|appreciate\s+it|much\s+appreciated|ok|okay|got\s+it|understood|sounds\s+good|makes\s+sense|cool|nice|great|awesome|perfect|alright|all\s+right|sure|bye|goodbye|see\s+(?:you|ya)(?:\s+later)?|take\s+care)(?:\s+(?:there|ai|bot|assistant|coach|mate|friend|everyone|team))?$/i;

const THANKS_OR_ACK_PATTERN =
  /\b(thanks?|thank\s+you|thx|ty|appreciate\s+it|much\s+appreciated|got\s+it|understood|sounds\s+good|makes\s+sense|ok|okay|cool|nice|great|awesome|perfect|alright|all\s+right|sure)\b/i;

const FAREWELL_PATTERN = /\b(bye|goodbye|see\s+(?:you|ya)|take\s+care|good\s+night)\b/i;

/**
 * Checks whether the input consists purely of casual greetings, formalities, or assistant meta-questions.
 */
export function isConversationalOpenerOrFormality(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || EXPLICIT_OFF_TOPIC_PATTERN.test(trimmed)) {
    return false;
  }

  // Split multi-part polite openers (e.g. "Hey there, how are you?" or "Okay, thanks!")
  const clauses = trimmed
    .split(/[,;!?.]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (clauses.length === 0) return false;
  return clauses.every((clause) => CONVERSATIONAL_CLAUSE_PATTERN.test(clause));
}

function buildConversationalReply(message: string): string {
  if (FAREWELL_PATTERN.test(message)) {
    return 'See you on the touchline! Come back anytime to build tactical boards, test pressing shapes, or analyze football concepts.';
  }
  if (THANKS_OR_ACK_PATTERN.test(message) && !/\b(hi|hello|hey|who|what|how|help)\b/i.test(message)) {
    return "You're welcome! Tell me whenever you want to create or edit a scenario, move players, or break down a football tactic.";
  }
  return "Hey! I'm TacticalLens's football tactical assistant. Tell me a formation to build, a player to move, or a football concept to break down.";
}

/** Shared in-memory checkpointer persisting paused HITL threads across HTTP calls. */
const sharedCheckpointer = new MemorySaver();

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

  if (isConversationalOpenerOrFormality(trimmed)) {
    return true;
  }

  if (
    hasActiveScenario &&
    /\b(move|put|place|shift|drag|push|drop|swap|rename|delete|remove|number|analyze|analyse|check|run|update|where|who|why|how)\b/i.test(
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
  checkpointer?: MemorySaver;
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

export function buildAgentSystemPrompt(activeScenarioId: string | null): string {
  return [
    'You are the TacticalLens Football Tactical Intelligence Agent.',
    'You strictly assist with football tactics, formations, player instructions, coaching theory, reusable presets, and TacticalLens 105x68m pitch scenarios.',
    '',
    `Active scenario ID: ${activeScenarioId ?? 'none (no scenario selected yet)'}`,
    'Pitch coordinate system: 105m length (x: 1..104, attacking team builds left -> right toward x=105) by 68m width (y: 1..67).',
    '',
    'Tool usage rules:',
    '- Call `search_tactical_rag` when coaching doctrine, tactical theory, or training concepts add authoritative value.',
    '- Call `create_scenario` when the user asks to create/set up a new tactical board or match matchup. Keep `tactical_situation` concise (under 150 characters), `title` under 120 characters, and `description` under 500 characters.',
    '- Call `update_scenario` when the user asks to rename the active board or update its `title`, `description`, `tactical_situation`, or `match_phase`.',
    '- Call `rename_player` when changing only a player name or jersey number without moving coordinates.',
    '- Call `update_players_and_ball` when the user asks to rename players (`newName`), change jersey numbers (`newJerseyNumber`), update roles, move players (`x`, `y`), or move the ball on the active scenario.',
    '- Call `run_geometry_analysis` BEFORE citing any player distances, passing lanes, cover shadows, compactness dimensions, or Zone 14 density metrics for a scenario.',
    '- Call `create_preset`, `update_preset`, `delete_preset`, or `delete_scenario` to manage presets or delete a board (`delete_preset` and `delete_scenario` trigger confirmation automatically; call them alone).',
    '- Never fabricate player coordinates or spatial distances. If no scenario is active when the user asks to analyze or edit the board, explain clearly or offer to create one first.',
    '- Respond warmly to greetings, small talk, and meta-questions without calling any tools.',
    '- Never mention internal user IDs or raw backend configuration.',
    '',
    'Response style & formatting rules:',
    '- Speak naturally like a football coach chatting in a narrow side drawer: use clear, direct conversational prose in 2-4 short paragraphs or a few clean lines.',
    '- NEVER use Markdown headings (`#`, `##`, `###`), horizontal rules (`---`), nested bullet trees, or excessive `**bold**` emphasis.',
    '- Only use a compact table when genuinely helpful for side-by-side comparisons (roles, formations, or drills).',
    '- Keep replies scannable and offer to build or adjust the tactical board when visualizing would help.',
  ].join('\n');
}

/**
 * Instantiates the Groq chat model dedicated to LangGraph agent routing/execution.
 */
export function createDefaultGroqModel(): ChatGroq {
  if (
    !config.groqAgentApiKey ||
    config.groqAgentApiKey.trim() === '' ||
    config.groqAgentApiKey.startsWith('your_')
  ) {
    throw new ConfigurationError(
      'GROQ_API_KEY_1 is not configured. Set a valid key to use the TacticalLens AI agent.'
    );
  }

  return new ChatGroq({
    apiKey: config.groqAgentApiKey,
    model: config.groqAgentModel || 'openai/gpt-oss-120b',
    temperature: 0.2,
    maxTokens: 2048,
    maxRetries: 1,
  });
}

/**
 * Trims conversation history passed to the LangGraph LLM down to the most recent
 * `maxMessages` turns while stripping any orphaned leading ToolMessage whose
 * preceding assistant tool_call fell outside the window.
 */
export function trimAgentMessages(messages: BaseMessage[], maxMessages = 6): BaseMessage[] {
  const recent = messages.slice(-Math.max(1, maxMessages));
  while (
    recent.length > 0 &&
    (recent[0] instanceof ToolMessage || recent[0]._getType() === 'tool')
  ) {
    recent.shift();
  }
  return recent;
}

function isToolUseFailedError(err: unknown): boolean {
  const errObj = err as { status?: number; code?: string; error?: { code?: string }; message?: string };
  const msg = errObj?.message || String(err);
  const code = errObj?.error?.code || errObj?.code || '';
  return (
    code === 'tool_use_failed' ||
    /tool_use_failed|tool call validation failed|failed to call a function/i.test(msg)
  );
}

function isRateLimitError(err: unknown): boolean {
  const errObj = err as { status?: number; message?: string };
  const msg = errObj?.message || String(err);
  return (
    errObj?.status === 429 ||
    /\b429\b|rate[_\s-]?limit|too many requests|tokens per minute|requests per minute/i.test(msg)
  );
}

function extractRetryAfterHint(err: unknown): string | null {
  const errObj = err as {
    headers?: Record<string, unknown> & { get?: (name: string) => string | null };
    response?: { headers?: Record<string, unknown> & { get?: (name: string) => string | null } };
    message?: string;
  };
  const headerVal =
    errObj?.headers?.get?.('retry-after') ??
    errObj?.headers?.['retry-after'] ??
    errObj?.response?.headers?.get?.('retry-after') ??
    errObj?.response?.headers?.['retry-after'];

  if (typeof headerVal === 'string' && headerVal.trim()) {
    return `${headerVal.trim()}s`;
  }
  if (typeof headerVal === 'number' && Number.isFinite(headerVal)) {
    return `${Math.ceil(headerVal)}s`;
  }

  const msg = errObj?.message || '';
  const match = msg.match(/try again in\s+([0-9]+(?:\.[0-9]+)?\s*(?:ms|s|m))/i);
  return match ? match[1].replace(/\s+/g, '') : null;
}

function buildRateLimitReply(err: unknown): AIMessage {
  const retryHint = extractRetryAfterHint(err);
  logger.warn(
    `LangGraph router_agent_node hit 429 rate limit${retryHint ? ` (retry-after: ${retryHint})` : ''}.`
  );
  return new AIMessage(
    retryHint
      ? `Groq AI rate limit reached. Please wait about ${retryHint} before sending your next message.`
      : 'Groq AI rate limit reached. Please wait a few seconds before sending your next message.'
  );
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
 * - Human-in-the-loop confirmation gate (`confirm_destructive_node` via `interrupt()`)
 * - MemorySaver checkpointer supporting pause/resume by `thread_id`
 */
export function createTacticalAgentGraph(options: TacticalGraphOptions = {}) {
  const maxToolIterations = options.maxToolIterations ?? 6;
  const checkpointer = options.checkpointer ?? sharedCheckpointer;

  const guardrailNode = async (
    state: TacticalAgentStateType
  ): Promise<Partial<TacticalAgentStateType>> => {
    const latestText = getLatestHumanMessageText(state.messages);
    const allowed = evaluateFootballDomain(latestText, Boolean(state.activeScenarioId));

    if (!allowed) {
      return {
        domainAllowed: false,
        boardMutated: false,
        toolsUsed: [],
        pendingConfirmation: null,
        messages: [new AIMessage(OFF_TOPIC_REPLY)],
      };
    }

    if (
      isConversationalOpenerOrFormality(latestText) &&
      !FOOTBALL_DOMAIN_PATTERN.test(latestText)
    ) {
      return {
        domainAllowed: true,
        boardMutated: false,
        toolsUsed: [],
        pendingConfirmation: null,
        messages: [new AIMessage(buildConversationalReply(latestText))],
      };
    }

    return {
      domainAllowed: true,
      boardMutated: false,
      toolsUsed: [],
      pendingConfirmation: null,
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
    const trimmedMessages = trimAgentMessages(state.messages, 6);
    const runnable =
      state.toolsUsed.length < maxToolIterations && typeof baseModel.bindTools === 'function'
        ? baseModel.bindTools(tools)
        : baseModel;

    try {
      const response = await runnable.invoke([systemMessage, ...trimmedMessages]);
      return { messages: [response] };
    } catch (err) {
      if (err instanceof ConfigurationError) throw err;

      if (isRateLimitError(err)) {
        return { messages: [buildRateLimitReply(err)] };
      }

      if (isToolUseFailedError(err)) {
        logger.warn('LangGraph router_agent_node encountered 400 tool_use_failed; attempting single corrective retry.');
        const retryInstruction = new SystemMessage(
          'Your previous tool call failed JSON schema validation (tool_use_failed). Retry ONCE with concise string arguments (keep tactical_situation under 100 chars, title under 120 chars, description under 500 chars) and coordinates inside [1..104] x [1..67], or reply directly in plain English if no tool call is needed.'
        );
        try {
          const retryResponse = await runnable.invoke([
            systemMessage,
            ...trimmedMessages,
            retryInstruction,
          ]);
          return { messages: [retryResponse] };
        } catch (retryErr) {
          if (retryErr instanceof ConfigurationError) throw retryErr;
          if (isRateLimitError(retryErr)) {
            return { messages: [buildRateLimitReply(retryErr)] };
          }
          const retryMsg = (retryErr as Error)?.message || String(retryErr);
          logger.warn(`LangGraph corrective retry also failed cleanly: ${retryMsg}`);
          return {
            messages: [
              new AIMessage(
                'I could not format that board tool call cleanly on this attempt. Please try again with a shorter scenario description (for example: "Create a 4-3-3 high press vs 4-2-3-1").'
              ),
            ],
          };
        }
      }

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
        if (parsed.mutated === true || parsed.boardMutated === true) {
          mutated = true;
        }
        if (typeof parsed.activeScenarioId === 'string' && parsed.activeScenarioId.length > 0) {
          trackedScenarioId = parsed.activeScenarioId;
        } else if (
          typeof parsed.scenarioId === 'string' &&
          parsed.scenarioId.length > 0
        ) {
          trackedScenarioId = parsed.scenarioId;
        } else if (
          (msg.name === 'create_scenario' ||
            msg.name === 'update_scenario' ||
            msg.name === 'update_players_and_ball') &&
          typeof parsed.id === 'string' &&
          parsed.id.length > 0
        ) {
          trackedScenarioId = parsed.id;
        }
      }
    }

    const partial: Partial<TacticalAgentStateType> = {
      messages: returnedMessages,
      activeScenarioId: trackedScenarioId,
      lastToolResult,
    };

    if (executedToolNames.length > 0) {
      partial.toolsUsed = executedToolNames;
    }
    if (mutated) {
      partial.boardMutated = true;
    }

    return partial;
  };

  const confirmDestructiveNode = async (
    state: TacticalAgentStateType
  ): Promise<Partial<TacticalAgentStateType>> => {
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage | undefined;
    const destructiveCall = lastMessage?.tool_calls?.find(
      (c) => c.name === 'delete_preset' || c.name === 'delete_scenario'
    );

    if (!destructiveCall) {
      return {
        pendingConfirmation: null,
        messages: [new AIMessage('No destructive deletion was requested.')],
      };
    }

    const toolCallId = destructiveCall.id || crypto.randomUUID();
    const toolName = destructiveCall.name as 'delete_preset' | 'delete_scenario';

    const buildToolResponse = (
      payload: Record<string, unknown>,
      replyText: string,
      extra: Partial<TacticalAgentStateType> = {}
    ): Partial<TacticalAgentStateType> => ({
      pendingConfirmation: null,
      lastToolResult: payload,
      ...extra,
      messages: [
        new ToolMessage({
          tool_call_id: toolCallId,
          name: toolName,
          content: JSON.stringify(payload),
        }),
        new AIMessage(replyText),
      ],
    });

    const targetId =
      toolName === 'delete_scenario'
        ? typeof destructiveCall.args?.scenarioId === 'string' &&
          destructiveCall.args.scenarioId.trim().length > 0
          ? destructiveCall.args.scenarioId.trim()
          : state.activeScenarioId || ''
        : typeof destructiveCall.args?.presetId === 'string'
          ? destructiveCall.args.presetId.trim()
          : '';

    const entityLabel = toolName === 'delete_scenario' ? 'tactical board' : 'tactical preset';

    if (!targetId) {
      return buildToolResponse(
        { ok: false, error: `Missing target ID for ${toolName} confirmation.` },
        `No ${entityLabel} is selected to delete.`
      );
    }

    let confirmationPayload: PendingConfirmation;
    let displayTitle = '';
    try {
      if (toolName === 'delete_scenario') {
        const scenario = await ScenarioService.getScenarioById(targetId, state.userId);
        displayTitle = scenario.title;
        confirmationPayload = {
          action: 'delete_scenario',
          scenarioId: scenario.id,
          scenarioTitle: scenario.title,
        };
      } else {
        const preset = await PresetService.getPresetById(targetId, state.userId);
        displayTitle = preset.name;
        confirmationPayload = {
          action: 'delete_preset',
          presetId: preset.id,
          presetName: preset.name,
        };
      }
    } catch (err) {
      return buildToolResponse(
        { ok: false, error: (err as Error).message },
        `Unable to delete ${entityLabel}: ${(err as Error).message}`
      );
    }

    const resumeDecision = interrupt(confirmationPayload) as
      | { confirmed?: boolean }
      | boolean
      | undefined;
    const isConfirmed =
      typeof resumeDecision === 'boolean' ? resumeDecision : Boolean(resumeDecision?.confirmed);

    if (!isConfirmed) {
      return buildToolResponse(
        {
          status: 'cancelled',
          id: targetId,
          title: displayTitle,
          mutated: false,
        },
        `Deletion cancelled. Your ${entityLabel} "${displayTitle}" was kept untouched.`
      );
    }

    if (toolName === 'delete_scenario') {
      const deletion = await executeDeleteScenarioAfterConfirmation(targetId, state.userId);
      return buildToolResponse(
        {
          status: 'ok',
          id: deletion.deletedScenarioId,
          title: displayTitle,
          mutated: true,
        },
        `Deleted tactical board "${displayTitle}" (${targetId}).`,
        {
          activeScenarioId: state.activeScenarioId === targetId ? null : state.activeScenarioId,
          boardMutated: true,
          toolsUsed: ['delete_scenario'],
        }
      );
    }

    const deletion = await executeDeletePresetAfterConfirmation(targetId, state.userId);
    return buildToolResponse(
      {
        status: 'ok',
        id: deletion.deletedPresetId,
        title: displayTitle,
        mutated: true,
      },
      `Deleted tactical preset "${displayTitle}" (${targetId}).`,
      {
        boardMutated: true,
        toolsUsed: ['delete_preset'],
      }
    );
  };

  const routeAfterGuardrail = (
    state: TacticalAgentStateType
  ): 'router_agent' | typeof END => {
    if (!state.domainAllowed) {
      return END;
    }
    const lastMsg = state.messages[state.messages.length - 1];
    if (lastMsg instanceof AIMessage || lastMsg?._getType() === 'ai') {
      return END;
    }
    return 'router_agent';
  };

  const routeAfterRouter = (
    state: TacticalAgentStateType
  ): 'confirm_destructive' | 'tools' | typeof END => {
    if (state.toolsUsed.length >= maxToolIterations) {
      return END;
    }
    const lastMessage = state.messages[state.messages.length - 1] as AIMessage | undefined;
    const toolCalls = lastMessage?.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return END;
    }

    if (toolCalls.some((c) => c.name === 'delete_preset' || c.name === 'delete_scenario')) {
      return 'confirm_destructive';
    }
    return 'tools';
  };

  const graph = new StateGraph(TacticalAgentState)
    .addNode('guardrail', guardrailNode)
    .addNode('router_agent', routerAgentNode)
    .addNode('tools', toolsNode)
    .addNode('confirm_destructive', confirmDestructiveNode)
    .addEdge(START, 'guardrail')
    .addConditionalEdges('guardrail', routeAfterGuardrail, {
      router_agent: 'router_agent',
      [END]: END,
    })
    .addConditionalEdges('router_agent', routeAfterRouter, {
      confirm_destructive: 'confirm_destructive',
      tools: 'tools',
      [END]: END,
    })
    .addEdge('tools', 'router_agent')
    .addEdge('confirm_destructive', END);

  return graph.compile({ checkpointer });
}

export interface AgentChatInput {
  message: string;
  userId: string;
  activeScenarioId?: string | null;
  threadId?: string;
}

export interface AgentChatOutput {
  status: 'completed' | 'needs_confirmation';
  threadId: string;
  confirmationPayload?: PendingConfirmation;
  reply: string;
  activeScenarioId: string | null;
  boardMutated: boolean;
  domainAllowed: boolean;
  toolsUsed: string[];
}

export interface ResumeAgentInput {
  threadId: string;
  confirmed: boolean;
  userId: string;
}

async function formatGraphOutcome(
  compiled: ReturnType<typeof createTacticalAgentGraph>,
  threadId: string,
  stateValues: TacticalAgentStateType
): Promise<AgentChatOutput> {
  const snapshot = await compiled.getState({ configurable: { thread_id: threadId } });
  const interrupts = (snapshot?.tasks ?? []).flatMap(
    (task) => (task as { interrupts?: Array<{ value?: unknown }> }).interrupts ?? []
  );

  if (interrupts.length > 0) {
    const rawPayload = interrupts[0]?.value as PendingConfirmation | undefined;
    const confirmationPayload: PendingConfirmation = rawPayload ?? {
      action: 'delete_preset',
      presetId: '',
      presetName: 'Unknown Preset',
    };

    const reply =
      confirmationPayload.action === 'delete_scenario'
        ? `Confirm deletion of tactical board "${confirmationPayload.scenarioTitle}" (${confirmationPayload.scenarioId})?`
        : `Confirm deletion of tactical preset "${confirmationPayload.presetName}" (${confirmationPayload.presetId})?`;

    return {
      status: 'needs_confirmation',
      threadId,
      confirmationPayload,
      reply,
      activeScenarioId: stateValues.activeScenarioId ?? null,
      boardMutated: Boolean(stateValues.boardMutated),
      domainAllowed: Boolean(stateValues.domainAllowed),
      toolsUsed: Array.isArray(stateValues.toolsUsed) ? stateValues.toolsUsed : [],
    };
  }

  const lastMessage = stateValues.messages[stateValues.messages.length - 1];
  const reply =
    lastMessage && typeof lastMessage.content === 'string' && lastMessage.content.trim().length > 0
      ? lastMessage.content
      : 'Tactical action completed.';

  return {
    status: 'completed',
    threadId,
    reply,
    activeScenarioId: stateValues.activeScenarioId ?? null,
    boardMutated: Boolean(stateValues.boardMutated),
    domainAllowed: Boolean(stateValues.domainAllowed),
    toolsUsed: Array.isArray(stateValues.toolsUsed) ? stateValues.toolsUsed : [],
  };
}

/**
 * Executes a single user turn through the TacticalLens LangGraph StateGraph.
 */
export async function runTacticalAgentTurn(
  input: AgentChatInput,
  options: TacticalGraphOptions = {}
): Promise<AgentChatOutput> {
  const compiled = createTacticalAgentGraph(options);
  const threadId = input.threadId?.trim() || crypto.randomUUID();
  const runConfig = { configurable: { thread_id: threadId } };

  const finalState = await compiled.invoke(
    {
      messages: [new HumanMessage(input.message)],
      userId: input.userId,
      activeScenarioId: input.activeScenarioId ?? null,
      domainAllowed: true,
      boardMutated: false,
      lastToolResult: null,
      pendingConfirmation: null,
      toolsUsed: [],
    },
    runConfig
  );

  return formatGraphOutcome(compiled, threadId, finalState);
}

/**
 * Resumes an interrupted LangGraph HITL thread with `{ confirmed: true | false }`
 * after enforcing that the paused checkpoint belongs to `input.userId`.
 */
export async function resumeTacticalAgentTurn(
  input: ResumeAgentInput,
  options: TacticalGraphOptions = {}
): Promise<AgentChatOutput> {
  const compiled = createTacticalAgentGraph(options);
  const runConfig = { configurable: { thread_id: input.threadId } };
  const snapshot = await compiled.getState(runConfig);

  const values = snapshot?.values as Partial<TacticalAgentStateType> | undefined;
  if (!values || !values.userId) {
    throw new EntityNotFoundError('AgentThread', input.threadId);
  }

  if (values.userId !== input.userId) {
    throw new ForbiddenError('You do not have permission to resume this agent thread.');
  }

  const finalState = await compiled.invoke(
    new Command({ resume: { confirmed: input.confirmed } }),
    runConfig
  );

  return formatGraphOutcome(compiled, input.threadId, finalState);
}
