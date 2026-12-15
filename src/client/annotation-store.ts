import type {
  BrowserAnnotationIntent,
  BrowserAnnotationPriority,
  BrowserGrabPayload,
  BrowserPageAnnotation,
} from '../shared/browser-grab-types'
import { GRAB_BUDGET } from '../shared/browser-grab-types'
import { clampGrabPayload } from '../main/browser/browser-grab-payload'

export const ANNOTATIONS_STORAGE_KEY = 'tw-dsh-browser:annotations:v1'

const INTENTS: readonly BrowserAnnotationIntent[] = ['fix', 'change', 'question', 'approve']
const PRIORITIES: readonly BrowserAnnotationPriority[] = ['blocking', 'important', 'suggestion']

/**
 * Persistence key for a page. Query and fragment are dropped like the original
 * annotation URL sanitizer, so tokens in URLs never reach localStorage.
 */
export function annotationUrlKey(rawUrl: string): string {
  if (!rawUrl) return ''
  try {
    const url = new URL(rawUrl)
    if (url.protocol === 'about:') return ''
    if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'file:') return ''
    url.username = ''
    url.password = ''
    url.search = ''
    url.hash = ''
    return url.toString()
  } catch {
    return ''
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function coerceAnnotation(value: unknown): BrowserPageAnnotation | null {
  if (!isRecord(value)) return null
  if (typeof value.id !== 'string' || value.id === '') return null
  if (typeof value.comment !== 'string') return null
  if (!isRecord(value.payload)) return null
  const rawPayload = { ...value.payload, screenshot: null } as unknown as BrowserGrabPayload
  const payload = clampGrabPayload(rawPayload)
  if (payload === null) return null
  return {
    id: value.id,
    browserPageId: typeof value.browserPageId === 'string' ? value.browserPageId : '',
    comment: value.comment.slice(0, GRAB_BUDGET.annotationCommentMaxLength),
    intent: INTENTS.includes(value.intent as BrowserAnnotationIntent)
      ? (value.intent as BrowserAnnotationIntent)
      : 'change',
    priority: PRIORITIES.includes(value.priority as BrowserAnnotationPriority)
      ? (value.priority as BrowserAnnotationPriority)
      : 'important',
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date(0).toISOString(),
    payload: { ...payload, screenshot: null },
  }
}

/** Validate an unknown URL-indexed annotation map (from storage or backup). */
export function sanitizeAnnotationsByUrl(parsed: unknown): Record<string, BrowserPageAnnotation[]> {
  if (!isRecord(parsed)) return {}
  const result: Record<string, BrowserPageAnnotation[]> = {}
  for (const [url, list] of Object.entries(parsed)) {
    const key = annotationUrlKey(url)
    if (key === '' || !Array.isArray(list)) continue
    const annotations: BrowserPageAnnotation[] = []
    const ids = new Set<string>()
    for (const value of list) {
      const annotation = coerceAnnotation(value)
      if (annotation === null || ids.has(annotation.id)) continue
      ids.add(annotation.id)
      annotations.push(annotation)
      if (annotations.length >= GRAB_BUDGET.annotationsMaxPerPage) break
    }
    if (annotations.length > 0) result[key] = annotations
  }
  return result
}

/** Read the URL-indexed annotations, ignoring malformed or tampered entries. */
export function loadAnnotationsByUrl(): Record<string, BrowserPageAnnotation[]> {
  try {
    const raw = localStorage.getItem(ANNOTATIONS_STORAGE_KEY)
    if (raw === null) return {}
    return sanitizeAnnotationsByUrl(JSON.parse(raw))
  } catch (error) {
    console.warn('tw-dsh-browser: could not load saved annotations', error)
    return {}
  }
}

export function saveAnnotationsByUrl(
  annotationsByUrl: Record<string, BrowserPageAnnotation[]>,
): boolean {
  try {
    const compact: Record<string, BrowserPageAnnotation[]> = {}
    for (const [url, annotations] of Object.entries(annotationsByUrl)) {
      const key = annotationUrlKey(url)
      if (key !== '' && annotations.length > 0) {
        compact[key] = annotations.slice(0, GRAB_BUDGET.annotationsMaxPerPage)
      }
    }
    localStorage.setItem(ANNOTATIONS_STORAGE_KEY, JSON.stringify(compact))
    return true
  } catch (error) {
    console.warn('tw-dsh-browser: could not save annotations', error)
    return false
  }
}
