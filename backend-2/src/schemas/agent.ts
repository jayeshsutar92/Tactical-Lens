import { z } from 'zod';

export const agentChatRequestSchema = z
  .object({
    message: z.string().trim().min(1, 'Message cannot be empty').max(4000),
    activeScenarioId: z.string().uuid().nullable().optional(),
    threadId: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const agentResumeRequestSchema = z
  .object({
    threadId: z.string().trim().min(1, 'threadId is required').max(120),
    confirmed: z.boolean(),
  })
  .strict();

export const pendingConfirmationSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('delete_preset'),
      presetId: z.string(),
      presetName: z.string(),
    })
    .strict(),
  z
    .object({
      action: z.literal('delete_scenario'),
      scenarioId: z.string(),
      scenarioTitle: z.string(),
    })
    .strict(),
]);

export const agentChatResponseSchema = z
  .object({
    status: z.enum(['completed', 'needs_confirmation']),
    threadId: z.string(),
    confirmationPayload: pendingConfirmationSchema.optional(),
    reply: z.string(),
    activeScenarioId: z.string().uuid().nullable(),
    boardMutated: z.boolean(),
    domainAllowed: z.boolean(),
    toolsUsed: z.array(z.string()),
  })
  .strict();

export type AgentChatRequestInput = z.infer<typeof agentChatRequestSchema>;
export type AgentResumeRequestInput = z.infer<typeof agentResumeRequestSchema>;
export type AgentChatResponse = z.infer<typeof agentChatResponseSchema>;
