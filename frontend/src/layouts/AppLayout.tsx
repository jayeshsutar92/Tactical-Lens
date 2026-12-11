import { type FC, useCallback, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AppHeader, WorkspaceDrawer } from '../components/navigation/AppHeader.tsx'
import { useAuth } from '../hooks/useAuth.ts'

export const AppLayout: FC = () => {
  const { user } = useAuth()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const toggleBtnRef = useRef<HTMLButtonElement>(null)

  const handleToggleDrawer = useCallback(() => {
    setDrawerOpen((prev) => !prev)
  }, [])

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false)
  }, [])

  return (
    <div key={user?.id ?? 'anonymous'} className="pl-app-shell">
      <AppHeader
        drawerOpen={drawerOpen}
        onToggleDrawer={handleToggleDrawer}
        onCloseDrawer={handleCloseDrawer}
        toggleBtnRef={toggleBtnRef}
      />
      <div className="pl-workspace-body">
        <WorkspaceDrawer
          drawerOpen={drawerOpen}
          onClose={handleCloseDrawer}
          toggleBtnRef={toggleBtnRef}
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
    </div>
  )
}
