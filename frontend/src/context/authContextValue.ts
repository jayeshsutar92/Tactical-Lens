import { createContext } from 'react'
import type { AuthUser, LoginPayload, RegisterPayload } from '../types/auth.ts'

export interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isInitializing: boolean
  sessionNotice: string | null
  login: (payload: LoginPayload) => Promise<AuthUser>
  register: (payload: RegisterPayload) => Promise<AuthUser>
  logout: () => Promise<void>
  refreshSession: () => Promise<AuthUser | null>
  updateUser: (updatedUser: AuthUser) => void
  clearSessionNotice: () => void
}

export const AuthContext = createContext<AuthContextValue | null>(null)
