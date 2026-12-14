import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { Compass } from 'lucide-react'
import { BrowserPageStrip } from '../renderer/components/browser-pane/assemble-chrome/BrowserPageStrip'
import { BrowserNavigationControlRow } from '../renderer/components/browser-pane/assemble-chrome/browser-navigation-control-row'
import { clearBrowserRendererHost, setBrowserRendererHost } from '../renderer/i18n'
import type { BrowserRendererHost } from '../renderer/host-context'
import { AddressBar } from './address-bar'
import { getDesktopBrowserBridge, WORKSPACE_KEY } from './bridge'
import { hostnameForUrl, resolveAddressInput } from './normalize'
import type {
  BrowserPagePatch,
  BrowserPageState,
  LeasedWebviewController,
  Translator,
} from './types'
import { useLeasedWebview } from './use-leased-webview'

export interface OrcaBrowserProps {
  t: Translator
  host: BrowserRendererHost
}

interface WorkspaceState {
  pages: BrowserPageState[]
  activeId: string
}

type WorkspaceAction =
  | { type: 'add'; page: BrowserPageState }
  | { type: 'select'; id: string }
  | { type: 'patch'; id: string; patch: BrowserPagePatch }
  | { type: 'close'; id: string; replacement: BrowserPageState }

function newPageId(): string {
  try {
    return globalThis.crypto.randomUUID()
  } catch {
    return `orca-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  }
}

function makePage(t: Translator, rawUrl = ''): BrowserPageState {
  const url = rawUrl
  const started = url !== ''
  return {
    id: newPageId(),
    scopeId: 'dsh-sidebar-browser',
    url,
    title: started ? hostnameForUrl(url) || url : t('tab.new'),
    loading: false,
    faviconUrl: null,
    canGoBack: false,
    canGoForward: false,
    loadError: null,
    createdAt: Date.now(),
    sessionProfileId: null,
    sessionPartition: null,
    viewportPresetId: null,
    started,
    error: null,
  }
}

function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'add':
      return { pages: [...state.pages, action.page], activeId: action.page.id }
    case 'select':
      if (state.activeId === action.id) return state
      if (!state.pages.some((page) => page.id === action.id)) return state
      return { ...state, activeId: action.id }
    case 'patch': {
      let changed = false
      const pages = state.pages.map((page) => {
        if (page.id !== action.id) return page
        changed = true
        return { ...page, ...action.patch }
      })
      return changed ? { ...state, pages } : state
    }
    case 'close': {
      const index = state.pages.findIndex((page) => page.id === action.id)
      if (index === -1) return state
      const remaining = state.pages.filter((page) => page.id !== action.id)
      if (remaining.length === 0) {
        return { pages: [action.replacement], activeId: action.replacement.id }
      }
      const activeId =
        state.activeId === action.id
          ? (remaining[index] ?? remaining[index - 1] ?? remaining[0]).id
          : state.activeId
      return { pages: remaining, activeId }
    }
  }
}

/**
 * One page lives inside one leased webview. All pages stay mounted; inactive
 * ones are merely invisible so their guests keep history and form state.
 */
function BrowserPageGuest(props: {
  page: BrowserPageState
  active: boolean
  bridge: ReturnType<typeof getDesktopBrowserBridge>
  t: Translator
  onPatch: (patch: BrowserPagePatch) => void
  registerController: (id: string, controller: LeasedWebviewController | null) => void
  onOpenRequested: (url: string) => void
}): React.JSX.Element {
  const { page, active, bridge, t, onPatch, registerController, onOpenRequested } = props
  const { containerRef, controller } = useLeasedWebview({
    bridge,
    workspaceKey: WORKSPACE_KEY,
    initialUrl: page.url,
    t,
    onPatch,
    onOpenRequested,
  })

  useEffect(() => {
    registerController(page.id, controller)
    return () => registerController(page.id, null)
  }, [page.id, controller, registerController])

  return (
    <div
      className={`absolute inset-0 flex min-h-0 min-w-0 ${
        active ? 'visible' : 'invisible pointer-events-none'
      }`}
      data-twdb-page-active={active ? 'true' : 'false'}
      aria-hidden={active ? undefined : true}
    >
      <div ref={containerRef} className="flex min-h-0 min-w-0 flex-1" />
      {!page.started && (
        <div className="absolute inset-0 z-[1] flex flex-col items-center justify-center gap-2 bg-background p-6 text-center text-muted-foreground">
          <Compass className="size-10" strokeWidth={1.25} aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">{t('start.title')}</h2>
          <p className="max-w-sm text-sm leading-6">{t('start.hint')}</p>
        </div>
      )}
    </div>
  )
}

let mountedBrowserBodies = 0

export function OrcaBrowser(props: OrcaBrowserProps): React.JSX.Element {
  const { t, host } = props
  setBrowserRendererHost(host)

  const [bridge] = useState(getDesktopBrowserBridge)
  const [initialState] = useState<WorkspaceState>(() => {
    const page = makePage(t)
    return { pages: [page], activeId: page.id }
  })
  const [state, dispatch] = useReducer(workspaceReducer, initialState)
  const [draft, setDraft] = useState('')
  const [addressError, setAddressError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const focusNextAddressRef = useRef(true)
  const previousActiveIdRef = useRef<string | null>(null)
  const controllersRef = useRef(new Map<string, LeasedWebviewController>())

  useEffect(() => {
    mountedBrowserBodies += 1
    setBrowserRendererHost(host)
    return () => {
      mountedBrowserBodies -= 1
      if (mountedBrowserBodies === 0) clearBrowserRendererHost(host)
    }
  }, [host])

  const registerController = useCallback(
    (id: string, controller: LeasedWebviewController | null): void => {
      if (controller === null) controllersRef.current.delete(id)
      else controllersRef.current.set(id, controller)
    },
    [],
  )

  const patchPage = useCallback((id: string, patch: BrowserPagePatch): void => {
    dispatch({ type: 'patch', id, patch })
  }, [])

  const activePage = state.pages.find((page) => page.id === state.activeId) ?? state.pages[0]
  const activeId = activePage?.id ?? ''
  const activeUrl = activePage?.url ?? ''
  const activeError = addressError ?? activePage?.error ?? null

  useEffect(() => {
    const activeChanged = previousActiveIdRef.current !== activeId
    previousActiveIdRef.current = activeId
    if (activeChanged) {
      setAddressError(null)
      setDraft(activeUrl)
      if (focusNextAddressRef.current) {
        focusNextAddressRef.current = false
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    } else if (document.activeElement !== inputRef.current) {
      setDraft(activeUrl)
    }
  }, [activeId, activeUrl])

  const openPage = (url = '', focusAddress = false): void => {
    const page = makePage(t, url)
    if (focusAddress) focusNextAddressRef.current = true
    dispatch({ type: 'add', page })
  }

  const closePage = (id: string): void => {
    if (state.pages.length === 1) focusNextAddressRef.current = true
    dispatch({ type: 'close', id, replacement: makePage(t) })
  }

  const submitAddress = (): void => {
    const result = resolveAddressInput(draft)
    if (!result.ok) {
      setAddressError(t(result.errorKey))
      return
    }
    const controller = controllersRef.current.get(activeId)
    if (controller === undefined) {
      setAddressError(t('error.command', { message: 'the page is not ready yet' }))
      return
    }
    setAddressError(null)
    setDraft(result.url)
    controller.navigate(result.url)
  }

  if (bridge === undefined) {
    return (
      <div className="twdb-root flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
          <Compass className="size-10" strokeWidth={1.25} aria-hidden="true" />
          <h2 className="text-base font-semibold text-foreground">{t('unavailable.title')}</h2>
          <p className="max-w-sm text-sm leading-6">{t('unavailable.detail')}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="twdb-root flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground">
      <BrowserPageStrip
        pages={state.pages}
        activePageId={activeId}
        onSelect={(id) => dispatch({ type: 'select', id })}
        onClose={closePage}
        onCreate={() => openPage('', true)}
      />
      <BrowserNavigationControlRow
        showTourAnchors={false}
        reloadLabel={activePage?.loading ? t('stop') : t('reload')}
        controls={{
          canGoBack: activePage?.canGoBack ?? false,
          canGoForward: activePage?.canGoForward ?? false,
          loading: activePage?.loading ?? false,
          goBack: () => controllersRef.current.get(activeId)?.goBack(),
          goForward: () => controllersRef.current.get(activeId)?.goForward(),
          reload: () => {
            const controller = controllersRef.current.get(activeId)
            if (controller === undefined) return
            if (activePage?.loading) controller.stop()
            else controller.reload()
          },
          navigate: (rawUrl) => {
            const result = resolveAddressInput(rawUrl)
            if (result.ok) controllersRef.current.get(activeId)?.navigate(result.url)
          },
        }}
        addressSlot={
          <AddressBar
            value={draft}
            placeholder={t('address.placeholder')}
            ariaLabel={t('address.label')}
            inputRef={inputRef}
            onChange={(value) => {
              setDraft(value)
              if (addressError !== null) setAddressError(null)
            }}
            onSubmit={submitAddress}
            onBlur={() => {
              if (addressError === null) setDraft(activeUrl)
            }}
          />
        }
      />
      {activeError !== null && (
        <div
          role="alert"
          className="flex flex-none items-start border-b border-border bg-background px-3 py-1.5 text-xs leading-5 text-destructive"
        >
          <span className="min-w-0 flex-1 break-words">{activeError}</span>
        </div>
      )}
      <div className="relative flex min-h-0 min-w-0 flex-1">
        {state.pages.map((page) => (
          <BrowserPageGuest
            key={page.id}
            page={page}
            active={page.id === activeId}
            bridge={bridge}
            t={t}
            onPatch={(patch) => patchPage(page.id, patch)}
            registerController={registerController}
            onOpenRequested={(url) => openPage(url, false)}
          />
        ))}
      </div>
    </div>
  )
}
