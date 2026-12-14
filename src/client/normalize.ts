import {
  ORCA_BROWSER_BLANK_URL
} from '../shared/constants'
import { normalizeBrowserNavigationUrl } from '../shared/browser-url'

export type AddressInputResult =
  | { readonly ok: true; readonly url: string }
  | {
      readonly ok: false
      readonly errorKey: 'error.empty' | 'error.invalid' | 'error.protocol' | 'error.credentials'
    }

/**
 * Turn the omnibox text into a URL DSH's allowedNavigation will accept.
 * Bare queries use the shared search fallback; file and data addresses are not
 * allowed because DSH's leased webview only permits HTTP(S) navigation.
 */
export function resolveAddressInput(raw: string): AddressInputResult {
  const text = raw.trim()
  if (text === '') return { ok: false, errorKey: 'error.empty' }
  const normalized = normalizeBrowserNavigationUrl(text, 'google')
  if (normalized === null || normalized === ORCA_BROWSER_BLANK_URL) {
    return { ok: false, errorKey: 'error.invalid' }
  }
  let parsed: URL
  try {
    parsed = new URL(normalized)
  } catch {
    return { ok: false, errorKey: 'error.invalid' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, errorKey: 'error.protocol' }
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, errorKey: 'error.credentials' }
  }
  return { ok: true, url: normalized }
}

/** A compact tab label used before the document title arrives. */
export function hostnameForUrl(url: string): string {
  try {
    const parsed = new URL(url)
    return parsed.hostname || parsed.toString()
  } catch {
    return ''
  }
}
