import type { ApiError } from '../types/api.ts'
import type { AuthUser } from '../types/auth.ts'

export class ApiClientError extends Error implements ApiError {
  status: number
  code: string
  details?: unknown

  constructor(message: string, status: number, code = 'API_ERROR', details?: unknown) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  params?: Record<string, string | number | boolean | undefined | null>
  timeoutMs?: number
  body?: BodyInit | null
  skipAuthRefresh?: boolean
}

const DEFAULT_BASE_URL = 'http://localhost:8000/api/v1'

const AUTH_NO_REFRESH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
]

export const getBaseUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.trim().replace(/\/+$/, '')
  }
  if (typeof window !== 'undefined') {
    if (window.location.hostname === '127.0.0.1') {
      return 'http://127.0.0.1:8000/api/v1'
    }
    if (window.location.hostname === 'localhost') {
      return 'http://localhost:8000/api/v1'
    }
    // Deployed to custom domain or production without explicit env override:
    // Route requests to relative /api/v1 path (supports reverse proxies & single-domain deployments)
    return '/api/v1'
  }
  return DEFAULT_BASE_URL
}

export class ApiClient {
  private baseUrl: string
  private refreshPromise: Promise<boolean> | null = null
  private csrfPromise: Promise<string | null> | null = null
  private csrfTokenCache: string | null = null
  private sessionExpiredListeners = new Set<() => void>()
  private tokenRefreshedListeners = new Set<(user: AuthUser) => void>()

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || getBaseUrl()
  }

  clearCsrfToken(): void {
    this.csrfTokenCache = null
    this.csrfPromise = null
  }

  private readCsrfCookie(): string | null {
    if (typeof document === 'undefined' || !document.cookie) return null
    const cookies = document.cookie.split(';')
    for (const entry of cookies) {
      const idx = entry.indexOf('=')
      if (idx === -1) continue
      const key = entry.slice(0, idx).trim()
      if (key === 'csrf_token') {
        const val = decodeURIComponent(entry.slice(idx + 1).trim())
        return val || null
      }
    }
    return null
  }

  private isStateChangingMethod(method?: string): boolean {
    const normalized = (method || 'GET').toUpperCase()
    return normalized === 'POST' || normalized === 'PUT' || normalized === 'PATCH' || normalized === 'DELETE'
  }

  private async fetchCsrfToken(): Promise<string | null> {
    try {
      const response = await fetch(this.buildUrl('/auth/csrf-token'), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      })
      if (!response.ok) return null
      const data = (await response.json().catch(() => null)) as { csrfToken?: string } | null
      const fromCookie = this.readCsrfCookie()
      const resolved = fromCookie || (typeof data?.csrfToken === 'string' ? data.csrfToken : null)
      if (resolved) {
        this.csrfTokenCache = resolved
      }
      return resolved
    } catch {
      return null
    }
  }

  private async ensureCsrfToken(): Promise<string | null> {
    const cookieToken = this.readCsrfCookie()
    if (cookieToken) {
      this.csrfTokenCache = cookieToken
      return cookieToken
    }
    if (this.csrfTokenCache) {
      return this.csrfTokenCache
    }
    if (!this.csrfPromise) {
      this.csrfPromise = this.fetchCsrfToken().finally(() => {
        this.csrfPromise = null
      })
    }
    return this.csrfPromise
  }

  onSessionExpired(listener: () => void): () => void {
    this.sessionExpiredListeners.add(listener)
    return () => {
      this.sessionExpiredListeners.delete(listener)
    }
  }

  onTokenRefreshed(listener: (user: AuthUser) => void): () => void {
    this.tokenRefreshedListeners.add(listener)
    return () => {
      this.tokenRefreshedListeners.delete(listener)
    }
  }

  private notifySessionExpired(): void {
    this.sessionExpiredListeners.forEach((listener) => listener())
  }

  private notifyTokenRefreshed(user: AuthUser): void {
    this.tokenRefreshedListeners.forEach((listener) => listener(user))
  }

  private shouldAttemptRefresh(path: string, skipAuthRefresh?: boolean, isRetry?: boolean): boolean {
    if (skipAuthRefresh || isRetry) return false
    const cleanPath = path.startsWith('/') ? path : `/${path}`
    return !AUTH_NO_REFRESH_PATHS.some((authPath) => cleanPath.startsWith(authPath))
  }

  private async performRefresh(): Promise<boolean> {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 15000)

    try {
      const csrfToken = await this.ensureCsrfToken()
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      }
      if (csrfToken) {
        headers['X-CSRF-Token'] = csrfToken
      }

      const response = await fetch(this.buildUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers,
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        return false
      }

      const contentType = response.headers.get('content-type')
      if (contentType && contentType.includes('application/json')) {
        const data = (await response.json()) as { user?: AuthUser; csrf_token?: string }
        const freshCookie = this.readCsrfCookie()
        if (freshCookie) {
          this.csrfTokenCache = freshCookie
        } else if (typeof data?.csrf_token === 'string' && data.csrf_token) {
          this.csrfTokenCache = data.csrf_token
        }
        if (data?.user) {
          this.notifyTokenRefreshed(data.user)
        }
      }

      return true
    } catch {
      clearTimeout(timeoutId)
      return false
    }
  }

  private attemptTokenRefresh(): Promise<boolean> {
    if (!this.refreshPromise) {
      this.refreshPromise = this.performRefresh().finally(() => {
        this.refreshPromise = null
      })
    }
    return this.refreshPromise
  }

  private buildUrl(path: string, params?: Record<string, string | number | boolean | undefined | null>): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`
    const fullTarget = `${this.baseUrl}${cleanPath}`
    const baseOrigin = typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'http://localhost:8000'
    const url = new URL(fullTarget, baseOrigin)

    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          url.searchParams.append(key, String(val))
        }
      })
    }

    return url.toString()
  }

  async request<T>(path: string, options: RequestOptions = {}, isRetry = false): Promise<T> {
    const { params, timeoutMs = 25000, headers = {}, skipAuthRefresh = false, ...rest } = options

    const url = this.buildUrl(path, params)
    const isMutation = this.isStateChangingMethod(rest.method)
    const csrfHeaders: Record<string, string> = {}
    if (isMutation) {
      const csrfToken = await this.ensureCsrfToken()
      if (csrfToken) {
        csrfHeaders['X-CSRF-Token'] = csrfToken
      }
    }

    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

    const mergedHeaders: HeadersInit = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...csrfHeaders,
      ...headers,
    }

    try {
      const response = await fetch(url, {
        ...rest,
        credentials: 'include',
        headers: mergedHeaders,
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      // Handle 401 Unauthorized with single-flight silent refresh before failing
      if (response.status === 401 && this.shouldAttemptRefresh(path, skipAuthRefresh, isRetry)) {
        const refreshed = await this.attemptTokenRefresh()
        if (refreshed) {
          return this.request<T>(path, options, true)
        }
        // Only notify session expiration for non-bootstrap calls; AuthContext ignores during boot
        if (!path.startsWith('/auth/me')) {
          this.notifySessionExpired()
        }
      }

      // Handle 204 No Content
      if (response.status === 204) {
        return {} as T
      }

      const contentType = response.headers.get('content-type')
      const isJson = contentType && contentType.includes('application/json')
      const responseData = isJson ? await response.json() : await response.text()

      if (!response.ok) {
        let errorMessage = `HTTP ${response.status}: ${response.statusText}`
        let errorCode = 'REQUEST_FAILED'
        let details: unknown = undefined

        if (typeof responseData === 'object' && responseData !== null) {
          const errObj = responseData as Record<string, unknown>
          if (typeof errObj.detail === 'string') {
            errorMessage = errObj.detail
          } else if (errObj.error && typeof errObj.error === 'object') {
            const nested = errObj.error as Record<string, unknown>
            errorMessage = typeof nested.message === 'string' ? nested.message : errorMessage
            errorCode = typeof nested.code === 'string' ? nested.code : errorCode
            details = nested.details
          } else if (Array.isArray(errObj.detail)) {
            // Validation errors array
            errorMessage = errObj.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ') || errorMessage
            errorCode = 'VALIDATION_ERROR'
            details = errObj.detail
          }
        }

        throw new ApiClientError(errorMessage, response.status, errorCode, details)
      }

      if (typeof responseData === 'object' && responseData !== null) {
        const cleanPath = path.startsWith('/') ? path : `/${path}`
        const resRecord = responseData as Record<string, unknown>
        const freshCookie = this.readCsrfCookie()
        if (cleanPath.startsWith('/auth/logout')) {
          this.clearCsrfToken()
        } else if (freshCookie) {
          this.csrfTokenCache = freshCookie
        } else if (typeof resRecord.csrf_token === 'string' && resRecord.csrf_token) {
          this.csrfTokenCache = resRecord.csrf_token
        }
      }

      return responseData as T
    } catch (err: unknown) {
      clearTimeout(timeoutId)

      if (err instanceof ApiClientError) {
        throw err
      }

      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiClientError(
          `Request to ${path} timed out after ${timeoutMs}ms`,
          408,
          'REQUEST_TIMEOUT',
        )
      }

      const message = err instanceof Error ? err.message : 'Unknown network connection failure'
      throw new ApiClientError(
        `Failed to reach backend API: ${message}`,
        0,
        'NETWORK_ERROR',
      )
    }
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: 'GET' })
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'POST',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  }

  delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: 'DELETE' })
  }
}

export const apiClient = new ApiClient()
