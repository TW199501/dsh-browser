import type { BrowserPageAnnotation } from '../shared/browser-grab-types'
import { GRAB_BUDGET } from '../shared/browser-grab-types'
import type { BrowserHistoryEntry } from '../shared/browser-workspace-types'
import { MAX_BROWSER_HISTORY_ENTRIES } from '../shared/workspace-session-browser-history'
import {
  annotationUrlKey,
  sanitizeAnnotationsByUrl,
} from './annotation-store'
import { sanitizeHistoryEntries } from './history'

export const BROWSER_BACKUP_FORMAT = 'tw-dsh-browser-backup'
export const BROWSER_BACKUP_VERSION = 1
const MAX_BACKUP_JSON_LENGTH = 5_000_000

export interface BrowserDataBackup {
  format: typeof BROWSER_BACKUP_FORMAT
  version: typeof BROWSER_BACKUP_VERSION
  exportedAt: string
  annotations: Record<string, BrowserPageAnnotation[]>
  history: BrowserHistoryEntry[]
}

export type BrowserBackupParseResult =
  | { ok: true; backup: BrowserDataBackup }
  | { ok: false; error: 'invalid' | 'unsupported' }

export interface BrowserBackupInput {
  annotations: Record<string, BrowserPageAnnotation[]>
  history: readonly BrowserHistoryEntry[]
}

export interface BrowserBackupMergeResult {
  annotations: Record<string, BrowserPageAnnotation[]>
  history: BrowserHistoryEntry[]
  importedAnnotations: number
  importedHistory: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function buildBrowserBackup(
  input: BrowserBackupInput,
  now: Date = new Date(),
): BrowserDataBackup {
  return {
    format: BROWSER_BACKUP_FORMAT,
    version: BROWSER_BACKUP_VERSION,
    exportedAt: now.toISOString(),
    annotations: sanitizeAnnotationsByUrl(input.annotations),
    history: sanitizeHistoryEntries(input.history),
  }
}

export function serializeBrowserBackup(input: BrowserBackupInput): string {
  return JSON.stringify(buildBrowserBackup(input), null, 2)
}

export function parseBrowserBackup(raw: string): BrowserBackupParseResult {
  if (raw.length === 0 || raw.length > MAX_BACKUP_JSON_LENGTH) {
    return { ok: false, error: 'invalid' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'invalid' }
  }
  if (!isRecord(parsed) || parsed.format !== BROWSER_BACKUP_FORMAT) {
    return { ok: false, error: 'invalid' }
  }
  if (parsed.version !== BROWSER_BACKUP_VERSION) {
    return { ok: false, error: 'unsupported' }
  }
  if (!isRecord(parsed.annotations) || !Array.isArray(parsed.history)) {
    return { ok: false, error: 'invalid' }
  }
  return {
    ok: true,
    backup: {
      format: BROWSER_BACKUP_FORMAT,
      version: BROWSER_BACKUP_VERSION,
      exportedAt:
        typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date(0).toISOString(),
      annotations: sanitizeAnnotationsByUrl(parsed.annotations),
      history: sanitizeHistoryEntries(parsed.history),
    },
  }
}

function mergedAnnotationCount(
  current: readonly BrowserPageAnnotation[],
  incoming: readonly BrowserPageAnnotation[],
): number {
  if (incoming.length === 0) return 0
  const combined = new Map(current.map((annotation) => [annotation.id, annotation]))
  for (const annotation of incoming) combined.set(annotation.id, annotation)
  const kept = [...combined.values()].slice(0, GRAB_BUDGET.annotationsMaxPerPage)
  const keptIds = new Set(kept.map((annotation) => annotation.id))
  return incoming.filter((annotation) => keptIds.has(annotation.id)).length
}

/** Merge backup data into the current state without throwing away local entries. */
export function mergeBrowserBackup(
  current: BrowserBackupInput,
  backup: BrowserDataBackup,
): BrowserBackupMergeResult {
  const annotations = sanitizeAnnotationsByUrl(current.annotations)
  let importedAnnotations = 0
  for (const [rawUrl, incoming] of Object.entries(backup.annotations)) {
    const key = annotationUrlKey(rawUrl)
    if (key === '' || incoming.length === 0) continue
    const existing = annotations[key] ?? []
    importedAnnotations += mergedAnnotationCount(existing, incoming)
    const combined = new Map(existing.map((annotation) => [annotation.id, annotation]))
    for (const annotation of incoming) combined.set(annotation.id, annotation)
    annotations[key] = [...combined.values()].slice(0, GRAB_BUDGET.annotationsMaxPerPage)
  }

  const byUrl = new Map<string, BrowserHistoryEntry>()
  for (const entry of sanitizeHistoryEntries(current.history)) {
    byUrl.set(entry.normalizedUrl, entry)
  }
  let importedHistory = 0
  for (const entry of backup.history) {
    const existing = byUrl.get(entry.normalizedUrl)
    importedHistory += 1
    if (existing === undefined) {
      byUrl.set(entry.normalizedUrl, entry)
      continue
    }
    const newer = entry.lastVisitedAt > existing.lastVisitedAt ? entry : existing
    byUrl.set(entry.normalizedUrl, {
      ...newer,
      visitCount: Math.max(existing.visitCount, entry.visitCount),
    })
  }
  const history = [...byUrl.values()]
    .sort((a, b) => b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, MAX_BROWSER_HISTORY_ENTRIES)

  return {
    annotations,
    history,
    importedAnnotations,
    importedHistory,
  }
}
