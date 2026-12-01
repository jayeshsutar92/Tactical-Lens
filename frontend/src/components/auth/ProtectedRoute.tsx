import { type FC } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { ShieldAlert } from 'lucide-react'
import { LoadingSpinner } from '../common/LoadingSpinner.tsx'
import { useAuth } from '../../hooks/useAuth.ts'
import '../../styles/auth.css'

export const ProtectedRoute: FC = () => {
  const { isAuthenticated, isInitializing } = useAuth()
  const location = useLocation()

  if (isInitializing) {
    return (
      <div className="tl-auth-loading-screen" role="status" aria-live="polite">
        <div className="tl-auth-brand-badge">
          <ShieldAlert size={20} />
        </div>
        <LoadingSpinner size="md" color="var(--color-pitch)" />
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.9375rem', fontWeight: 600, color: 'var(--text-primary)' }}>
            Verifying Tactical Session
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
            Checking authenticated credentials...
          </div>
        </div>
      </div>
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  return <Outlet />
}
