/**
 * Phase 0 Client half: a leased Electron <webview> inside a right-Sidebar tab.
 *
 * This module deliberately uses the DSH client module-loader format and no
 * build step, so the bundle can be installed directly from a local checkout.
 */
window.__ModuleLoader__.load({
  id: '@tw199501/dsh-browser',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React

    const NS = 'twDshBrowser'
    const TAB_ID = '@tw199501/dsh-browser'
    const TAB_KIND = 'orca-browser'
    // DSH Desktop treats the workspace string as the storage account for a
    // process-local partition. This spike uses one stable account of its own;
    // it is not persisted across DSH restarts.
    const WORKSPACE_KEY = '@tw199501/dsh-browser:default'
    const START_URL = 'https://example.com/'

    const zh = {
      'tab.title': 'Orca 瀏覽器',
      'guide.title': 'Orca 瀏覽器',
      'guide.description': '使用 DSH Desktop webview lease 開啟瀏覽器分頁',
      'address.placeholder': '輸入 HTTP(S) 位址',
      'address.label': '網址',
      'go': '前往',
      'back': '上一頁',
      'forward': '下一頁',
      'reload': '重新載入',
      'webview.label': 'Orca 瀏覽器頁面',
      'phase.label': 'Phase 0 · lease webview',
      'status.acquiring': '正在向 DSH Desktop 取得 webview lease…',
      'status.attaching': 'webview 已附加，等待頁面就緒…',
      'status.loading': '正在載入頁面…',
      'status.ready': 'webview 已附加並可導航',
      'status.unavailable': '這個分頁需要 DSH Desktop',
      'status.unavailable.detail': '目前的 DSH 環境沒有提供 dshDesktop browser bridge，因此無法使用 Electron webview。',
      'status.acquire.failed': '取得 webview lease 失敗：{message}',
      'status.attach.failed': '附加 webview 失敗：{message}',
      'error.empty': '請輸入網址。',
      'error.invalid': '這個網址無效。',
      'error.protocol': '只支援 HTTP 與 HTTPS 網址。',
      'error.credentials': '網址不能包含使用者名稱或密碼。',
      'error.load': '頁面載入失敗（{code}）：{description}',
      'error.command': '瀏覽器操作失敗：{message}',
      'error.process': 'webview 的頁面程序已結束。',
    }

    const en = {
      'tab.title': 'Orca browser',
      'guide.title': 'Orca browser',
      'guide.description': 'Open a browser tab backed by a DSH Desktop webview lease',
      'address.placeholder': 'Enter an HTTP(S) address',
      'address.label': 'Address',
      'go': 'Go',
      'back': 'Back',
      'forward': 'Forward',
      'reload': 'Reload',
      'webview.label': 'Orca browser page',
      'phase.label': 'Phase 0 · lease webview',
      'status.acquiring': 'Acquiring a webview lease from DSH Desktop…',
      'status.attaching': 'Webview attached; waiting for page readiness…',
      'status.loading': 'Loading page…',
      'status.ready': 'Webview attached and ready to navigate',
      'status.unavailable': 'This tab needs DSH Desktop',
      'status.unavailable.detail': 'This DSH environment does not provide the dshDesktop browser bridge, so the Electron webview is unavailable.',
      'status.acquire.failed': 'Could not acquire a webview lease: {message}',
      'status.attach.failed': 'Could not attach the webview: {message}',
      'error.empty': 'Enter an address.',
      'error.invalid': 'That address is not valid.',
      'error.protocol': 'Only HTTP and HTTPS addresses are supported.',
      'error.credentials': 'Addresses cannot include a username or password.',
      'error.load': 'Page load failed ({code}): {description}',
      'error.command': 'Browser command failed: {message}',
      'error.process': 'The webview page process ended.',
    }

    const CSS = `
.twdb-root {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
  flex: 1 1 auto;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font: inherit;
}
.twdb-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 6px;
  flex: none;
  box-sizing: border-box;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.twdb-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  flex: none;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  cursor: pointer;
}
.twdb-button:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
}
.twdb-button:disabled {
  opacity: 0.4;
  cursor: default;
}
.twdb-address {
  min-width: 0;
  flex: 1 1 auto;
  height: 28px;
  box-sizing: border-box;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 6px;
  outline: none;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-layer-1);
  font: inherit;
}
.twdb-address:focus {
  border-color: var(--dsw-alias-brand-primary);
}
.twdb-address::placeholder {
  color: var(--dsw-alias-label-secondary);
}
.twdb-go {
  width: auto;
  padding: 0 8px;
}
.twdb-status {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex: none;
  padding: 4px 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  line-height: 16px;
}
.twdb-status-text {
  min-width: 0;
  flex: 1 1 auto;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.twdb-status[data-tone="error"] .twdb-status-text {
  color: var(--dsw-alias-state-error-primary);
}
.twdb-phase {
  flex: none;
  opacity: 0.75;
}
.twdb-content {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.twdb-viewport {
  display: flex;
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
}
.twdb-webview {
  display: flex;
  flex: 1 1 auto;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  border: 0;
  background: var(--dsw-alias-bg-base);
}
.twdb-error {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  padding: 24px;
  text-align: center;
  color: var(--dsw-alias-label-secondary);
}
`

    function getBridge() {
      const carrier = globalThis.dshDesktop
      if (!carrier || carrier.protocolVersion !== 1) return undefined
      return carrier.browser
    }

    function normalizeAddress(value) {
      let text = String(value ?? '').trim()
      if (text === '') return { error: 'empty' }
      if (!/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(text)) text = 'https://' + text
      let url
      try {
        url = new URL(text)
      } catch {
        return { error: 'invalid' }
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'protocol' }
      if (url.username || url.password) return { error: 'credentials' }
      return { url: url.href }
    }

    function errorText(error) {
      if (error instanceof Error && error.message) return error.message
      return String(error)
    }

    function isAborted(error) {
      return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ERR_ABORTED'
    }

    function makeBrowserBody(t) {
      return function BrowserBody() {
        const [bridge] = useState(getBridge)
        const [phase, setPhase] = useState(bridge ? 'acquiring' : 'unavailable')
        const [statusText, setStatusText] = useState(() => bridge ? t('status.acquiring') : t('status.unavailable'))
        const [tone, setTone] = useState('info')
        const [draft, setDraft] = useState(START_URL)
        const [page, setPage] = useState({
          url: '',
          title: '',
          loading: false,
          canBack: false,
          canForward: false,
        })
        const containerRef = useRef(null)
        const webviewRef = useRef(null)
        const readyRef = useRef(false)
        const pendingRef = useRef(START_URL)
        const aliveRef = useRef(true)
        const failedRef = useRef(false)

        const showError = (message) => {
          if (!aliveRef.current) return
          failedRef.current = true
          setTone('error')
          setStatusText(message)
          setPhase('error')
        }

        const syncPage = () => {
          const el = webviewRef.current
          if (!el || !aliveRef.current) return
          let url = ''
          let title = ''
          let canBack = false
          let canForward = false
          let loading = false
          try {
            url = el.getURL() || ''
            title = el.getTitle() || ''
            canBack = el.canGoBack()
            canForward = el.canGoForward()
            loading = el.isLoading()
          } catch (error) {
            showError(t('error.command', { message: errorText(error) }))
            return
          }
          setPage({ url, title, loading, canBack, canForward })
        }

        const loadPending = () => {
          const el = webviewRef.current
          const target = pendingRef.current
          if (!aliveRef.current || !readyRef.current || !el || target === null || target === undefined) return
          pendingRef.current = null
          failedRef.current = false
          setTone('info')
          setStatusText(t('status.loading'))
          setPhase('loading')
          try {
            const loading = el.loadURL(target)
            if (loading && typeof loading.catch === 'function') {
              loading.catch((error) => {
                if (!aliveRef.current || isAborted(error)) return
                showError(t('error.command', { message: errorText(error) }))
              })
            }
          } catch (error) {
            showError(t('error.command', { message: errorText(error) }))
          }
        }

        const loadAddress = (raw) => {
          const normalized = normalizeAddress(raw)
          if (normalized.error) {
            showError(t('error.' + normalized.error))
            return false
          }
          pendingRef.current = normalized.url
          if (readyRef.current && webviewRef.current) loadPending()
          return true
        }

        useEffect(() => {
          aliveRef.current = true
          failedRef.current = false
          if (!bridge) {
            return () => {
              aliveRef.current = false
            }
          }

          let closed = false
          let lease
          let unsubOpen
          let el
          const abort = new AbortController()
          const listen = { signal: abort.signal }
          let clearedInitialHistory = false
          ;(async () => {
            let stage = 'acquire'
            try {
              const reservation = await bridge.acquire(WORKSPACE_KEY)
              if (closed) {
                await bridge.release(reservation.lease).catch(() => {})
                return
              }
              lease = reservation.lease
              stage = 'attach'
              el = document.createElement('webview')
              el.className = 'twdb-webview'
              el.setAttribute('partition', reservation.partition)
              el.setAttribute('allowpopups', '')
              el.setAttribute('src', 'about:blank#' + reservation.lease)
              el.setAttribute('aria-label', t('webview.label'))
              el.addEventListener('dom-ready', () => {
                if (closed) return
                readyRef.current = true
                if (!clearedInitialHistory) {
                  clearedInitialHistory = true
                  try {
                    el.clearHistory()
                  } catch {
                    // clearHistory is best-effort on the bootstrap document.
                  }
                }
                syncPage()
                if (pendingRef.current !== null && pendingRef.current !== undefined) {
                  loadPending()
                } else {
                  setPhase('ready')
                  setTone('info')
                  setStatusText(t('status.ready'))
                }
              }, listen)
              el.addEventListener('did-start-navigation', (event) => {
                if (event.isMainFrame === false) return
                if (!closed) setPage(prev => ({ ...prev, loading: true }))
              }, listen)
              el.addEventListener('did-start-loading', () => {
                if (!closed) setPage(prev => ({ ...prev, loading: true }))
              }, listen)
              el.addEventListener('did-stop-loading', () => {
                if (closed) return
                syncPage()
                if (!failedRef.current) {
                  setPhase('ready')
                  setTone('info')
                  setStatusText(t('status.ready'))
                }
              }, listen)
              el.addEventListener('did-navigate', () => {
                if (closed) return
                syncPage()
                try {
                  const url = el.getURL()
                  if (url && url !== 'about:blank') setDraft(url)
                } catch {
                  // A destroyed guest has no readable URL.
                }
              }, listen)
              el.addEventListener('did-navigate-in-page', (event) => {
                if (!event.isMainFrame) return
                if (!closed) syncPage()
              }, listen)
              el.addEventListener('page-title-updated', () => {
                if (!closed) syncPage()
              }, listen)
              el.addEventListener('did-fail-load', (event) => {
                if (closed || event.isMainFrame === false || event.errorCode === -3) return
                showError(t('error.load', {
                  code: String(event.errorCode),
                  description: event.errorDescription || '',
                }))
              }, listen)
              for (const name of ['render-process-gone', 'destroyed']) {
                el.addEventListener(name, () => {
                  if (!closed) showError(t('error.process'))
                }, listen)
              }

              const container = containerRef.current
              if (!container) throw new Error('browser viewport is not mounted')
              webviewRef.current = el
              container.appendChild(el)
              setPhase('attaching')
              setStatusText(t('status.attaching'))
              unsubOpen = bridge.onOpenRequested(reservation.lease, (url) => {
                if (!closed) loadAddress(url)
              })
            } catch (error) {
              if (closed) return
              showError(stage === 'acquire'
                ? t('status.acquire.failed', { message: errorText(error) })
                : t('status.attach.failed', { message: errorText(error) }))
            }
          })()

          return () => {
            closed = true
            aliveRef.current = false
            abort.abort()
            if (unsubOpen) {
              try {
                unsubOpen()
              } catch {
                // The bridge may already have removed this subscription.
              }
            }
            webviewRef.current = null
            readyRef.current = false
            if (el) el.remove()
            if (lease !== undefined) {
              bridge.release(lease).catch((error) => {
                console.error('tw-dsh-browser: release failed', error)
              })
            }
          }
        }, [bridge])

        const submit = (event) => {
          event.preventDefault()
          loadAddress(draft)
        }

        const command = (name) => {
          const el = webviewRef.current
          if (!el) return
          try {
            el[name]()
            syncPage()
          } catch (error) {
            showError(t('error.command', { message: errorText(error) }))
          }
        }

        const canBrowse = bridge !== undefined
        const statusLabel = phase === 'unavailable' ? t('status.unavailable') : statusText

        return h(
          React.Fragment,
          null,
          h('style', null, CSS),
          h(
            'div',
            { className: 'twdb-root' },
            h(
              'form',
              { className: 'twdb-bar', onSubmit: submit },
              h('button', {
                type: 'button',
                className: 'twdb-button',
                'aria-label': t('back'),
                title: t('back'),
                disabled: !page.canBack,
                onClick: () => command('goBack'),
              }, '←'),
              h('button', {
                type: 'button',
                className: 'twdb-button',
                'aria-label': t('forward'),
                title: t('forward'),
                disabled: !page.canForward,
                onClick: () => command('goForward'),
              }, '→'),
              h('button', {
                type: 'button',
                className: 'twdb-button',
                'aria-label': t('reload'),
                title: t('reload'),
                disabled: !canBrowse,
                onClick: () => command('reload'),
              }, '⟳'),
              h('input', {
                className: 'twdb-address',
                type: 'text',
                inputMode: 'url',
                spellCheck: false,
                autoComplete: 'off',
                'aria-label': t('address.label'),
                placeholder: t('address.placeholder'),
                value: draft,
                onChange: (event) => setDraft(event.currentTarget.value),
                disabled: !canBrowse,
              }),
              h('button', {
                type: 'submit',
                className: 'twdb-button twdb-go',
                disabled: !canBrowse,
              }, t('go')),
            ),
            h(
              'div',
              { className: 'twdb-status', 'data-tone': tone },
              h('span', { className: 'twdb-status-text', role: 'status', title: statusLabel }, statusLabel),
              h('span', { className: 'twdb-phase' }, t('phase.label')),
            ),
            h(
              'div',
              { className: 'twdb-content' },
              h('div', { className: 'twdb-viewport', ref: containerRef }),
              !canBrowse && h('div', { className: 'twdb-error' }, t('status.unavailable.detail')),
            ),
          ),
        )
      }
    }

    return {
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'tw-dsh-browser: locale')
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID,
          kind: TAB_KIND,
          multiple: true,
          keepMounted: true,
          title: () => t('tab.title'),
          guide: [{
            id: 'new',
            order: 35,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
          }],
        }), 'tw-dsh-browser: tab type')
        const Body = makeBrowserBody(t)
        ctx.slots.inject(
          'sidebar.right.pane.tab',
          () => ctx.slots.register(
            { name: 'sidebar.right.pane.tab', key: TAB_ID },
            Body,
          ),
        )
      },
    }
  },
})
