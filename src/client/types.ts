import type { BrowserPage } from '../shared/browser-workspace-types'

/** Client-owned page state for one internal Orca browser tab. */
export interface BrowserPageState extends BrowserPage {
  /** Whether a user-visible navigation was requested; false shows the new-tab screen. */
  started: boolean
  /** Localized load/command error shown in the chrome. */
  error: string | null
}

/** A partial update produced by the leased webview or the address bar. */
export type BrowserPagePatch = Partial<
  Pick<
    BrowserPageState,
    'title' | 'url' | 'faviconUrl' | 'loading' | 'canGoBack' | 'canGoForward' | 'started' | 'error'
  >
>

/** Locale lookup supplied by DSH's `ctx.locale.bind(namespace)`. */
export type Translator = (key: string, vars?: Record<string, string | number>) => string

/** Per-page operations the multi-tab toolbar uses. */
export interface LeasedWebviewController {
  navigate: (url: string) => void
  goBack: () => void
  goForward: () => void
  reload: () => void
  stop: () => void
}
