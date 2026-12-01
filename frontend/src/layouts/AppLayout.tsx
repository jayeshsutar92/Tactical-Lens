import { type FC } from 'react'
import { Outlet } from 'react-router-dom'
import { AppHeader } from '../components/navigation/AppHeader.tsx'
import { AppSidebar } from '../components/navigation/AppSidebar.tsx'
import { useAuth } from '../hooks/useAuth.ts'

export const AppLayout: FC = () => {
  const { user } = useAuth()

  return (
    <div key={user?.id ?? 'anonymous'} className="pl-app-shell">
      <AppSidebar />
      <div className="pl-main-wrapper">
        <AppHeader />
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
