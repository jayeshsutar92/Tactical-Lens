export interface AgentPendingConfirmation {
  action: 'delete_preset'
  presetId: string
  presetName: string
}

export interface AgentChatRequest {
  message: string
  activeScenarioId?: string | null
  threadId?: string
}

export interface AgentResumeRequest {
  threadId: string
  confirmed: boolean
}

export interface AgentChatResponse {
  status: 'completed' | 'needs_confirmation'
  threadId: string
  confirmationPayload?: AgentPendingConfirmation
  reply: string
  activeScenarioId: string | null
  boardMutated: boolean
  domainAllowed: boolean
  toolsUsed: string[]
}

export interface AgentConversationTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: string
  toolsUsed?: string[]
  domainAllowed?: boolean
  boardMutated?: boolean
  threadId?: string
  confirmationPayload?: AgentPendingConfirmation
  confirmationState?: 'pending' | 'confirmed' | 'cancelled'
}
