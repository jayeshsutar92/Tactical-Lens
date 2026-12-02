import { type FC, useEffect, useRef, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import {
  ChevronDown,
  Compass,
  History,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  ShieldAlert,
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

interface HeaderNavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  badge?: string
}

const NAV_ITEMS: HeaderNavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/scenarios', label: 'Match Scenarios', icon: Compass },
  { to: '/builder', label: 'Scenario Builder', icon: PlusCircle },
  { to: '/analysis', label: 'Tactical Analysis', icon: Zap, badge: 'AI' },
  { to: '/history', label: 'Analysis History', icon: History },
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
  isNavCollapsed?: boolean
  onToggleNav?: () => void
}

export const AppHeader: FC<AppHeaderProps> = ({ isNavCollapsed, onToggleNav }) => {
  const { isHealthy, isChecking } = useHealthCheck(20000)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [internalNavCollapsed, setInternalNavCollapsed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  const navCollapsed = isNavCollapsed ?? internalNavCollapsed
  const handleToggleNav = onToggleNav ?? (() => setInternalNavCollapsed((prev) => !prev))

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    window.addEventListener('keydown', handleEscape)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [])

  const status = isChecking
    ? 'checking'
    : isHealthy === true
      ? 'connected'
      : isHealthy === false
        ? 'disconnected'
        : 'checking'

  const displayName = user ? getDisplayName(user.name, user.email) : ''
  const initials = displayName ? getInitials(displayName) : 'TL'

  const handleLogout = async () => {
    if (isLoggingOut) return
    setIsLoggingOut(true)
    try {
      await logout()
      setMenuOpen(false)
      navigate('/login', { replace: true })
    } finally {
      setIsLoggingOut(false)
    }
  }

  return (
    <>
      <header className={`pl-header${navCollapsed ? ' is-nav-collapsed' : ''}`}>
        <div className="pl-header-left">
          <Link to="/" className="pl-header-brand" title="TacticalLens Home">
            <div
              style={{
                width: navCollapsed ? '30px' : '34px',
                height: navCollapsed ? '30px' : '34px',
                borderRadius: 'var(--radius-md)',
                background: 'linear-gradient(135deg, var(--color-pitch), var(--color-pitch-dark))',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 0 12px var(--color-pitch-glow)',
                color: 'var(--text-inverse)',
                flexShrink: 0,
                transition: 'width 240ms ease, height 240ms ease',
              }}
            >
              <ShieldAlert size={navCollapsed ? 16 : 18} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
              <span
                style={{
                  fontSize: navCollapsed ? '0.975rem' : '1.05rem',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: 'var(--text-primary)',
                  transition: 'font-size 240ms ease',
                }}
              >
                Tactical<span style={{ color: 'var(--color-pitch-light)' }}>Lens</span>
              </span>
              <span className="pl-header-brand-sub">
                Football AI
              </span>
            </div>
          </Link>

          <button
            type="button"
            className={`pl-header-collapse-btn${navCollapsed ? ' is-collapsed' : ''}`}
            onClick={handleToggleNav}
            aria-expanded={!navCollapsed}
            aria-controls="workspace-header-nav"
            aria-label={navCollapsed ? 'Show navigation links' : 'Collapse navigation links'}
            title={
              navCollapsed
                ? 'Expand navigation bar'
                : 'Collapse navigation links to free up vertical pitch space'
            }
          >
            {navCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
          </button>

          <div
            className={`pl-header-nav-wrapper${navCollapsed ? ' is-collapsed' : ''}`}
            aria-hidden={navCollapsed}
          >
            <nav
              id="workspace-header-nav"
              className="pl-header-nav"
              aria-label="Workspace Navigation"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    tabIndex={navCollapsed ? -1 : undefined}
                    className={({ isActive }) =>
                      `pl-header-nav-link${isActive ? ' active' : ''}`
                    }
                  >
                    <Icon size={15} />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span
                        style={{
                          fontSize: '0.625rem',
                          fontWeight: 700,
                          padding: '1px 6px',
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
          </div>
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

          {user && (
            <div ref={menuRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '4px 10px 4px 5px',
                  backgroundColor: menuOpen ? 'var(--bg-hover)' : 'var(--bg-elevated)',
                  border: '1px solid var(--border-default)',
                  borderRadius: 'var(--radius-full)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  fontSize: '0.8125rem',
                  fontFamily: 'var(--font-sans)',
                  transition: 'all var(--transition-fast)',
                }}
                title={user.email}
              >
                <span
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '9999px',
                    background: 'linear-gradient(135deg, var(--color-pitch), var(--color-tactical))',
                    color: 'var(--text-inverse)',
                    fontWeight: 700,
                    fontSize: '0.7rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {initials}
                </span>
                <span
                  style={{
                    maxWidth: '130px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    fontWeight: 500,
                  }}
                >
                  {displayName}
                </span>
                <ChevronDown
                  size={14}
                  color="var(--text-muted)"
                  style={{
                    transform: menuOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                    transition: 'transform var(--transition-fast)',
                  }}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 8px)',
                    width: '250px',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 'var(--radius-lg)',
                    boxShadow: 'var(--shadow-lg)',
                    padding: '8px',
                    zIndex: 50,
                    animation: 'modalEnter 140ms ease-out forwards',
                  }}
                >
                  <div
                    style={{
                      padding: '8px 10px 10px',
                      borderBottom: '1px solid var(--border-subtle)',
                      marginBottom: '6px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '0.875rem',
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
                        marginTop: '2px',
                      }}
                    >
                      {user.email}
                    </div>
                    {user.favorite_club && (
                      <div
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-secondary)',
                          marginTop: '4px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Club: {user.favorite_club}
                      </div>
                    )}
                    <div
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        marginTop: '8px',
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
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false)
                      setProfileOpen(true)
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '9px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: 'var(--text-primary)',
                      fontSize: '0.8125rem',
                      fontWeight: 500,
                      fontFamily: 'var(--font-sans)',
                      cursor: 'pointer',
                      transition: 'background-color var(--transition-fast)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'var(--bg-hover)'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent'
                    }}
                  >
                    <User size={15} color="var(--color-pitch-light)" />
                    <span>My Profile / Account Details</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleLogout()}
                    disabled={isLoggingOut}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '9px 10px',
                      borderRadius: 'var(--radius-md)',
                      border: 'none',
                      backgroundColor: 'transparent',
                      color: '#f87171',
                      fontSize: '0.8125rem',
                      fontWeight: 500,
                      fontFamily: 'var(--font-sans)',
                      cursor: isLoggingOut ? 'not-allowed' : 'pointer',
                      transition: 'background-color var(--transition-fast)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.12)'
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent'
                    }}
                  >
                    {isLoggingOut ? <LoadingSpinner size="sm" /> : <LogOut size={15} />}
                    <span>{isLoggingOut ? 'Signing out...' : 'Sign Out'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <ProfileModal isOpen={profileOpen} onClose={() => setProfileOpen(false)} />
    </>
  )
}
