import { type FC, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  Bot,
  Compass,
  History,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  Zap,
} from 'lucide-react'
import { ProfileModal } from '../auth/ProfileModal.tsx'
import { LoadingSpinner } from '../common/LoadingSpinner.tsx'
import { StatusIndicator } from '../common/StatusIndicator.tsx'
import { useAuth } from '../../hooks/useAuth.ts'
import { useHealthCheck } from '../../hooks/useHealthCheck.ts'

interface DrawerNavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  badge?: string
}

const DRAWER_NAV_ITEMS: DrawerNavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/scenarios', label: 'Match Session', icon: Compass },
  { to: '/builder', label: 'Scenario Builder', icon: PlusCircle },
  { to: '/analysis', label: 'AI Analysis', icon: Zap, badge: 'AI' },
  { to: '/history', label: 'History of analysis', icon: History },
]

function getDisplayName(name: string | undefined, email: string): string {
  if (name && name.trim().length > 0) return name.trim()
  const handle = email.split('@')[0]
  return handle || email
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return displayName.slice(0, 2).toUpperCase()
}

export interface AppHeaderProps {
  drawerOpen?: boolean
  onToggleDrawer?: () => void
  onCloseDrawer?: () => void
  toggleBtnRef?: React.RefObject<HTMLButtonElement | null>
  agentDrawerOpen?: boolean
  onToggleAgentDrawer?: () => void
  agentToggleBtnRef?: React.RefObject<HTMLButtonElement | null>
  agentNeedsConfirmation?: boolean
}

export const AppHeader: FC<AppHeaderProps> = ({
  drawerOpen: controlledOpen,
  onToggleDrawer,
  onCloseDrawer,
  toggleBtnRef: externalToggleRef,
  agentDrawerOpen = false,
  onToggleAgentDrawer,
  agentToggleBtnRef,
  agentNeedsConfirmation = false,
}) => {
  const { isHealthy, isChecking } = useHealthCheck(20000)

  const [internalOpen, setInternalOpen] = useState(false)
  const internalToggleRef = useRef<HTMLButtonElement>(null)
  const toggleBtnRef = externalToggleRef ?? internalToggleRef

  const isControlled = controlledOpen !== undefined
  const drawerOpen = isControlled ? controlledOpen : internalOpen

  const handleToggle = () => {
    if (onToggleDrawer) {
      onToggleDrawer()
    } else {
      setInternalOpen((prev) => !prev)
    }
  }

  const handleClose = () => {
    if (onCloseDrawer) {
      onCloseDrawer()
    } else {
      setInternalOpen(false)
    }
  }

  const status = isChecking
    ? 'checking'
    : isHealthy === true
      ? 'connected'
      : isHealthy === false
        ? 'disconnected'
        : 'checking'

  return (
    <>
      <header className="pl-header">
        <div className="pl-header-left">
          <button
            ref={toggleBtnRef}
            type="button"
            className={`pl-header-menu-toggle${drawerOpen ? ' is-open' : ''}`}
            onClick={handleToggle}
            aria-expanded={drawerOpen}
            aria-controls="workspace-left-drawer"
            aria-label={drawerOpen ? 'Close navigation panel' : 'Open navigation panel'}
            title={drawerOpen ? 'Collapse navigation panel' : 'Expand navigation panel'}
          >
            {drawerOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>

          <Link to="/" className="pl-header-brand" title="TacticalLens Home">
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-md)',
                background: 'linear-gradient(135deg, var(--color-pitch), var(--color-pitch-dark))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 12px var(--color-pitch-glow)',
                color: 'var(--text-inverse)',
                flexShrink: 0,
              }}
            >
              <ShieldAlert size={17} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.025rem',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                }}
              >
                Tactical<span style={{ color: 'var(--color-pitch-light)' }}>Lens</span>
              </span>
              <span className="pl-header-brand-sub">Football AI</span>
            </div>
          </Link>
        </div>

        <div className="pl-header-right">
          <div className="pl-header-badge-desktop">
            <StatusIndicator status={status} />
          </div>

          <div
            className="pl-header-badge-desktop"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.75rem',
              padding: '4px 9px',
              background: 'rgba(16, 185, 129, 0.1)',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderRadius: 'var(--radius-full)',
              color: 'var(--color-pitch-light)',
            }}
          >
            <Sparkles size={12} />
            <span>Groq AI</span>
          </div>

          {onToggleAgentDrawer && (
            <button
              ref={agentToggleBtnRef}
              type="button"
              className={`pl-header-agent-btn${agentDrawerOpen ? ' is-open' : ''}`}
              onClick={onToggleAgentDrawer}
              aria-expanded={agentDrawerOpen}
              aria-controls="tactical-agent-drawer"
              aria-label={agentDrawerOpen ? 'Close Tactical Agent' : 'Open Tactical Agent'}
              title={agentDrawerOpen ? 'Close Tactical Agent' : 'Open Tactical Agent'}
            >
              <Bot size={16} />
              <span className="pl-header-agent-label">Tactical Agent</span>
              {agentNeedsConfirmation && (
                <span
                  aria-hidden="true"
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '9999px',
                    backgroundColor: '#f59e0b',
                    boxShadow: '0 0 6px #f59e0b',
                    flexShrink: 0,
                  }}
                />
              )}
            </button>
          )}
        </div>
      </header>

      {!isControlled && (
        <WorkspaceDrawer
          drawerOpen={drawerOpen}
          onClose={handleClose}
          toggleBtnRef={toggleBtnRef}
        />
      )}
    </>
  )
}

export interface WorkspaceDrawerProps {
  drawerOpen: boolean
  onClose: () => void
  toggleBtnRef?: React.RefObject<HTMLButtonElement | null>
}

export const WorkspaceDrawer: FC<WorkspaceDrawerProps> = ({
  drawerOpen,
  onClose,
  toggleBtnRef,
}) => {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [profileOpen, setProfileOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const drawerRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const isOverlayViewport = () => window.matchMedia('(max-width: 1023px)').matches

    const handleClickOutside = (event: MouseEvent) => {
      if (!drawerOpen || !isOverlayViewport()) return
      const target = event.target as Node
      if (
        drawerRef.current &&
        !drawerRef.current.contains(target) &&
        (!toggleBtnRef?.current || !toggleBtnRef.current.contains(target))
      ) {
        onClose()
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drawerOpen) {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [drawerOpen, onClose, toggleBtnRef])

  const displayName = user ? getDisplayName(user.name, user.email) : ''
  const initials = displayName ? getInitials(displayName) : 'TL'
  const navItems: DrawerNavItem[] =
    user?.role === 'admin'
      ? [...DRAWER_NAV_ITEMS, { to: '/admin', label: 'Admin Panel', icon: ShieldCheck, badge: 'ADMIN' }]
      : DRAWER_NAV_ITEMS

  const handleRouteSelect = () => {
    if (window.matchMedia('(max-width: 1023px)').matches) {
      onClose()
    }
  }

  const handleLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    try {
      await logout()
      onClose()
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <>
      <div
        className={`pl-left-drawer-backdrop${drawerOpen ? ' is-open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        id="workspace-left-drawer"
        ref={drawerRef}
        className={`pl-left-drawer${drawerOpen ? ' is-open' : ''}`}
        aria-hidden={!drawerOpen}
        aria-label="Workspace Menu"
      >
        {/* 1. Profile Name & Account Menu */}
        {user && (
          <div className="pl-drawer-profile-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <span
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '9999px',
                  background: 'linear-gradient(135deg, var(--color-pitch), var(--color-tactical))',
                  color: 'var(--text-inverse)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {initials}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayName}
                </div>
                <div
                  style={{
                    fontSize: '0.75rem',
                    color: 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-full)',
                  backgroundColor: 'rgba(16, 185, 129, 0.12)',
                  color: 'var(--color-pitch-light)',
                  fontSize: '0.6875rem',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                <UserCheck size={11} />
                <span>{user.preferred_role || user.role}</span>
              </span>
              {user.favorite_club && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-secondary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    maxWidth: '150px',
                  }}
                >
                  {user.favorite_club}
                </span>
              )}
            </div>

            <div className="pl-drawer-profile-actions">
              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => {
                  handleRouteSelect()
                  setProfileOpen(true)
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-default)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  fontFamily: 'var(--font-sans)',
                  cursor: 'pointer',
                  transition: 'all var(--transition-fast)',
                }}
              >
                <User size={13} color="var(--color-pitch-light)" />
                <span>My Profile</span>
              </button>

              <button
                type="button"
                tabIndex={drawerOpen ? 0 : -1}
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '7px 10px',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  color: '#f87171',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  fontFamily: 'var(--font-sans)',
                  cursor: isLoggingOut ? 'not-allowed' : 'pointer',
                  transition: 'all var(--transition-fast)',
                }}
              >
                {isLoggingOut ? <LoadingSpinner size="sm" /> : <LogOut size={13} />}
                <span>{isLoggingOut ? 'Signing out...' : 'Sign Out'}</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Dashboard -> 3. Match Session -> 4. Scenario Builder -> 5. AI Analysis -> 6. History of analysis */}
        <nav className="pl-drawer-nav" aria-label="Workspace Navigation">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                tabIndex={drawerOpen ? 0 : -1}
                onClick={handleRouteSelect}
                className={({ isActive }) =>
                  `pl-drawer-nav-link${isActive ? ' active' : ''}`
                }
              >
                <Icon size={16} />
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.badge && (
                  <span
                    style={{
                      fontSize: '0.625rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 'var(--radius-full)',
                      backgroundColor: 'rgba(16, 185, 129, 0.2)',
                      color: 'var(--color-pitch-light)',
                    }}
                  >
                    {item.badge}
                  </span>
                )}
              </NavLink>
            )
          })}
        </nav>
      </aside>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  )
}
