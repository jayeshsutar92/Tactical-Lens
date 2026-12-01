import { type FC, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronDown, Home, LogOut, Sparkles, Terminal, UserCheck } from 'lucide-react'
import { LoadingSpinner } from '../common/LoadingSpinner.tsx'
import { StatusIndicator } from '../common/StatusIndicator.tsx'
import { useAuth } from '../../hooks/useAuth.ts'
import { useHealthCheck } from '../../hooks/useHealthCheck.ts'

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

export const AppHeader: FC = () => {
  const { isHealthy, isChecking } = useHealthCheck(20000)
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [menuOpen, setMenuOpen] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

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
    <header className="pl-header">
      <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '4px 10px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border-default)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.8125rem',
            color: 'var(--text-secondary)',
          }}
        >
          <Terminal size={14} color="var(--color-pitch)" />
          <span style={{ fontFamily: 'var(--font-mono)' }}>Node.js Engine v1.0.0</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <Link
          to="/"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.75rem',
            padding: '4px 10px',
            background: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.25)',
            borderRadius: 'var(--radius-full)',
            color: 'var(--color-tactical-light)',
            textDecoration: 'none',
            transition: 'all var(--transition-fast)',
          }}
          title="Return to TacticalLens Homepage"
        >
          <Home size={12} />
          <span>Home</span>
        </Link>

        <StatusIndicator status={status} />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.75rem',
            padding: '4px 8px',
            background: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: 'var(--radius-full)',
            color: 'var(--color-pitch-light)',
          }}
        >
          <Sparkles size={12} />
          <span>Groq AI + PostgreSQL RAG</span>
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
                  width: '240px',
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
                    <span>{user.role}</span>
                  </div>
                </div>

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
  )
}
