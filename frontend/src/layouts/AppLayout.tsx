import { type FC, useCallback, useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { TacticalAgentDrawer } from '../components/TacticalAgentDrawer.tsx'
import { AppHeader, WorkspaceDrawer } from '../components/navigation/AppHeader.tsx'
import { TacticalAgentProvider } from '../context/TacticalAgentContext.tsx'
import { useAuth } from '../hooks/useAuth.ts'
import { useTacticalAgent } from '../hooks/useTacticalAgent.ts'

const AppLayoutShell: FC = () => {
  const [drawerOpen, setDrawerOpen] = useState(false)
  const toggleBtnRef = useRef<HTMLButtonElement>(null)
  const agentToggleBtnRef = useRef<HTMLButtonElement>(null)

  const {
    drawerOpen: agentDrawerOpen,
    toggleDrawer: handleToggleAgentDrawer,
    pendingConfirmation,
  } = useTacticalAgent()

  const handleToggleDrawer = useCallback(() => {
    setDrawerOpen((prev) => !prev)
  }, [])

  const handleCloseDrawer = useCallback(() => {
    setDrawerOpen(false)
  }, [])

  return (
    <div className="pl-app-shell">
      <AppHeader
        drawerOpen={drawerOpen}
        onToggleDrawer={handleToggleDrawer}
        onCloseDrawer={handleCloseDrawer}
        toggleBtnRef={toggleBtnRef}
        agentDrawerOpen={agentDrawerOpen}
        onToggleAgentDrawer={handleToggleAgentDrawer}
        agentToggleBtnRef={agentToggleBtnRef}
        agentNeedsConfirmation={Boolean(pendingConfirmation)}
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
        <TacticalAgentDrawer toggleBtnRef={agentToggleBtnRef} />
      </div>
    </div>
  )
}

export const AppLayout: FC = () => {
  const { user } = useAuth()

  return (
    <TacticalAgentProvider key={user?.id ?? 'anonymous'}>
      <AppLayoutShell />
    </TacticalAgentProvider>
  )
}
