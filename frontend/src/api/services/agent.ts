import { apiClient } from '../client.ts'
import type {
  AgentChatRequest,
  AgentChatResponse,
  AgentResumeRequest,
} from '../../types/agent.ts'

/**
 * Sends a conversational turn to the TacticalLens LangGraph agent (`POST /api/v1/agent/chat`).
 * Relies on `apiClient` to include `credentials: 'include'` and automatic `X-CSRF-Token` headers.
 */
export function sendAgentMessage(payload: AgentChatRequest): Promise<AgentChatResponse> {
  return apiClient.post<AgentChatResponse>('/agent/chat', payload, {
    timeoutMs: 45000,
  })
}

/**
 * Resumes an interrupted HITL confirmation thread (`POST /api/v1/agent/chat/resume`).
 * Relies on `apiClient` to include `credentials: 'include'` and automatic `X-CSRF-Token` headers.
 */
export function resumeAgentAction(payload: AgentResumeRequest): Promise<AgentChatResponse> {
  return apiClient.post<AgentChatResponse>('/agent/chat/resume', payload, {
    timeoutMs: 30000,
  })
}

export const agentService = {
  sendAgentMessage,
  resumeAgentAction,
}
