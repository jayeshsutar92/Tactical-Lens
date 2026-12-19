import { z } from 'zod';

export const agentChatRequestSchema = z
  .object({
    message: z.string().trim().min(1, 'Message cannot be empty').max(4000),
    activeScenarioId: z.string().uuid().nullable().optional(),
    threadId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const agentChatResponseSchema = z
  .object({
    reply: z.string(),
    activeScenarioId: z.string().uuid().nullable(),
    boardMutated: z.boolean(),
    domainAllowed: z.boolean(),
    toolsUsed: z.array(z.string()),
  })
  .strict();

export type AgentChatRequestInput = z.infer<typeof agentChatRequestSchema>;
export type AgentChatResponse = z.infer<typeof agentChatResponseSchema>;
