import { type FC, type ReactNode, useCallback, useMemo, useRef, useState } from 'react'
import { resumeAgentAction, sendAgentMessage } from '../api/services/agent.ts'
import type { AgentChatResponse, AgentConversationTurn } from '../types/agent.ts'
import {
  type BoardMutationListener,
  type PendingConfirmationEntry,
  TacticalAgentContext,
  type TacticalAgentContextValue,
} from './tacticalAgentContextValue.ts'

let agentTurnSeq = 0
function nextTurnId(prefix: string): string {
  agentTurnSeq += 1
  return `${prefix}_${agentTurnSeq}`
}

interface TacticalAgentProviderProps {
  children: ReactNode
}

export const TacticalAgentProvider: FC<TacticalAgentProviderProps> = ({ children }) => {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null)
  const [threadId, setThreadId] = useState<string | null>(null)
  const [messages, setMessages] = useState<AgentConversationTurn[]>([])
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isResuming, setIsResuming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingConfirmation, setPendingConfirmation] =
    useState<PendingConfirmationEntry | null>(null)

  const boardSyncListenersRef = useRef<Set<BoardMutationListener>>(new Set())

  const openDrawer = useCallback(() => setDrawerOpen(true), [])
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])
  const toggleDrawer = useCallback(() => setDrawerOpen((prev) => !prev), [])
  const clearError = useCallback(() => setError(null), [])

  const registerBoardSyncListener = useCallback((listener: BoardMutationListener) => {
    boardSyncListenersRef.current.add(listener)
    return () => {
      boardSyncListenersRef.current.delete(listener)
    }
  }, [])

  const notifyBoardSync = useCallback(async (mutatedScenarioId: string) => {
    const listeners = Array.from(boardSyncListenersRef.current)
    await Promise.allSettled(listeners.map((listener) => Promise.resolve(listener(mutatedScenarioId))))
  }, [])

  const applyAgentOutcome = useCallback(
    async (res: AgentChatResponse) => {
      if (res.threadId) {
        setThreadId(res.threadId)
      }
      if (res.activeScenarioId) {
        setActiveScenarioId(res.activeScenarioId)
      }

      const assistantTurnId = nextTurnId('agent_assistant')
      const needsConfirmation =
        res.status === 'needs_confirmation' && Boolean(res.confirmationPayload)

      const assistantTurn: AgentConversationTurn = {
        id: assistantTurnId,
        role: 'assistant',
        content: res.reply,
        createdAt: new Date().toISOString(),
        toolsUsed: res.toolsUsed,
        domainAllowed: res.domainAllowed,
        boardMutated: res.boardMutated,
        threadId: res.threadId,
        confirmationPayload: res.confirmationPayload,
        confirmationState: needsConfirmation ? 'pending' : undefined,
      }

      setMessages((prev) => [...prev, assistantTurn])

      if (needsConfirmation && res.confirmationPayload) {
        setPendingConfirmation({
          threadId: res.threadId,
          turnId: assistantTurnId,
          payload: res.confirmationPayload,
        })
      } else {
        setPendingConfirmation(null)
      }

      if (res.boardMutated && res.activeScenarioId) {
        await notifyBoardSync(res.activeScenarioId)
      }
    },
    [notifyBoardSync],
  )

  const sendMessage = useCallback(
    async (messageText: string): Promise<boolean> => {
      const trimmed = messageText.trim()
      if (!trimmed || isSubmitting || isResuming || pendingConfirmation) {
        return false
      }

      setIsSubmitting(true)
      setError(null)

      const optimisticUserId = nextTurnId('agent_user')
      const optimisticUserTurn: AgentConversationTurn = {
        id: optimisticUserId,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, optimisticUserTurn])

      try {
        const response = await sendAgentMessage({
          message: trimmed,
          activeScenarioId,
          threadId: threadId ?? undefined,
        })
        await applyAgentOutcome(response)
        return true
      } catch (err) {
        setMessages((prev) => prev.filter((turn) => turn.id !== optimisticUserId))
        setError(
          err instanceof Error
            ? err.message
            : 'Unable to reach the TacticalLens agent service.',
        )
        return false
      } finally {
        setIsSubmitting(false)
      }
    },
    [
      activeScenarioId,
      applyAgentOutcome,
      isResuming,
      isSubmitting,
      pendingConfirmation,
      threadId,
    ],
  )

  const resumeConfirmation = useCallback(
    async (confirmed: boolean): Promise<void> => {
      if (!pendingConfirmation || isResuming || isSubmitting) return

      const targetPending = pendingConfirmation
      setIsResuming(true)
      setError(null)

      try {
        const response = await resumeAgentAction({
          threadId: targetPending.threadId,
          confirmed,
        })

        setMessages((prev) =>
          prev.map((turn) =>
            turn.id === targetPending.turnId
              ? { ...turn, confirmationState: confirmed ? 'confirmed' : 'cancelled' }
              : turn,
          ),
        )
        setPendingConfirmation(null)

        await applyAgentOutcome(response)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to submit confirmation response to the TacticalLens agent.',
        )
      } finally {
        setIsResuming(false)
      }
    },
    [applyAgentOutcome, isResuming, isSubmitting, pendingConfirmation],
  )

  const clearConversation = useCallback(() => {
    if (isSubmitting || isResuming) return
    setMessages([])
    setThreadId(null)
    setPendingConfirmation(null)
    setError(null)
  }, [isResuming, isSubmitting])

  const value = useMemo<TacticalAgentContextValue>(
    () => ({
      drawerOpen,
      openDrawer,
      closeDrawer,
      toggleDrawer,
      activeScenarioId,
      setActiveScenarioId,
      threadId,
      messages,
      isSubmitting,
      isResuming,
      error,
      clearError,
      pendingConfirmation,
      sendMessage,
      resumeConfirmation,
      clearConversation,
      registerBoardSyncListener,
    }),
    [
      activeScenarioId,
      clearConversation,
      clearError,
      closeDrawer,
      drawerOpen,
      error,
      isResuming,
      isSubmitting,
      messages,
      openDrawer,
      pendingConfirmation,
      registerBoardSyncListener,
      resumeConfirmation,
      sendMessage,
      threadId,
      toggleDrawer,
    ],
  )

  return <TacticalAgentContext.Provider value={value}>{children}</TacticalAgentContext.Provider>
}
