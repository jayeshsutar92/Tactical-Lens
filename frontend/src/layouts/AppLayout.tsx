import { type FC, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AppHeader } from '../components/navigation/AppHeader.tsx'
import { useAuth } from '../hooks/useAuth.ts'

export const AppLayout: FC = () => {
  const { user } = useAuth()
  const [isNavCollapsed, setIsNavCollapsed] = useState(false)

  return (
    <div
      key={user?.id ?? 'anonymous'}
      className={`pl-app-shell${isNavCollapsed ? ' is-nav-collapsed' : ''}`}
    >
      <AppHeader
        isNavCollapsed={isNavCollapsed}
        onToggleNav={() => setIsNavCollapsed((prev) => !prev)}
      />
      <div className="pl-main-wrapper">
        <main className="pl-content">
          <Outlet />
        </main>
        <footer className="pl-footer">
          <div>
            <span>TacticalLens Football Intelligence Engine</span> &bull;{' '}
            <span style={{ color: 'var(--text-dim)' }}>Powered by Node.js, PostgreSQL, and Groq</span>
          </div>
          <div style={{ fontFamily: 'var(--font-mono)' }}>TacticalLens UI v0.2.0</div>
        </footer>
      </div>
    </div>
  )
}
