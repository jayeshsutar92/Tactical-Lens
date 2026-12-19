import { createContext } from 'react'
import type {
  AgentConversationTurn,
  AgentPendingConfirmation,
} from '../types/agent.ts'

export type BoardMutationListener = (mutatedScenarioId: string) => void | Promise<void>

export interface PendingConfirmationEntry {
  threadId: string
  turnId: string
  payload: AgentPendingConfirmation
}

export interface TacticalAgentContextValue {
  drawerOpen: boolean
  openDrawer: () => void
  closeDrawer: () => void
  toggleDrawer: () => void
  activeScenarioId: string | null
  setActiveScenarioId: (scenarioId: string | null) => void
  threadId: string | null
  messages: AgentConversationTurn[]
  isSubmitting: boolean
  isResuming: boolean
  error: string | null
  clearError: () => void
  pendingConfirmation: PendingConfirmationEntry | null
  sendMessage: (messageText: string) => Promise<boolean>
  resumeConfirmation: (confirmed: boolean) => Promise<void>
  clearConversation: () => void
  registerBoardSyncListener: (listener: BoardMutationListener) => () => void
}

export const TacticalAgentContext = createContext<TacticalAgentContextValue | null>(null)
