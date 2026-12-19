import {
  type FC,
  type FormEvent,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react'
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Compass,
  Cpu,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
  Wrench,
  X,
} from 'lucide-react'
import { Badge, Button, LoadingSpinner } from './common/index.ts'
import { useTacticalAgent } from '../hooks/useTacticalAgent.ts'

export interface TacticalAgentDrawerProps {
  toggleBtnRef?: RefObject<HTMLButtonElement | null>
}

const TOOL_LABELS: Record<string, string> = {
  search_tactical_rag: 'Searched RAG',
  create_scenario: 'Created Scenario',
  update_players_and_ball: 'Updated Board',
  run_geometry_analysis: 'Geometry Analysis',
  create_preset: 'Created Preset',
  update_preset: 'Updated Preset',
  delete_preset: 'Deleted Preset',
}

const STARTER_PROMPTS = [
  'Create a 4-3-3 high press against a 4-2-3-1 build-up',
  'Run geometry analysis on this board',
  'Move striker #9 closer to the penalty arc at x=82, y=34',
  'Explain how cover shadows block Zone 14 progression',
]

function formatToolLabel(toolName: string): string {
  return TOOL_LABELS[toolName] ?? toolName.replace(/_/g, ' ')
}

export const TacticalAgentDrawer: FC<TacticalAgentDrawerProps> = ({ toggleBtnRef }) => {
  const {
    drawerOpen,
    closeDrawer,
    activeScenarioId,
    messages,
    isSubmitting,
    isResuming,
    error,
    clearError,
    pendingConfirmation,
    sendMessage,
    resumeConfirmation,
    clearConversation,
  } = useTacticalAgent()

  const [draft, setDraft] = useState('')
  const drawerRef = useRef<HTMLElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isSubmitting, isResuming, drawerOpen])

  useEffect(() => {
    if (!drawerOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer()
      }
    }

    const handlePointerDown = (e: MouseEvent) => {
      if (typeof window !== 'undefined' && window.innerWidth >= 1280) {
        return
      }
      const target = e.target as Node
      if (drawerRef.current?.contains(target)) return
      if (toggleBtnRef?.current?.contains(target)) return
      closeDrawer()
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handlePointerDown)
    }
  }, [drawerOpen, closeDrawer, toggleBtnRef])

  const isLocked = isSubmitting || isResuming || Boolean(pendingConfirmation)

  const handleSubmitText = async (promptText?: string) => {
    const targetText = (promptText ?? draft).trim()
    if (!targetText || isLocked) return

    const usedDraft = !promptText
    if (usedDraft) {
      setDraft('')
    }

    const ok = await sendMessage(targetText)
    if (!ok && usedDraft) {
      setDraft(targetText)
    }
  }

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault()
    void handleSubmitText()
  }

  return (
    <>
      <div
        className={`pl-agent-drawer-backdrop${drawerOpen ? ' is-open' : ''}`}
        onClick={closeDrawer}
        aria-hidden={!drawerOpen}
      />

      <aside
        id="tactical-agent-drawer"
        ref={drawerRef}
        className={`pl-agent-drawer${drawerOpen ? ' is-open' : ''}`}
        aria-label="TacticalLens AI Agent"
        aria-hidden={!drawerOpen}
      >
        {/* Header */}
        <div className="pl-agent-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: 'var(--radius-md)',
                background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(59, 130, 246, 0.18))',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--color-pitch-light)',
                flexShrink: 0,
              }}
            >
              <Bot size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                className="font-display"
                style={{
                  margin: 0,
                  fontSize: '1rem',
                  fontWeight: 700,
                  color: 'var(--text-primary)',
                  letterSpacing: '-0.02em',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                Tactical Agent
              </h3>
              <div
                style={{
                  fontSize: '0.6875rem',
                  color: 'var(--text-muted)',
                  fontFamily: 'var(--font-mono)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {activeScenarioId ? `Board: ${activeScenarioId.slice(0, 8)}...` : 'Football-Only Copilot'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
            {messages.length > 0 && (
              <button
                type="button"
                className="pl-header-menu-toggle"
                onClick={clearConversation}
                disabled={isSubmitting || isResuming}
                title="Reset conversation thread"
                aria-label="Reset conversation thread"
                style={{ width: '34px', height: '34px', minWidth: '34px', minHeight: '34px' }}
              >
                <RotateCcw size={15} />
              </button>
            )}
            <button
              type="button"
              className="pl-header-menu-toggle"
              onClick={closeDrawer}
              title="Close Tactical Agent drawer"
              aria-label="Close Tactical Agent drawer"
              style={{ width: '34px', height: '34px', minWidth: '34px', minHeight: '34px' }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Context Banner */}
        <div
          style={{
            padding: '8px 14px',
            borderBottom: '1px solid var(--border-subtle)',
            backgroundColor: 'rgba(9, 13, 22, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            fontSize: '0.75rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
            <Compass size={13} color="var(--color-pitch)" style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeScenarioId ? 'Live pitch sync active' : 'Ask to create or inspect a board'}
            </span>
          </span>
          <Badge variant={pendingConfirmation ? 'warning' : 'pitch'} size="sm">
            {pendingConfirmation ? 'Confirm Action' : 'Football AI'}
          </Badge>
        </div>

        {/* Chat Stream */}
        <div className="pl-agent-drawer-messages">
          {messages.length === 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', padding: '8px 2px' }}>
              <div
                style={{
                  padding: '14px',
                  borderRadius: 'var(--radius-lg)',
                  backgroundColor: 'var(--bg-canvas)',
                  border: '1px solid var(--border-default)',
                  fontSize: '0.8125rem',
                  color: 'var(--text-secondary)',
                  lineHeight: 1.55,
                }}
              >
                <div
                  className="font-display"
                  style={{
                    fontSize: '0.875rem',
                    fontWeight: 700,
                    color: 'var(--text-primary)',
                    marginBottom: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Sparkles size={14} color="var(--color-pitch-light)" />
                  Live Board Copilot
                </div>
                Build formations, reposition players or the ball on the `105×68m` pitch, verify
                passing lanes mathematically, or manage tactical presets.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '0.6875rem',
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  Try Asking
                </span>
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isLocked}
                    onClick={() => void handleSubmitText(prompt)}
                    style={{
                      textAlign: 'left',
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--bg-canvas)',
                      border: '1px solid var(--border-default)',
                      color: 'var(--text-secondary)',
                      fontSize: '0.8125rem',
                      lineHeight: 1.4,
                      cursor: isLocked ? 'not-allowed' : 'pointer',
                      transition: 'border-color var(--transition-fast), color var(--transition-fast)',
                    }}
                    onMouseEnter={(e) => {
                      if (!isLocked) {
                        e.currentTarget.style.borderColor = 'var(--color-pitch)'
                        e.currentTarget.style.color = 'var(--text-primary)'
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = 'var(--border-default)'
                      e.currentTarget.style.color = 'var(--text-secondary)'
                    }}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((turn) => {
              const isUser = turn.role === 'user'
              const isOffTopic = !isUser && turn.domainAllowed === false
              const hasTools = !isUser && Array.isArray(turn.toolsUsed) && turn.toolsUsed.length > 0
              const hasConfirmation = !isUser && Boolean(turn.confirmationPayload)
              const isPendingThisCard =
                hasConfirmation &&
                turn.confirmationState === 'pending' &&
                pendingConfirmation?.turnId === turn.id

              return (
                <div
                  key={turn.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: isUser ? '88%' : '96%',
                    width: hasConfirmation ? '100%' : 'auto',
                    padding: '11px 13px',
                    borderRadius: 'var(--radius-lg)',
                    backgroundColor: isUser
                      ? 'rgba(59, 130, 246, 0.14)'
                      : isOffTopic
                        ? 'rgba(245, 158, 11, 0.08)'
                        : 'var(--bg-canvas)',
                    border: isUser
                      ? '1px solid rgba(59, 130, 246, 0.32)'
                      : isOffTopic
                        ? '1px solid rgba(245, 158, 11, 0.35)'
                        : '1px solid var(--border-default)',
                    gap: '8px',
                  }}
                >
                  {/* Turn Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {isUser ? (
                        <>
                          <User size={13} color="#60a5fa" />
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#93c5fd' }}>
                            You
                          </span>
                        </>
                      ) : isOffTopic ? (
                        <>
                          <ShieldAlert size={13} color="#fbbf24" />
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#fbbf24' }}>
                            Football-Only Guardrail
                          </span>
                        </>
                      ) : (
                        <>
                          <Bot size={13} color="var(--color-pitch-light)" />
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 600,
                              color: 'var(--color-pitch-light)',
                            }}
                          >
                            Tactical Agent
                          </span>
                        </>
                      )}
                    </div>

                    {!isUser && turn.boardMutated && (
                      <span
                        style={{
                          fontSize: '0.6875rem',
                          fontFamily: 'var(--font-mono)',
                          color: 'var(--color-pitch-light)',
                        }}
                      >
                        Board Synced
                      </span>
                    )}
                  </div>

                  {/* Message Body (Clean sans-serif) */}
                  <div
                    style={{
                      fontSize: '0.84375rem',
                      color: 'var(--text-primary)',
                      lineHeight: 1.55,
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    }}
                  >
                    {turn.content}
                  </div>

                  {/* Tool Activity Badges */}
                  {hasTools && (
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: '5px',
                        paddingTop: '6px',
                        borderTop: '1px solid var(--border-subtle)',
                      }}
                    >
                      {turn.toolsUsed!.map((toolName) => (
                        <span
                          key={toolName}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 7px',
                            borderRadius: 'var(--radius-full)',
                            backgroundColor: 'rgba(16, 185, 129, 0.1)',
                            border: '1px solid rgba(16, 185, 129, 0.25)',
                            color: 'var(--color-pitch-light)',
                            fontSize: '0.6875rem',
                            fontFamily: 'var(--font-mono)',
                          }}
                        >
                          <Wrench size={10} />
                          {formatToolLabel(toolName)}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Inline HITL Confirmation Card */}
                  {turn.confirmationPayload && (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '12px',
                        borderRadius: 'var(--radius-md)',
                        backgroundColor: 'rgba(239, 68, 68, 0.08)',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          color: '#fca5a5',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        <AlertTriangle size={14} />
                        Confirm Action: {turn.confirmationPayload.action}
                      </div>

                      <div style={{ fontSize: '0.8125rem', color: 'var(--text-primary)', lineHeight: 1.4 }}>
                        Preset: <strong>{turn.confirmationPayload.presetName}</strong>
                        <div
                          style={{
                            fontSize: '0.7rem',
                            color: 'var(--text-muted)',
                            fontFamily: 'var(--font-mono)',
                            marginTop: '2px',
                          }}
                        >
                          ID: {turn.confirmationPayload.presetId}
                        </div>
                      </div>

                      {isPendingThisCard ? (
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            icon={<Trash2 size={13} />}
                            isLoading={isResuming}
                            disabled={isResuming}
                            onClick={() => void resumeConfirmation(true)}
                          >
                            Confirm Delete
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={isResuming}
                            onClick={() => void resumeConfirmation(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '0.75rem',
                            color:
                              turn.confirmationState === 'confirmed'
                                ? '#fca5a5'
                                : 'var(--color-pitch-light)',
                            fontWeight: 600,
                          }}
                        >
                          <CheckCircle2 size={13} />
                          {turn.confirmationState === 'confirmed'
                            ? 'Deletion confirmed'
                            : 'Cancelled — preset kept'}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}

          {(isSubmitting || isResuming) && (
            <div
              style={{
                alignSelf: 'flex-start',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 14px',
                borderRadius: 'var(--radius-lg)',
                backgroundColor: 'var(--bg-canvas)',
                border: '1px solid var(--border-default)',
                fontSize: '0.8125rem',
                color: 'var(--text-secondary)',
              }}
            >
              <LoadingSpinner size="sm" />
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Cpu size={13} color="var(--color-pitch)" />
                {isResuming ? 'Resuming confirmation...' : 'Running tactical graph...'}
              </span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            style={{
              margin: '0 14px 8px',
              padding: '9px 11px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#fca5a5',
              fontSize: '0.78rem',
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              gap: '8px',
            }}
          >
            <span style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <AlertCircle size={14} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{error}</span>
            </span>
            <button
              type="button"
              onClick={clearError}
              aria-label="Dismiss error"
              style={{
                background: 'transparent',
                border: 'none',
                color: '#fca5a5',
                cursor: 'pointer',
                padding: '2px',
              }}
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleFormSubmit} className="pl-agent-drawer-composer">
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              type="text"
              className="pl-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                pendingConfirmation
                  ? 'Resolve confirmation above first...'
                  : 'Ask about tactics, formations, or edit board...'
              }
              disabled={isLocked}
              style={{ flex: 1, minWidth: 0, height: '42px', fontSize: '0.84375rem' }}
            />
            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={isLocked || !draft.trim()}
              isLoading={isSubmitting}
              aria-label="Send agent message"
              style={{ height: '42px', padding: '0 14px', flexShrink: 0 }}
            >
              <Send size={15} />
            </Button>
          </div>
        </form>
      </aside>
    </>
  )
}
