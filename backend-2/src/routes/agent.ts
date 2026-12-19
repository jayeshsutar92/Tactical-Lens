import { Router, type NextFunction, type Request, type Response } from 'express';
import { resumeTacticalAgentTurn, runTacticalAgentTurn } from '../agent/graph.js';
import { requireAuth } from '../middleware/auth.js';
import { aiComputeLimiter } from '../middleware/rateLimiters.js';
import { validateBody } from '../middleware/validate.js';
import {
  agentChatRequestSchema,
  agentResumeRequestSchema,
  type AgentChatRequestInput,
  type AgentResumeRequestInput,
} from '../schemas/agent.js';
import { UnauthorizedError } from '../utils/errors.js';

export const agentRouter = Router();

agentRouter.use(requireAuth);

/**
 * POST /api/v1/agent/chat
 * Runs a single user turn through the football-only LangGraph TacticalAgentState graph.
 * Returns `status: "needs_confirmation"` when a destructive action triggers HITL `interrupt()`.
 */
agentRouter.post(
  '/chat',
  aiComputeLimiter,
  validateBody(agentChatRequestSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user?.userId) {
        throw new UnauthorizedError('Authentication required to use the TacticalLens AI agent.');
      }

      const body = req.body as AgentChatRequestInput;
      const result = await runTacticalAgentTurn({
        message: body.message,
        userId: req.user.userId,
        activeScenarioId: body.activeScenarioId ?? null,
        threadId: body.threadId,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/v1/agent/chat/resume
 * Resumes a paused HITL interrupt thread (`delete_preset`) with `{ threadId, confirmed }`.
 */
agentRouter.post(
  '/chat/resume',
  aiComputeLimiter,
  validateBody(agentResumeRequestSchema),
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      if (!req.user?.userId) {
        throw new UnauthorizedError('Authentication required to resume an agent confirmation.');
      }

      const body = req.body as AgentResumeRequestInput;
      const result = await resumeTacticalAgentTurn({
        threadId: body.threadId,
        confirmed: body.confirmed,
        userId: req.user.userId,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  }
);
