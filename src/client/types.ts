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
    | 'title'
    | 'url'
    | 'faviconUrl'
    | 'loading'
    | 'canGoBack'
    | 'canGoForward'
    | 'started'
    | 'error'
    | 'viewportPresetId'
  >
>

/** Locale lookup supplied by DSH's `ctx.locale.bind(namespace)`. */
export type Translator = (key: string, vars?: Record<string, string | number>) => string

/** Payload of the webview `found-in-page` DOM event. */
export interface FoundInPageResult {
  requestId: number
  activeMatchOrdinal: number
  matches: number
  finalUpdate?: boolean
  selectionArea?: { x: number; y: number; width: number; height: number }
}

/** Payload fields used from the webview `context-menu` DOM event. */
export interface WebviewContextMenuData {
  x: number
  y: number
  linkURL: string
  linkText: string
  pageURL: string
  frameURL: string
  srcURL: string
  mediaType: string
  selectionText: string
  isEditable: boolean
  hasImageContents: boolean
}

/** A context-menu request with coordinates translated to the host page. */
export interface BrowserContextMenuRequest extends WebviewContextMenuData {
  clientX: number
  clientY: number
}

/** Bounding rectangle in CSS pixels relative to the guest viewport. */
export interface CaptureRect {
  x: number
  y: number
  width: number
  height: number
}

/** A PNG data URL plus its intrinsic bitmap dimensions. */
export interface CapturedScreenshot {
  dataUrl: string
  width: number
  height: number
}

/** The DSH composer surface a session-scope slot receives. */
export interface DshInputActions {
  captureInsertion: () => unknown
  insertText: (text: string, span: unknown) => boolean
  addAttachments?: (ids: readonly unknown[]) => boolean
}

/** Result of trying to place generated text where the agent can receive it. */
export type DeliverResult = 'inserted' | 'copied' | 'failed'

export type SaveImageMode = 'download' | 'saveAs'

/** Result of handing a composed PNG to the DSH file-action service. */
export interface SaveImageResult {
  ok: boolean
  status: 'cancelled' | 'requested' | 'saved' | 'failed'
  path?: string
  error?: string
}

/** Per-page operations the multi-tab toolbar uses. */
export interface LeasedWebviewController {
  navigate: (url: string) => void
  goBack: () => void
  goForward: () => void
  reload: () => void
  stop: () => void
  findInPage: (
    text: string,
    options?: { forward?: boolean; findNext?: boolean },
  ) => void
  stopFindInPage: (action?: 'clearSelection' | 'keepSelection' | 'activateSelection') => void
  onFoundInPage: (listener: (result: FoundInPageResult) => void) => () => void
  editCommand: (command: 'copy' | 'cut' | 'paste' | 'selectAll') => void
  executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>
  captureScreenshot: (rect?: CaptureRect) => Promise<CapturedScreenshot | null>
}
