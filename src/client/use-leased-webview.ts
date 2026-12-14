import { useEffect, useRef } from 'react'
import type { DesktopBrowserBridge } from './bridge'
import type {
  BrowserContextMenuRequest,
  BrowserPagePatch,
  CaptureRect,
  CapturedScreenshot,
  FoundInPageResult,
  LeasedWebviewController,
  Translator,
  WebviewContextMenuData,
} from './types'
import { pickDisplayableFaviconUrl } from '../renderer/components/browser-pane/describe-page/browser-favicon-url'

interface LeasedWebviewElement extends HTMLElement {
  loadURL(url: string): Promise<void> | void
  getURL(): string
  getTitle(): string
  canGoBack(): boolean
  canGoForward(): boolean
  isLoading(): boolean
  reload(): void
  goBack(): void
  goForward(): void
  stop?: () => void
  clearHistory?: () => void
  findInPage?: (text: string, options?: { forward?: boolean; findNext?: boolean }) => number | void
  stopFindInPage?: (action?: 'clearSelection' | 'keepSelection' | 'activateSelection') => void
  copy?: () => void
  cut?: () => void
  paste?: () => void
  selectAll?: () => void
  executeJavaScript?: (code: string, userGesture?: boolean) => Promise<unknown>
  capturePage?: (rect?: CaptureRect) => Promise<NativeImageLike>
}

interface NativeImageLike {
  isEmpty?: () => boolean
  getSize: () => { width: number; height: number }
  crop: (rect: { x: number; y: number; width: number; height: number }) => NativeImageLike
  toDataURL: () => string
}

interface UseLeasedWebviewOptions {
  bridge: DesktopBrowserBridge | undefined
  workspaceKey: string
  /** URL to load after the bootstrap guest is ready; empty for a new tab. */
  initialUrl: string
  t: Translator
  onPatch: (patch: BrowserPagePatch) => void
  /** DSH main approved an HTTP(S) popup from this guest; open it as a new Orca tab. */
  onOpenRequested: (url: string) => void
  /** A right-click request from the guest, with host-page client coordinates. */
  onContextMenu?: (request: BrowserContextMenuRequest) => void
}

function errorText(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

function isAborted(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ERR_ABORTED'
  )
}

/**
 * Own one leased Electron <webview> per Orca tab.
 *
 * The webview is kept in the DOM while its tab is inactive so history and page
 * state survive tab switching. The lease is released on unmount.
 */
export function useLeasedWebview(options: UseLeasedWebviewOptions): {
  containerRef: React.RefObject<HTMLDivElement | null>
  controller: LeasedWebviewController
} {
  const optionsRef = useRef(options)
  optionsRef.current = options

  const containerRef = useRef<HTMLDivElement | null>(null)
  const webviewRef = useRef<LeasedWebviewElement | null>(null)
  const readyRef = useRef(false)
  const pendingRef = useRef<string | null>(options.initialUrl || null)
  const aliveRef = useRef(true)
  const findListenersRef = useRef(new Set<(result: FoundInPageResult) => void>())

  const patch = (next: BrowserPagePatch): void => {
    if (!aliveRef.current) return
    optionsRef.current.onPatch(next)
  }

  const syncFromGuest = (): void => {
    const el = webviewRef.current
    if (el === null) return
    const t = optionsRef.current.t
    let rawUrl = ''
    let title = ''
    let canGoBack = false
    let canGoForward = false
    let loading = false
    try {
      rawUrl = el.getURL() || ''
      title = el.getTitle() || ''
      canGoBack = el.canGoBack()
      canGoForward = el.canGoForward()
      loading = el.isLoading()
    } catch (error) {
      patch({ loading: false, error: t('error.command', { message: errorText(error) }) })
      return
    }
    const next: BrowserPagePatch = { loading, canGoBack, canGoForward }
    let parsed: URL | null = null
    try {
      parsed = new URL(rawUrl)
    } catch {
      parsed = null
    }
    if (parsed !== null && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      next.url = parsed.href
      const hostname = parsed.hostname || parsed.host
      const nextTitle = title.trim() || hostname
      if (nextTitle !== '') next.title = nextTitle
    }
    patch(next)
  }

  const loadPending = (): void => {
    const el = webviewRef.current
    const target = pendingRef.current
    if (!aliveRef.current || !readyRef.current || el === null || target === null) return
    pendingRef.current = null
    const t = optionsRef.current.t
    patch({ loading: true, error: null })
    try {
      const loading = el.loadURL(target)
      if (loading !== undefined) {
        loading.catch((error: unknown) => {
          if (!aliveRef.current || isAborted(error)) return
          patch({ loading: false, error: t('error.command', { message: errorText(error) }) })
        })
      }
    } catch (error) {
      patch({ loading: false, error: t('error.command', { message: errorText(error) }) })
    }
  }

  const navigate = (url: string): void => {
    if (!aliveRef.current) return
    pendingRef.current = url
    let hostname = ''
    try {
      hostname = new URL(url).hostname
    } catch {
      hostname = ''
    }
    patch({
      url,
      started: true,
      loading: true,
      error: null,
      ...(hostname === '' ? {} : { title: hostname }),
    })
    if (readyRef.current) loadPending()
  }

  const runGuestCommand = (name: 'goBack' | 'goForward' | 'reload' | 'stop'): void => {
    const el = webviewRef.current
    if (el === null) return
    try {
      if (name === 'stop') {
        if (typeof el.stop === 'function') el.stop()
      } else if (name === 'reload') {
        el.reload()
      } else if (name === 'goBack') {
        el.goBack()
      } else {
        el.goForward()
      }
      syncFromGuest()
    } catch (error) {
      patch({ error: optionsRef.current.t('error.command', { message: errorText(error) }) })
    }
  }

  const findInPage = (
    text: string,
    options?: { forward?: boolean; findNext?: boolean },
  ): void => {
    const el = webviewRef.current
    if (el === null || typeof el.findInPage !== 'function') return
    try {
      el.findInPage(text, options)
    } catch {
      // The guest may be mid-teardown during a tab close or navigation.
    }
  }

  const stopFindInPage = (
    action: 'clearSelection' | 'keepSelection' | 'activateSelection' = 'clearSelection',
  ): void => {
    const el = webviewRef.current
    if (el === null || typeof el.stopFindInPage !== 'function') return
    try {
      el.stopFindInPage(action)
    } catch {
      // Same teardown race as findInPage.
    }
  }

  const onFoundInPage = (listener: (result: FoundInPageResult) => void): (() => void) => {
    findListenersRef.current.add(listener)
    return () => {
      findListenersRef.current.delete(listener)
    }
  }

  const editCommand = (command: 'copy' | 'cut' | 'paste' | 'selectAll'): void => {
    const el = webviewRef.current
    if (el === null) return
    const method = el[command]
    if (typeof method !== 'function') return
    try {
      method.call(el)
    } catch (error) {
      patch({ error: optionsRef.current.t('error.command', { message: errorText(error) }) })
    }
  }

  const executeJavaScript = async <T = unknown>(
    code: string,
    userGesture = false,
  ): Promise<T> => {
    const el = webviewRef.current
    if (el === null || typeof el.executeJavaScript !== 'function') {
      throw new Error('the webview is not ready')
    }
    return (await el.executeJavaScript(code, userGesture)) as T
  }

  const captureScreenshot = async (rect?: CaptureRect): Promise<CapturedScreenshot | null> => {
    const el = webviewRef.current
    if (el === null || typeof el.capturePage !== 'function') return null
    try {
      let image: NativeImageLike = await el.capturePage()
      if (image.isEmpty?.() === true) return null
      if (rect !== undefined) {
        let viewportCssWidth = 0
        try {
          viewportCssWidth = Number(await el.executeJavaScript?.('window.innerWidth')) || 0
        } catch {
          viewportCssWidth = 0
        }
        const bitmapWidth = image.getSize().width
        if (viewportCssWidth <= 0 || bitmapWidth <= 0) return null
        const scale = bitmapWidth / viewportCssWidth
        const size = image.getSize()
        const x = Math.min(Math.max(0, Math.round(rect.x * scale)), size.width)
        const y = Math.min(Math.max(0, Math.round(rect.y * scale)), size.height)
        const width = Math.min(size.width - x, Math.round(rect.width * scale))
        const height = Math.min(size.height - y, Math.round(rect.height * scale))
        if (width <= 0 || height <= 0) return null
        image = image.crop({ x, y, width, height })
      }
      const size = image.getSize()
      if (size.width <= 0 || size.height <= 0) return null
      const dataUrl = image.toDataURL()
      if (!dataUrl.startsWith('data:image/png;base64,')) return null
      return { dataUrl, width: size.width, height: size.height }
    } catch (error) {
      console.warn('tw-dsh-browser: screenshot capture failed', error)
      return null
    }
  }

  const commandsRef = useRef<LeasedWebviewController | null>(null)
  commandsRef.current = {
    navigate,
    goBack: () => runGuestCommand('goBack'),
    goForward: () => runGuestCommand('goForward'),
    reload: () => runGuestCommand('reload'),
    stop: () => runGuestCommand('stop'),
    findInPage,
    stopFindInPage,
    onFoundInPage,
    editCommand,
    executeJavaScript,
    captureScreenshot,
  }
  const controllerRef = useRef<LeasedWebviewController | null>(null)
  if (controllerRef.current === null) {
    controllerRef.current = {
      navigate: (url) => commandsRef.current?.navigate(url),
      goBack: () => commandsRef.current?.goBack(),
      goForward: () => commandsRef.current?.goForward(),
      reload: () => commandsRef.current?.reload(),
      stop: () => commandsRef.current?.stop(),
      findInPage: (text, findOptions) => commandsRef.current?.findInPage(text, findOptions),
      stopFindInPage: (action) => commandsRef.current?.stopFindInPage(action),
      onFoundInPage: (listener) => commandsRef.current?.onFoundInPage(listener) ?? (() => {}),
      editCommand: (command) => commandsRef.current?.editCommand(command),
      executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) =>
        commandsRef.current?.executeJavaScript<T>(code, userGesture) as Promise<T>,
      captureScreenshot: (rect) =>
        commandsRef.current?.captureScreenshot(rect) as Promise<CapturedScreenshot | null>,
    }
  }

  const { bridge, workspaceKey } = options
  useEffect(() => {
    aliveRef.current = true
    if (bridge === undefined) {
      return () => {
        aliveRef.current = false
      }
    }

    let closed = false
    let lease: string | undefined
    let unsubOpen: (() => void) | undefined
    let el: LeasedWebviewElement | undefined
    const abort = new AbortController()
    const listen = { signal: abort.signal }
    let clearedInitialHistory = false

    void (async () => {
      let stage: 'acquire' | 'attach' = 'acquire'
      try {
        const reservation = await bridge.acquire(workspaceKey)
        if (closed) {
          await bridge.release(reservation.lease).catch(() => {})
          return
        }
        lease = reservation.lease
        stage = 'attach'
        el = document.createElement('webview') as LeasedWebviewElement
        el.className = 'twdb-webview'
        el.setAttribute('partition', reservation.partition)
        el.setAttribute('allowpopups', '')
        el.setAttribute('src', 'about:blank#' + reservation.lease)
        el.setAttribute('aria-label', optionsRef.current.t('webview.label'))
        // The host page may not ship Tailwind's preflight, so the guest's box is
        // sized inline. DSH main replaces all other webPreferences when it
        // approves the lease through will-attach-webview.
        el.style.display = 'flex'
        el.style.flex = '1 1 auto'
        el.style.width = '100%'
        el.style.height = '100%'
        el.style.minWidth = '0'
        el.style.minHeight = '0'
        el.style.border = '0'
        el.style.background = 'var(--dsw-alias-bg-base)'

        el.addEventListener('dom-ready', () => {
          if (closed) return
          readyRef.current = true
          if (pendingRef.current !== null) loadPending()
          syncFromGuest()
        }, listen)
        el.addEventListener('did-start-navigation', (event) => {
          if (closed || (event as { isMainFrame?: boolean }).isMainFrame === false) return
          patch({ loading: true, error: null })
        }, listen)
        el.addEventListener('did-start-loading', () => {
          if (!closed) syncFromGuest()
        }, listen)
        el.addEventListener('did-stop-loading', () => {
          if (!closed) syncFromGuest()
        }, listen)
        el.addEventListener('did-navigate', () => {
          if (closed) return
          // Drop the synthetic about:blank#<lease> bootstrap entry after the
          // first real document commits, so Back does not land on a blank
          // guest with stale chrome state.
          if (!clearedInitialHistory) {
            const landedUrl = el?.getURL() ?? ''
            if (/^https?:\/\//.test(landedUrl)) {
              clearedInitialHistory = true
              try {
                el?.clearHistory?.()
              } catch {
                // Best-effort only; navigation still works without it.
              }
            }
          }
          syncFromGuest()
        }, listen)
        el.addEventListener('did-navigate-in-page', (event) => {
          if (closed || (event as { isMainFrame?: boolean }).isMainFrame === false) return
          syncFromGuest()
        }, listen)
        el.addEventListener('page-title-updated', () => {
          if (!closed) syncFromGuest()
        }, listen)
        el.addEventListener('did-fail-load', (event) => {
          if (closed) return
          const failure = event as Event & {
            isMainFrame?: boolean
            errorCode?: number
            errorDescription?: string
          }
          if (failure.isMainFrame === false || failure.errorCode === -3) return
          patch({
            loading: false,
            error: optionsRef.current.t('error.load', {
              code: String(failure.errorCode ?? ''),
              description: failure.errorDescription ?? '',
            }),
          })
        }, listen)
        el.addEventListener('page-favicon-updated', (event) => {
          if (closed) return
          const favicons = (event as Event & { favicons?: readonly string[] }).favicons
          const faviconUrl = pickDisplayableFaviconUrl(favicons)
          if (faviconUrl !== null) patch({ faviconUrl })
        }, listen)
        el.addEventListener('found-in-page', (event) => {
          if (closed) return
          const result = (event as Event & { result?: FoundInPageResult }).result
          if (result === undefined) return
          for (const listener of [...findListenersRef.current]) {
            try {
              listener(result)
            } catch (error) {
              console.error('tw-dsh-browser: found-in-page listener failed', error)
            }
          }
        }, listen)
        el.addEventListener('context-menu', (event) => {
          if (closed) return
          const raw = (event as Event & { params?: Partial<WebviewContextMenuData> }).params ?? {
            x: 0,
            y: 0,
          }
          let clientX = raw.x ?? 0
          let clientY = raw.y ?? 0
          try {
            const rect = el?.getBoundingClientRect()
            if (rect !== undefined && el !== undefined) {
              const sx = el.offsetWidth > 0 ? rect.width / el.offsetWidth : 1
              const sy = el.offsetHeight > 0 ? rect.height / el.offsetHeight : 1
              clientX = rect.left + (raw.x ?? 0) * sx
              clientY = rect.top + (raw.y ?? 0) * sy
            }
          } catch {
            // Fall back to guest coordinates if the host rect is unavailable.
          }
          optionsRef.current.onContextMenu?.({
            x: raw.x ?? 0,
            y: raw.y ?? 0,
            linkURL: raw.linkURL ?? '',
            linkText: raw.linkText ?? '',
            pageURL: raw.pageURL ?? '',
            frameURL: raw.frameURL ?? '',
            srcURL: raw.srcURL ?? '',
            mediaType: raw.mediaType ?? 'none',
            selectionText: raw.selectionText ?? '',
            isEditable: raw.isEditable ?? false,
            hasImageContents: raw.hasImageContents ?? false,
            clientX,
            clientY,
          })
        }, listen)
        for (const name of ['render-process-gone', 'destroyed']) {
          el.addEventListener(name, () => {
            if (!closed) {
              patch({ loading: false, error: optionsRef.current.t('error.process') })
            }
          }, listen)
        }

        const container = containerRef.current
        if (container === null) throw new Error('browser viewport is not mounted')
        webviewRef.current = el
        container.appendChild(el)
        unsubOpen = bridge.onOpenRequested(reservation.lease, (url) => {
          if (!closed) optionsRef.current.onOpenRequested(url)
        })
        if (readyRef.current) loadPending()
      } catch (error) {
        if (closed) return
        abort.abort()
        if (el !== undefined) {
          webviewRef.current = null
          readyRef.current = false
          el.remove()
          el = undefined
        }
        patch({
          loading: false,
          error: optionsRef.current.t(stage === 'acquire' ? 'error.acquire' : 'error.attach', {
            message: errorText(error),
          }),
        })
        if (lease !== undefined) {
          const failedLease = lease
          lease = undefined
          bridge.release(failedLease).catch((error: unknown) => {
            console.error('tw-dsh-browser: failed to release lease after attach failure', error)
          })
        }
      }
    })()

    return () => {
      closed = true
      aliveRef.current = false
      abort.abort()
      if (unsubOpen !== undefined) {
        try {
          unsubOpen()
        } catch {
          // DSH may already have dropped the subscription with the guest.
        }
      }
      webviewRef.current = null
      readyRef.current = false
      if (el !== undefined) el.remove()
      if (lease !== undefined) {
        bridge.release(lease).catch((error: unknown) => {
          console.error('tw-dsh-browser: lease release failed', error)
        })
      }
    }
  }, [bridge, workspaceKey])

  return { containerRef, controller: controllerRef.current }
}
