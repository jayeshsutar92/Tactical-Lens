import { type FC, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { apiClient } from '../api/client.ts'
import { authService } from '../api/services/auth.ts'
import type { AuthUser, LoginPayload, RegisterPayload } from '../types/auth.ts'
import { clearUserScopedAnalyses, setActiveUserScope } from '../utils/recentAnalyses.ts'
import { AuthContext, type AuthContextValue } from './authContextValue.ts'

interface AuthProviderProps {
  children: ReactNode
}

export const AuthProvider: FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isInitializing, setIsInitializing] = useState<boolean>(true)
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)
  const activeUserIdRef = useRef<string | null>(null)

  const applyUserSession = useCallback((nextUser: AuthUser | null) => {
    const prevUserId = activeUserIdRef.current
    const nextUserId = nextUser?.id ?? null

    // When switching accounts or signing out, ensure previous scope is detached
    if (prevUserId && prevUserId !== nextUserId) {
      setActiveUserScope(null)
    }

    activeUserIdRef.current = nextUserId
    setActiveUserScope(nextUserId)
    setUser(nextUser)
  }, [])

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null)
  }, [])

  const updateUser = useCallback(
    (updatedUser: AuthUser) => {
      applyUserSession(updatedUser)
    },
    [applyUserSession],
  )

  const login = useCallback(
    async (payload: LoginPayload): Promise<AuthUser> => {
      const response = await authService.login(payload)
      setSessionNotice(null)
      applyUserSession(response.user)
      return response.user
    },
    [applyUserSession],
  )

  const register = useCallback(
    async (payload: RegisterPayload): Promise<AuthUser> => {
      const response = await authService.register(payload)
      setSessionNotice(null)
      applyUserSession(response.user)
      return response.user
    },
    [applyUserSession],
  )

  const logout = useCallback(async (): Promise<void> => {
    const prevUserId = activeUserIdRef.current
    try {
      await authService.logout()
    } catch {
      // Even if network logout fails, clear client state completely
    } finally {
      apiClient.clearCsrfToken()
      clearUserScopedAnalyses(prevUserId)
      applyUserSession(null)
      setSessionNotice(null)
    }
  }, [applyUserSession])

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const response = await authService.refresh()
      applyUserSession(response.user)
      return response.user
    } catch {
      applyUserSession(null)
      return null
    }
  }, [applyUserSession])

  useEffect(() => {
    const unsubscribeExpired = apiClient.onSessionExpired(() => {
      if (activeUserIdRef.current) {
        applyUserSession(null)
        setSessionNotice('Your tactical session has expired. Please sign in again to continue.')
      }
    })

    const unsubscribeRefreshed = apiClient.onTokenRefreshed((refreshedUser) => {
      applyUserSession(refreshedUser)
    })

    return () => {
      unsubscribeExpired()
      unsubscribeRefreshed()
    }
  }, [applyUserSession])

  useEffect(() => {
    let isMounted = true

    const initializeSession = async () => {
      setActiveUserScope(null)
      try {
        const meResponse = await authService.getMe()
        if (isMounted) {
          applyUserSession(meResponse.user)
        }
      } catch {
        if (isMounted) {
          applyUserSession(null)
        }
      } finally {
        if (isMounted) {
          setIsInitializing(false)
        }
      }
    }

    void initializeSession()

    return () => {
      isMounted = false
    }
  }, [applyUserSession])

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      sessionNotice,
      login,
      register,
      logout,
      refreshSession,
      updateUser,
      clearSessionNotice,
    }),
    [user, isInitializing, sessionNotice, login, register, logout, refreshSession, updateUser, clearSessionNotice],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
