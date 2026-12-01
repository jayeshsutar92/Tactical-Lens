export interface RecentAnalysisItem {
  id: string
  scenarioId: string
  scenarioTitle: string
  userQuery?: string
  pressingIntensity?: string
  status: string
  createdAt: string
}

const SCOPED_KEY_PREFIX = 'tacticallens_recent_analyses:'
const LEGACY_STORAGE_KEYS = ['tacticallens_recent_analyses', 'presslens_recent_analyses']
const MAX_RECENT_ITEMS = 25

let activeUserId: string | null = null

function removeLegacyStorageKeys(): void {
  try {
    LEGACY_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key))
  } catch {
    // Graceful fallback for restricted storage environments
  }
}

function getScopedStorageKey(userId: string | null): string | null {
  if (!userId) return null
  return `${SCOPED_KEY_PREFIX}${userId}`
}

/**
 * Sets the active authenticated user scope for local analysis indexing.
 * Purges legacy un-scoped keys so data never leaks across User A / User B sessions.
 */
export function setActiveUserScope(userId: string | null): void {
  activeUserId = userId
  removeLegacyStorageKeys()
}

/**
 * Clears any un-scoped legacy keys and optionally deletes a specific user's local index.
 */
export function clearUserScopedAnalyses(userId?: string | null): void {
  try {
    removeLegacyStorageKeys()
    const targetKey = getScopedStorageKey(userId ?? activeUserId)
    if (targetKey) {
      localStorage.removeItem(targetKey)
    }
  } catch {
    // Graceful fallback
  }
}

/**
 * Clears every scoped and legacy recent-analysis cache entry from localStorage.
 */
export function clearAllRecentAnalysesCaches(): void {
  try {
    removeLegacyStorageKeys()
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key && key.startsWith(SCOPED_KEY_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach((key) => localStorage.removeItem(key))
  } catch {
    // Graceful fallback
  }
}

export function getRecentAnalyses(): RecentAnalysisItem[] {
  const storageKey = getScopedStorageKey(activeUserId)
  if (!storageKey) return []

  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? (parsed as RecentAnalysisItem[]) : []
  } catch {
    return []
  }
}

export function saveRecentAnalysis(item: RecentAnalysisItem): void {
  const storageKey = getScopedStorageKey(activeUserId)
  if (!storageKey) return

  try {
    const current = getRecentAnalyses()
    // Filter out duplicate ID if re-run
    const filtered = current.filter((a) => a.id !== item.id)
    const updated = [item, ...filtered].slice(0, MAX_RECENT_ITEMS)
    localStorage.setItem(storageKey, JSON.stringify(updated))
  } catch {
    // Graceful fallback for non-storage environments
  }
}

export function removeRecentAnalysis(id: string): void {
  const storageKey = getScopedStorageKey(activeUserId)
  if (!storageKey) return

  try {
    const current = getRecentAnalyses()
    const updated = current.filter((a) => a.id !== id)
    localStorage.setItem(storageKey, JSON.stringify(updated))
  } catch {
    // Graceful fallback
  }
}
