import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { Compass } from 'lucide-react'
import { BrowserPageStrip } from '../renderer/components/browser-pane/assemble-chrome/BrowserPageStrip'
import { BrowserNavigationControlRow } from '../renderer/components/browser-pane/assemble-chrome/browser-navigation-control-row'
import { clearBrowserRendererHost, setBrowserRendererHost } from '../renderer/i18n'
import type { BrowserRendererHost } from '../renderer/host-context'
import { getBrowserViewportPreset } from '../shared/browser-viewport-presets'
import type {
  BrowserHistoryEntry,
  BrowserViewportPresetId,
} from '../shared/browser-workspace-types'
import { normalizeBrowserHistoryUrl } from '../shared/workspace-session-browser-history'
import { AddressBar } from './address-bar'
import { getDesktopBrowserBridge } from './bridge'
import { BrowserContextMenu } from './browser-context-menu'
import { BrowserToolsMenu } from './browser-tools-menu'
import { FindBar } from './find-bar'
import {
  loadBrowserHistory,
  recordBrowserHistoryEntry,
  saveBrowserHistory,
} from './history'
import { hostnameForUrl, resolveAddressInput } from './normalize'
import {
  DEFAULT_PROFILE_ID,
  loadSessionProfileState,
  saveSessionProfileState,
  workspaceKeyForProfile,
} from './profiles'
import type {
  BrowserContextMenuRequest,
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

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    // Fall through to the legacy path; some embedded origins lack the async API.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.left = '-9999px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.focus()
    area.select()
    document.execCommand('copy')
    area.remove()
  } catch (error) {
    console.warn('tw-dsh-browser: could not copy text', error)
  }
}

function makePage(
  t: Translator,
  rawUrl = '',
  sessionProfileId: string = DEFAULT_PROFILE_ID,
): BrowserPageState {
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
    sessionProfileId,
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
  onContextMenuRequest: (request: BrowserContextMenuRequest) => void
}): React.JSX.Element {
  const {
    page,
    active,
    bridge,
    t,
    onPatch,
    registerController,
    onOpenRequested,
    onContextMenuRequest,
  } = props
  const frameRef = useRef<HTMLDivElement | null>(null)
  const [viewportScale, setViewportScale] = useState(1)
  const preset = getBrowserViewportPreset(page.viewportPresetId)
  const { containerRef, controller } = useLeasedWebview({
    bridge,
    workspaceKey: workspaceKeyForProfile(page.sessionProfileId),
    initialUrl: page.url,
    t,
    onPatch,
    onOpenRequested,
    onContextMenu: onContextMenuRequest,
  })

  useLayoutEffect(() => {
    if (preset === null) {
      setViewportScale(1)
      return
    }
    const frame = frameRef.current
    if (frame === null) return
    const update = (): void => {
      const rect = frame.getBoundingClientRect()
      const availableWidth = Math.max(1, rect.width - 16)
      const availableHeight = Math.max(1, rect.height - 16)
      setViewportScale(
        Math.min(1, availableWidth / preset.width, availableHeight / preset.height),
      )
    }
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(frame)
    return () => observer.disconnect()
  }, [preset])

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
      <div
        ref={frameRef}
        className="flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden"
      >
        <div
          ref={containerRef}
          className={
            preset === null
              ? 'flex min-h-0 min-w-0 flex-1'
              : 'flex shrink-0 overflow-hidden rounded-md border border-border'
          }
          style={
            preset === null
              ? undefined
              : {
                  width: preset.width,
                  height: preset.height,
                  transform: `scale(${viewportScale})`,
                  transformOrigin: 'center center',
                }
          }
          data-twdb-viewport={preset?.id ?? 'responsive'}
        />
      </div>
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
  const [profileState, setProfileState] = useState(() =>
    loadSessionProfileState(t('profile.default')),
  )
  const [initialState] = useState<WorkspaceState>(() => {
    const page = makePage(t, '', profileState.selectedId)
    return { pages: [page], activeId: page.id }
  })
  const selectedProfileId = profileState.selectedId
  const [state, dispatch] = useReducer(workspaceReducer, initialState)
  const [draft, setDraft] = useState('')
  const [addressError, setAddressError] = useState<string | null>(null)
  const [history, setHistory] = useState<BrowserHistoryEntry[]>(loadBrowserHistory)
  const [findOpen, setFindOpen] = useState(false)
  const [contextMenu, setContextMenu] = useState<{
    pageId: string
    request: BrowserContextMenuRequest
  } | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const focusNextAddressRef = useRef(true)
  const previousActiveIdRef = useRef<string | null>(null)
  const controllersRef = useRef(new Map<string, LeasedWebviewController>())
  const historyKeysRef = useRef(new Map<string, string>())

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
  const activeController = controllersRef.current.get(activeId)
  const contextPage =
    contextMenu === null ? undefined : state.pages.find((page) => page.id === contextMenu.pageId)
  const contextController =
    contextMenu === null ? undefined : controllersRef.current.get(contextMenu.pageId)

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

  useEffect(() => {
    setFindOpen(false)
    setContextMenu(null)
  }, [activeId])

  useEffect(() => {
    saveBrowserHistory(history)
  }, [history])

  useEffect(() => {
    saveSessionProfileState(profileState)
  }, [profileState])

  useEffect(() => {
    for (const page of state.pages) {
      if (page.loading || !/^https?:\/\//i.test(page.url)) continue
      const normalized = normalizeBrowserHistoryUrl(page.url)
      if (historyKeysRef.current.get(page.id) === normalized) continue
      historyKeysRef.current.set(page.id, normalized)
      setHistory((previous) =>
        recordBrowserHistoryEntry(previous, {
          url: page.url,
          title: page.title,
          faviconUrl: page.faviconUrl,
        }),
      )
    }
  }, [state.pages])

  useEffect(() => {
    if (bridge === undefined) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      if (event.key.toLowerCase() !== 'f') return
      const root = rootRef.current
      const active = document.activeElement
      if (root === null || active === null || !root.contains(active)) return
      event.preventDefault()
      event.stopPropagation()
      setFindOpen(true)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [bridge])

  const openPage = (url = '', focusAddress = false): void => {
    const page = makePage(t, url, selectedProfileId)
    if (focusAddress) focusNextAddressRef.current = true
    dispatch({ type: 'add', page })
  }

  const closePage = (id: string): void => {
    if (state.pages.length === 1) focusNextAddressRef.current = true
    dispatch({ type: 'close', id, replacement: makePage(t, '', selectedProfileId) })
  }

  const selectProfile = (profileId: string): void => {
    setProfileState((previous) =>
      previous.profiles.some((profile) => profile.id === profileId)
        ? { ...previous, selectedId: profileId }
        : previous,
    )
  }

  const createProfile = (): void => {
    setProfileState((previous) => {
      const number = previous.profiles.filter(
        (profile) => profile.id !== DEFAULT_PROFILE_ID,
      ).length + 1
      const profile = { id: newPageId(), label: t('profile.newLabel', { number }) }
      return { profiles: [...previous.profiles, profile], selectedId: profile.id }
    })
  }

  const navigateActiveTo = (rawUrl: string): boolean => {
    const result = resolveAddressInput(rawUrl)
    if (!result.ok) {
      setAddressError(t(result.errorKey))
      return false
    }
    const controller = controllersRef.current.get(activeId)
    if (controller === undefined) {
      setAddressError(t('error.command', { message: 'the page is not ready yet' }))
      return false
    }
    setAddressError(null)
    setContextMenu(null)
    setDraft(result.url)
    controller.navigate(result.url)
    return true
  }

  const submitAddress = (): void => {
    navigateActiveTo(draft)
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
    <div
      ref={rootRef}
      className="twdb-root flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background text-foreground"
    >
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
            navigateActiveTo(rawUrl)
          },
        }}
        addressSlot={
          <AddressBar
            value={draft}
            placeholder={t('address.placeholder')}
            ariaLabel={t('address.label')}
            inputRef={inputRef}
            history={history}
            onChange={(value) => {
              setDraft(value)
              if (addressError !== null) setAddressError(null)
            }}
            onSubmit={submitAddress}
            onNavigate={(url) => {
              navigateActiveTo(url)
            }}
            onBlur={() => {
              if (addressError === null) setDraft(activeUrl)
            }}
          />
        }
      >
        <BrowserToolsMenu
          t={t}
          viewportPresetId={activePage?.viewportPresetId ?? null}
          onFind={() => setFindOpen(true)}
          onViewportChange={(preset: BrowserViewportPresetId | null) => {
            patchPage(activeId, { viewportPresetId: preset })
          }}
          profiles={profileState.profiles}
          selectedProfileId={selectedProfileId}
          onSelectProfile={selectProfile}
          onCreateProfile={createProfile}
        />
      </BrowserNavigationControlRow>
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
            onContextMenuRequest={(request) =>
              setContextMenu({ pageId: page.id, request })
            }
          />
        ))}
        {findOpen && (
          <FindBar
            key={activeId}
            controller={activeController}
            t={t}
            onClose={() => setFindOpen(false)}
          />
        )}
      </div>
      {contextMenu !== null && (
        <BrowserContextMenu
          request={contextMenu.request}
          t={t}
          canGoBack={contextPage?.canGoBack ?? false}
          canGoForward={contextPage?.canGoForward ?? false}
          onClose={() => setContextMenu(null)}
          onBack={() => contextController?.goBack()}
          onForward={() => contextController?.goForward()}
          onReload={() => contextController?.reload()}
          onOpenInNewTab={(url) => openPage(url, false)}
          onCopyText={(text) => void copyTextToClipboard(text)}
          onCopySelection={() => contextController?.editCommand('copy')}
          onCut={() => contextController?.editCommand('cut')}
          onPaste={() => contextController?.editCommand('paste')}
          onSelectAll={() => contextController?.editCommand('selectAll')}
        />
      )}
    </div>
  )
}
