import { type FC, type FormEvent, useState } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
} from 'lucide-react'
import { ApiClientError } from '../../api/client.ts'
import { authService } from '../../api/services/auth.ts'
import { Button, Input, LoadingSpinner } from '../../components/common/index.ts'
import { useAuth } from '../../hooks/useAuth.ts'
import { PasswordInputField } from './PasswordInputField.tsx'
import { PasswordRulesChecklist } from './PasswordRulesChecklist.tsx'
import { validateEmailAddress, validatePasswordComplexity } from './passwordValidation.ts'
import '../../styles/auth.css'

export type AuthViewMode = 'login' | 'register' | 'forgot-password' | 'reset-password'

interface AuthLocationState {
  from?: {
    pathname: string
    search?: string
    hash?: string
  }
  resetSuccess?: boolean
}

interface AuthPageProps {
  mode: AuthViewMode
}

const MODE_COPY: Record<AuthViewMode, { kicker: string; title: string; subtitle: string }> = {
  login: {
    kicker: 'Workspace Access',
    title: 'Sign in to TacticalLens',
    subtitle: 'Access your custom match scenarios, spatial pitch engine, and AI tactical reports.',
  },
  register: {
    kicker: 'New Analyst Profile',
    title: 'Create your account',
    subtitle: 'Isolate your tactical workspace, saved formations, and multi-turn Q&A history.',
  },
  'forgot-password': {
    kicker: 'Account Recovery',
    title: 'Forgot your password?',
    subtitle: 'Enter your registered email address to generate a time-limited reset token.',
  },
  'reset-password': {
    kicker: 'Credential Update',
    title: 'Set a new password',
    subtitle: 'Verify your reset token and configure a strong new tactical workspace password.',
  },
}

function getSafeRedirectTarget(state: AuthLocationState | null): string {
  const from = state?.from
  if (!from?.pathname) return '/dashboard'
  if (
    from.pathname.startsWith('/login') ||
    from.pathname.startsWith('/register') ||
    from.pathname.startsWith('/forgot-password') ||
    from.pathname.startsWith('/reset-password')
  ) {
    return '/dashboard'
  }
  return `${from.pathname}${from.search ?? ''}${from.hash ?? ''}`
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) {
    return err.message || fallback
  }
  if (err instanceof Error) {
    return err.message || fallback
  }
  return fallback
}

interface AuthFormPanelProps {
  mode: AuthViewMode
  email: string
  onEmailChange: (value: string) => void
  urlResetToken: string
  redirectTarget: string
  locationState: AuthLocationState | null
  sessionNotice: string | null
  onSwitchMode: (targetMode: AuthViewMode, extraQuery?: string) => void
}

const AuthFormPanel: FC<AuthFormPanelProps> = ({
  mode,
  email,
  onEmailChange,
  urlResetToken,
  redirectTarget,
  locationState,
  sessionNotice,
  onSwitchMode,
}) => {
  const navigate = useNavigate()
  const { login, register, clearSessionNotice } = useAuth()

  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [resetToken, setResetToken] = useState(urlResetToken)

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const [forgotMessage, setForgotMessage] = useState<string | null>(null)
  const [devResetToken, setDevResetToken] = useState<string | null>(null)
  const [resetComplete, setResetComplete] = useState(false)

  const copy = MODE_COPY[mode]

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault()
    clearSessionNotice()
    setFormError(null)

    const errors: Record<string, string> = {}
    const emailErr = validateEmailAddress(email)
    if (emailErr) errors.email = emailErr
    if (!password) errors.password = 'Password is required.'

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    try {
      await login({ email: email.trim(), password })
      navigate(redirectTarget, { replace: true })
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Unable to sign in. Please verify your credentials.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault()
    clearSessionNotice()
    setFormError(null)

    const errors: Record<string, string> = {}
    const trimmedName = name.trim()
    if (trimmedName.length < 2) {
      errors.name = 'Name must be at least 2 characters long.'
    } else if (trimmedName.length > 100) {
      errors.name = 'Name must not exceed 100 characters.'
    }

    const emailErr = validateEmailAddress(email)
    if (emailErr) errors.email = emailErr

    const passErr = validatePasswordComplexity(password)
    if (passErr) errors.password = passErr

    if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    try {
      await register({
        name: trimmedName,
        email: email.trim(),
        password,
      })
      navigate(redirectTarget, { replace: true })
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Unable to create account. Please try again.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)

    const emailErr = validateEmailAddress(email)
    if (emailErr) {
      setFieldErrors({ email: emailErr })
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    try {
      const response = await authService.forgotPassword({ email: email.trim() })
      setForgotMessage(response.message)
      setDevResetToken(response.resetToken ?? null)
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Unable to process password reset request.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResetSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setFormError(null)

    const errors: Record<string, string> = {}
    const trimmedToken = resetToken.trim()
    if (!trimmedToken) {
      errors.token = 'Reset token is required.'
    }

    const passErr = validatePasswordComplexity(password)
    if (passErr) errors.password = passErr

    if (password !== confirmPassword) {
      errors.confirmPassword = 'Passwords do not match.'
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors)
      return
    }

    setFieldErrors({})
    setIsSubmitting(true)
    try {
      await authService.resetPassword({
        token: trimmedToken,
        new_password: password,
      })
      setResetComplete(true)
    } catch (err: unknown) {
      setFormError(extractErrorMessage(err, 'Invalid or expired password reset token.'))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="tl-auth-panel">
      <div className="tl-auth-header">
        <div className="tl-auth-kicker">
          <Sparkles size={12} />
          <span>{copy.kicker}</span>
        </div>
        <h1 className="tl-auth-title">{copy.title}</h1>
        <p className="tl-auth-subtitle">{copy.subtitle}</p>
      </div>

      {mode === 'login' && locationState?.resetSuccess && (
        <div className="tl-auth-alert tl-auth-alert-success" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>Password updated successfully. Sign in with your new credentials.</span>
        </div>
      )}

      {mode === 'login' && sessionNotice && (
        <div className="tl-auth-alert tl-auth-alert-info" role="status">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{sessionNotice}</span>
        </div>
      )}

      {mode === 'login' && locationState?.from && !sessionNotice && (
        <div className="tl-auth-alert tl-auth-alert-info" role="status">
          <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            Sign in to continue to{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{locationState.from.pathname}</strong>.
          </span>
        </div>
      )}

      {formError && (
        <div className="tl-auth-alert tl-auth-alert-error" role="alert">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{formError}</span>
        </div>
      )}

      {/* LOGIN VIEW */}
      {mode === 'login' && (
        <form onSubmit={handleLoginSubmit} noValidate>
          <Input
            label="Email Address"
            type="email"
            autoComplete="email"
            placeholder="analyst@club.io"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            error={fieldErrors.email}
            icon={<Mail size={16} />}
            disabled={isSubmitting}
          />

          <PasswordInputField
            label="Password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <div className="tl-auth-meta-row">
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              HttpOnly secure cookie session
            </span>
            <button
              type="button"
              className="tl-auth-text-link"
              onClick={() => onSwitchMode('forgot-password')}
            >
              Forgot password?
            </button>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            icon={!isSubmitting ? <ArrowRight size={17} /> : undefined}
            iconPosition="right"
          >
            {isSubmitting ? 'Authenticating...' : 'Sign In to Workspace'}
          </Button>

          <div className="tl-auth-footer">
            New to TacticalLens?{' '}
            <button
              type="button"
              className="tl-auth-text-link"
              onClick={() => onSwitchMode('register')}
            >
              Create an analyst account
            </button>
          </div>
        </form>
      )}

      {/* REGISTER VIEW */}
      {mode === 'register' && (
        <form onSubmit={handleRegisterSubmit} noValidate>
          <Input
            label="Full Name"
            type="text"
            autoComplete="name"
            placeholder="Pep Guardiola"
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={fieldErrors.name}
            icon={<UserIcon size={16} />}
            disabled={isSubmitting}
          />

          <Input
            label="Email Address"
            type="email"
            autoComplete="email"
            placeholder="analyst@club.io"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            error={fieldErrors.email}
            icon={<Mail size={16} />}
            disabled={isSubmitting}
          />

          <PasswordInputField
            label="Password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            disabled={isSubmitting}
          />

          <PasswordRulesChecklist password={password} />

          <PasswordInputField
            label="Confirm Password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirmPassword}
            disabled={isSubmitting}
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isSubmitting}
            icon={!isSubmitting ? <ArrowRight size={17} /> : undefined}
            iconPosition="right"
          >
            {isSubmitting ? 'Creating Account...' : 'Create Account & Enter'}
          </Button>

          <div className="tl-auth-footer">
            Already have an account?{' '}
            <button
              type="button"
              className="tl-auth-text-link"
              onClick={() => onSwitchMode('login')}
            >
              Sign in instead
            </button>
          </div>
        </form>
      )}

      {/* FORGOT PASSWORD VIEW */}
      {mode === 'forgot-password' && (
        <div>
          {forgotMessage ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="tl-auth-alert tl-auth-alert-success" style={{ marginBottom: 0 }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 600, marginBottom: '4px' }}>Reset Request Submitted</div>
                  <div>{forgotMessage}</div>
                </div>
              </div>

              {devResetToken && (
                <div
                  className="tl-auth-alert tl-auth-alert-info"
                  style={{ marginBottom: 0, flexDirection: 'column', gap: '10px' }}
                >
                  <div style={{ fontWeight: 600 }}>Development Reset Token Detected</div>
                  <code
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--color-pitch-light)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: '0.75rem',
                      wordBreak: 'break-all',
                    }}
                  >
                    {devResetToken}
                  </code>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    fullWidth
                    icon={<KeyRound size={14} />}
                    onClick={() =>
                      onSwitchMode('reset-password', `?token=${encodeURIComponent(devResetToken)}`)
                    }
                  >
                    Continue to Reset Password
                  </Button>
                </div>
              )}

              <div style={{ display: 'flex', gap: '10px' }}>
                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => onSwitchMode('reset-password')}
                >
                  Enter Token Manually
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  fullWidth
                  onClick={() => onSwitchMode('login')}
                >
                  Back to Sign In
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleForgotSubmit} noValidate>
              <Input
                label="Registered Email Address"
                type="email"
                autoComplete="email"
                placeholder="analyst@club.io"
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
                error={fieldErrors.email}
                icon={<Mail size={16} />}
                disabled={isSubmitting}
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSubmitting}
                icon={!isSubmitting ? <KeyRound size={16} /> : undefined}
              >
                {isSubmitting ? 'Generating Reset Token...' : 'Request Password Reset'}
              </Button>

              <div className="tl-auth-footer">
                Remembered your credentials?{' '}
                <button
                  type="button"
                  className="tl-auth-text-link"
                  onClick={() => onSwitchMode('login')}
                >
                  Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* RESET PASSWORD VIEW */}
      {mode === 'reset-password' && (
        <div>
          {resetComplete ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="tl-auth-alert tl-auth-alert-success" style={{ marginBottom: 0 }}>
                <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 600, marginBottom: '4px' }}>Password Updated</div>
                  <div>
                    Your password has been reset and all prior sessions were revoked for security.
                  </div>
                </div>
              </div>
              <Button
                type="button"
                variant="primary"
                size="lg"
                fullWidth
                icon={<ArrowRight size={17} />}
                iconPosition="right"
                onClick={() => navigate('/login', { state: { resetSuccess: true } })}
              >
                Proceed to Sign In
              </Button>
            </div>
          ) : (
            <form onSubmit={handleResetSubmit} noValidate>
              <Input
                label="Reset Token"
                type="text"
                placeholder="Paste the reset token from your link"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                error={fieldErrors.token}
                helperText={
                  urlResetToken
                    ? 'Reset token pre-filled automatically from your URL.'
                    : 'Tokens expire 15 minutes after generation.'
                }
                icon={<KeyRound size={16} />}
                disabled={isSubmitting}
              />

              <PasswordInputField
                label="New Password"
                autoComplete="new-password"
                placeholder="Create a strong new password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fieldErrors.password}
                disabled={isSubmitting}
              />

              <PasswordRulesChecklist password={password} />

              <PasswordInputField
                label="Confirm New Password"
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                error={fieldErrors.confirmPassword}
                disabled={isSubmitting}
              />

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isSubmitting}
                icon={!isSubmitting ? <ShieldCheck size={17} /> : undefined}
              >
                {isSubmitting ? 'Updating Password...' : 'Confirm Password Reset'}
              </Button>

              <div className="tl-auth-footer">
                Need a new token?{' '}
                <button
                  type="button"
                  className="tl-auth-text-link"
                  onClick={() => onSwitchMode('forgot-password')}
                >
                  Request another reset
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  )
}

export const AuthPage: FC<AuthPageProps> = ({ mode }) => {
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const { token: paramToken } = useParams<{ token?: string }>()
  const { isAuthenticated, isInitializing, sessionNotice, clearSessionNotice } = useAuth()

  const [email, setEmail] = useState('')

  const locationState = (location.state as AuthLocationState | null) ?? null
  const redirectTarget = getSafeRedirectTarget(locationState)
  const urlResetToken = searchParams.get('token') ?? paramToken ?? ''

  if (isInitializing) {
    return (
      <div className="tl-auth-loading-screen">
        <div className="tl-auth-brand-badge">
          <ShieldAlert size={20} />
        </div>
        <LoadingSpinner size="md" color="var(--color-pitch)" />
        <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>Verifying active session...</span>
      </div>
    )
  }

  if (isAuthenticated) {
    return <Navigate to={redirectTarget} replace />
  }

  const switchMode = (targetMode: AuthViewMode, extraQuery?: string) => {
    clearSessionNotice()
    const path = extraQuery ? `/${targetMode}${extraQuery}` : `/${targetMode}`
    navigate(path, { state: locationState })
  }

  const showTabs = mode === 'login' || mode === 'register'

  return (
    <div className="tl-auth-shell">
      {/* Ambient Tactical Pitch Backdrop */}
      <div className="tl-auth-backdrop" aria-hidden="true">
        <div className="tl-auth-glow-primary" />
        <svg className="tl-auth-pitch-lines" viewBox="0 0 1050 680" preserveAspectRatio="xMidYMid slice">
          <g stroke="#34d399" strokeWidth="1.5" fill="none">
            <rect x="40" y="40" width="970" height="600" />
            <line x1="525" y1="40" x2="525" y2="640" />
            <circle cx="525" cy="340" r="88" />
            <circle cx="525" cy="340" r="3" fill="#34d399" />
            <rect x="40" y="150" width="150" height="380" />
            <rect x="860" y="150" width="150" height="380" />
            <rect x="40" y="250" width="52" height="180" />
            <rect x="958" y="250" width="52" height="180" />
          </g>
        </svg>
      </div>

      {/* Minimal Top Bar */}
      <header className="tl-auth-topbar">
        <Link to="/" className="tl-auth-brand-link" title="Return to TacticalLens Home">
          <div className="tl-auth-brand-badge">
            <ShieldAlert size={20} />
          </div>
          <div>
            <div
              style={{
                fontSize: '1.125rem',
                fontWeight: 700,
                letterSpacing: '-0.02em',
                color: 'var(--text-primary)',
              }}
            >
              Tactical<span style={{ color: 'var(--color-pitch-light)' }}>Lens</span>
            </div>
            <div
              style={{
                fontSize: '0.6875rem',
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
              }}
            >
              Football Intelligence Engine
            </div>
          </div>
        </Link>

        <Link to="/" className="pl-btn pl-btn-ghost pl-btn-sm">
          <ArrowLeft size={14} />
          <span>Back to Home</span>
        </Link>
      </header>

      {/* Main Centered Card */}
      <main className="tl-auth-main">
        <div className="tl-auth-card">
          <div className="tl-auth-card-inner">
            {showTabs && (
              <div className="tl-auth-tabs" role="tablist" aria-label="Authentication mode">
                <div
                  className={`tl-auth-tab-indicator ${mode === 'register' ? 'is-register' : ''}`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  className={`tl-auth-tab ${mode === 'login' ? 'is-active' : ''}`}
                  onClick={() => switchMode('login')}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  className={`tl-auth-tab ${mode === 'register' ? 'is-active' : ''}`}
                  onClick={() => switchMode('register')}
                >
                  Create Account
                </button>
              </div>
            )}

            <AuthFormPanel
              key={`${mode}:${urlResetToken}`}
              mode={mode}
              email={email}
              onEmailChange={setEmail}
              urlResetToken={urlResetToken}
              redirectTarget={redirectTarget}
              locationState={locationState}
              sessionNotice={sessionNotice}
              onSwitchMode={switchMode}
            />
          </div>
        </div>
      </main>
    </div>
  )
}
