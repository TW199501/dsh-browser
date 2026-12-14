import type { BrowserGrabPayload } from '../shared/browser-grab-types'
import { clampGrabPayload } from '../main/browser/browser-grab-payload'

export { buildGuestOverlayScript } from '../main/browser/grab-guest-script'

export type GrabSelectionOutcome =
  | { kind: 'selected'; payload: BrowserGrabPayload }
  | { kind: 'cancelled' }
  | { kind: 'invalid' }

/** Interpret the value returned by the guest's await-click script. */
export function parseGrabSelection(raw: unknown): GrabSelectionOutcome {
  if (raw === null || typeof raw !== 'object') return { kind: 'invalid' }
  const record = raw as Record<string, unknown>
  if (record.__orcaCancelled === true) return { kind: 'cancelled' }
  const source = record.__orcaContextMenu === true ? record.payload : raw
  const payload = clampGrabPayload(source)
  if (payload === null) return { kind: 'invalid' }
  return { kind: 'selected', payload }
}

/** Original Grab action-sheet text format (port of formatGrabPayloadAsText). */
export function formatGrabPayloadAsText(payload: BrowserGrabPayload): string {
  const lines: string[] = []
  lines.push(`Attached browser context from ${payload.page.sanitizedUrl}`)
  lines.push('')
  lines.push('Selected element:')
  lines.push(payload.target.tagName)
  if (payload.target.accessibility.accessibleName) {
    lines.push(`Accessible name: "${payload.target.accessibility.accessibleName}"`)
  }
  if (payload.target.accessibility.role) {
    lines.push(`Role: ${payload.target.accessibility.role}`)
  }
  lines.push(`Selector: ${payload.target.selector}`)
  if (payload.target.sourceFile) {
    lines.push(`Source: ${payload.target.sourceFile}`)
  }
  if (payload.target.reactComponents) {
    lines.push(`React: ${payload.target.reactComponents}`)
  }
  const { rectViewport } = payload.target
  lines.push(`Dimensions: ${Math.round(rectViewport.width)}x${Math.round(rectViewport.height)}`)
  lines.push('')
  if (payload.target.textSnippet) {
    lines.push('Text content:')
    lines.push(payload.target.textSnippet)
    lines.push('')
  }
  if (payload.nearbyText.length > 0) {
    lines.push('Nearby context:')
    for (const text of payload.nearbyText) lines.push(`- ${text}`)
    lines.push('')
  }
  const styles = payload.target.computedStyles
  const styleLines: string[] = []
  if (styles.display && styles.display !== 'inline') styleLines.push(`display: ${styles.display}`)
  if (styles.position && styles.position !== 'static') {
    styleLines.push(`position: ${styles.position}`)
  }
  if (styles.fontSize) styleLines.push(`font-size: ${styles.fontSize}`)
  if (styles.color) styleLines.push(`color: ${styles.color}`)
  if (styles.backgroundColor && styles.backgroundColor !== 'rgba(0, 0, 0, 0)') {
    styleLines.push(`background: ${styles.backgroundColor}`)
  }
  if (styleLines.length > 0) {
    lines.push('Computed styles:')
    for (const line of styleLines) lines.push(`  ${line}`)
    lines.push('')
  }
  if (payload.target.htmlSnippet) {
    lines.push('HTML:')
    lines.push(payload.target.htmlSnippet)
    lines.push('')
  }
  if (payload.ancestorPath.length > 0) {
    lines.push(`Ancestor path: ${payload.ancestorPath.join(' > ')}`)
  }
  if (payload.target.fullPath) lines.push(`Full DOM path: ${payload.target.fullPath}`)
  return lines.join('\n').trimEnd()
}

export function formatMarkupAsText(args: {
  pageUrl: string
  width: number
  height: number
}): string {
  const heading = args.pageUrl ? `Screenshot markup from ${args.pageUrl}` : 'Screenshot markup'
  return `${heading}\n\nImage: browser-markup.png (${args.width}x${args.height})`
}
