import type { BrowserHistoryEntry } from '../shared/browser-workspace-types'
import {
  MAX_BROWSER_HISTORY_ENTRIES,
  normalizeBrowserHistoryUrl,
} from '../shared/workspace-session-browser-history'

/**
 * Kept under the same key as the original renderer so an existing history
 * written by the Electron plugin remains readable.
 */
export const BROWSER_HISTORY_STORAGE_KEY = 'orca-browser:history:v1'

function isHistoryEntry(value: unknown): value is BrowserHistoryEntry {
  if (value === null || typeof value !== 'object') return false
  const entry = value as Partial<BrowserHistoryEntry>
  return (
    typeof entry.url === 'string' &&
    typeof entry.normalizedUrl === 'string' &&
    typeof entry.title === 'string' &&
    typeof entry.lastVisitedAt === 'number' &&
    typeof entry.visitCount === 'number'
  )
}

/** Validate and normalize history entries from storage or a backup file. */
export function sanitizeHistoryEntries(value: unknown): BrowserHistoryEntry[] {
  if (!Array.isArray(value)) return []
  const result: BrowserHistoryEntry[] = []
  const seen = new Set<string>()
  for (const entry of value) {
    if (!isHistoryEntry(entry) || !/^https?:\/\//i.test(entry.url)) continue
    const normalizedUrl = normalizeBrowserHistoryUrl(entry.url)
    if (seen.has(normalizedUrl)) continue
    seen.add(normalizedUrl)
    const faviconUrl = entry.faviconUrl
    result.push({
      url: entry.url,
      normalizedUrl,
      title: entry.title.slice(0, 300) || entry.url,
      faviconUrl:
        typeof faviconUrl === 'string' && /^https?:\/\//i.test(faviconUrl) ? faviconUrl : null,
      lastVisitedAt: Number.isFinite(entry.lastVisitedAt) ? Math.max(0, entry.lastVisitedAt) : 0,
      visitCount: Number.isFinite(entry.visitCount)
        ? Math.max(1, Math.floor(entry.visitCount))
        : 1,
    })
  }
  return result.sort((a, b) => b.lastVisitedAt - a.lastVisitedAt).slice(0, MAX_BROWSER_HISTORY_ENTRIES)
}

export function loadBrowserHistory(): BrowserHistoryEntry[] {
  try {
    const raw = globalThis.localStorage.getItem(BROWSER_HISTORY_STORAGE_KEY)
    if (raw === null) return []
    return sanitizeHistoryEntries(JSON.parse(raw))
  } catch {
    return []
  }
}

export function saveBrowserHistory(entries: readonly BrowserHistoryEntry[]): void {
  try {
    globalThis.localStorage.setItem(
      BROWSER_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_BROWSER_HISTORY_ENTRIES)),
    )
  } catch {
    // Storage may be unavailable or full; history is only a convenience.
  }
}

/** Same dedupe/order/count rules as the original browser store. */
export function recordBrowserHistoryEntry(
  entries: readonly BrowserHistoryEntry[],
  visit: { url: string; title: string; faviconUrl?: string | null },
): BrowserHistoryEntry[] {
  if (!/^https?:\/\//i.test(visit.url)) return [...entries]
  const normalizedUrl = normalizeBrowserHistoryUrl(visit.url)
  const existing = entries.find((entry) => entry.normalizedUrl === normalizedUrl)
  const entry: BrowserHistoryEntry = {
    url: visit.url,
    normalizedUrl,
    title: visit.title || existing?.title || visit.url,
    faviconUrl: visit.faviconUrl ?? existing?.faviconUrl ?? null,
    lastVisitedAt: Date.now(),
    visitCount: (existing?.visitCount ?? 0) + 1,
  }
  return [entry, ...entries.filter((candidate) => candidate.normalizedUrl !== normalizedUrl)].slice(
    0,
    MAX_BROWSER_HISTORY_ENTRIES,
  )
}
