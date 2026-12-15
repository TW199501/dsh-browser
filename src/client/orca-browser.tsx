import { useCallback, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { Compass } from 'lucide-react'
import { BrowserPageStrip } from '../renderer/components/browser-pane/assemble-chrome/BrowserPageStrip'
import { BrowserNavigationControlRow } from '../renderer/components/browser-pane/assemble-chrome/browser-navigation-control-row'
import { clearBrowserRendererHost, setBrowserRendererHost } from '../renderer/i18n'
import type { BrowserRendererHost } from '../renderer/host-context'
import { getBrowserViewportPreset } from '../shared/browser-viewport-presets'
import {
  GRAB_BUDGET,
  type BrowserGrabPayload,
  type BrowserPageAnnotation,
} from '../shared/browser-grab-types'
import type {
  BrowserHistoryEntry,
  BrowserViewportPresetId,
} from '../shared/browser-workspace-types'
import { normalizeBrowserHistoryUrl } from '../shared/workspace-session-browser-history'
import {
  annotationUrlKey,
  loadAnnotationsByUrl,
  saveAnnotationsByUrl,
} from './annotation-store'
import {
  mergeBrowserBackup,
  parseBrowserBackup,
  serializeBrowserBackup,
} from './backup'
import { AddressBar } from './address-bar'
import { getDesktopBrowserBridge } from './bridge'
import { BrowserContextMenu } from './browser-context-menu'
import { BrowserToolsMenu } from './browser-tools-menu'
import {
  AnnotationComposer,
  AnnotationsTray,
  GrabResultPanel,
  PickBanner,
} from './capture-panel'
import { copyTextToClipboard, pngDataUrlToBlob } from './clipboard'
import { DrawOverlay } from './draw-overlay'
import { FindBar } from './find-bar'
import { buildGuestOverlayScript, parseGrabSelection } from './grab'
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
  CapturedScreenshot,
  DeliverResult,
  DshInputActions,
  LeasedWebviewController,
  SaveImageMode,
  SaveImageResult,
  Translator,
} from './types'
import { useLeasedWebview } from './use-leased-webview'

export interface OrcaBrowserProps {
  t: Translator
  host: BrowserRendererHost
  inputActions?: DshInputActions
  onAttachImage?: (blob: Blob, name: string) => Promise<boolean>
  onSaveImage?: (blob: Blob, name: string, mode: SaveImageMode) => Promise<SaveImageResult>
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

type ElementPickState =
  | { mode: 'grab' | 'annotate'; pageId: string; phase: 'selecting' }
  | { mode: 'grab' | 'annotate'; pageId: string; phase: 'result'; payload: BrowserGrabPayload }
  | { mode: 'grab' | 'annotate'; pageId: string; phase: 'error'; error: string }

function newPageId(): string {
  try {
    return globalThis.crypto.randomUUID()
  } catch {
    return `orca-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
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
        className={`flex min-h-0 min-w-0 flex-1 overflow-hidden ${
          preset === null ? '' : 'items-center justify-center'
        }`}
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
  const { t, host, inputActions, onAttachImage, onSaveImage } = props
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
  const [elementPick, setElementPick] = useState<ElementPickState | null>(null)
  const [annotationsByUrl, setAnnotationsByUrl] = useState<Record<string, BrowserPageAnnotation[]>>(
    loadAnnotationsByUrl,
  )
  const [annotationsOpen, setAnnotationsOpen] = useState(false)
  const [drawState, setDrawState] = useState<{
    pageId: string
    screenshot: CapturedScreenshot
  } | null>(null)
  const [captureNotice, setCaptureNotice] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const elementPickRef = useRef<ElementPickState | null>(null)
  const pickSeqRef = useRef(0)
  const activeIdRef = useRef('')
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
  const activeAnnotationKey = annotationUrlKey(activePage?.url ?? '')
  const activeAnnotations = (annotationsByUrl[activeAnnotationKey] ?? []).map((annotation) => (
    annotation.browserPageId === activeId
      ? annotation
      : { ...annotation, browserPageId: activeId }
  ))
  elementPickRef.current = elementPick
  activeIdRef.current = activeId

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
    setAnnotationsOpen(false)
    setDrawState(null)
    const pending = elementPickRef.current
    if (pending !== null && pending.pageId !== activeId) {
      pickSeqRef.current += 1
      void controllersRef.current
        .get(pending.pageId)
        ?.executeJavaScript(buildGuestOverlayScript('teardown'))
        .catch(() => {})
      setElementPick(null)
    }
  }, [activeId])

  useEffect(() => {
    saveBrowserHistory(history)
  }, [history])

  useEffect(() => {
    saveSessionProfileState(profileState)
  }, [profileState])

  useEffect(() => {
    saveAnnotationsByUrl(annotationsByUrl)
  }, [annotationsByUrl])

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

  const exportBrowserBackup = async (): Promise<void> => {
    let blob: Blob
    try {
      blob = new Blob(
        [serializeBrowserBackup({ annotations: annotationsByUrl, history })],
        { type: 'application/json' },
      )
    } catch {
      setCaptureNotice(t('backup.exportFailed', { message: 'could not build JSON' }))
      return
    }
    if (onSaveImage === undefined) {
      setCaptureNotice(t('backup.exportFailed', { message: 'file save service unavailable' }))
      return
    }
    try {
      const result = await onSaveImage(
        blob,
        `dsh-browser-backup-${new Date().toISOString().slice(0, 10)}.json`,
        'download',
      )
      if (result.status === 'cancelled') {
        setCaptureNotice(t('backup.exportCancelled'))
      } else if (!result.ok) {
        setCaptureNotice(t('backup.exportFailed', { message: result.error ?? 'unknown error' }))
      } else if (result.status === 'saved') {
        setCaptureNotice(t('backup.savedTo', { path: result.path ?? '' }))
      } else {
        setCaptureNotice(t('backup.exported'))
      }
    } catch (error) {
      setCaptureNotice(
        t('backup.exportFailed', {
          message: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }

  const importBrowserBackup = (raw: string): void => {
    const parsed = parseBrowserBackup(raw)
    if (!parsed.ok) {
      setCaptureNotice(
        t(parsed.error === 'unsupported' ? 'backup.unsupported' : 'backup.invalid'),
      )
      return
    }
    const merged = mergeBrowserBackup(
      { annotations: annotationsByUrl, history },
      parsed.backup,
    )
    setAnnotationsByUrl(merged.annotations)
    setHistory(merged.history)
    setCaptureNotice(
      t('backup.imported', {
        annotations: merged.importedAnnotations,
        history: merged.importedHistory,
      }),
    )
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
    const pendingPick = elementPickRef.current
    if (pendingPick !== null) {
      pickSeqRef.current += 1
      void controllersRef.current
        .get(pendingPick.pageId)
        ?.executeJavaScript(buildGuestOverlayScript('teardown'))
        .catch(() => {})
      setElementPick(null)
    }
    setDrawState(null)
    setAnnotationsOpen(false)
    setDraft(result.url)
    controller.navigate(result.url)
    return true
  }

  const submitAddress = (): void => {
    navigateActiveTo(draft)
  }

  const cancelElementPick = (): void => {
    pickSeqRef.current += 1
    const pending = elementPickRef.current
    if (pending !== null) {
      void controllersRef.current
        .get(pending.pageId)
        ?.executeJavaScript(buildGuestOverlayScript('teardown'))
        .catch(() => {})
    }
    setElementPick(null)
  }

  const startElementPick = (mode: 'grab' | 'annotate'): void => {
    const controller = controllersRef.current.get(activeId)
    if (controller === undefined) {
      setCaptureNotice(t('capture.noController'))
      return
    }
    if (activePage === undefined || !activePage.started) {
      setCaptureNotice(t('capture.noPage'))
      return
    }
    const pageId = activeId
    const previous = elementPickRef.current
    pickSeqRef.current += 1
    const seq = pickSeqRef.current
    const previousController =
      previous === null ? undefined : controllersRef.current.get(previous.pageId)
    setElementPick({ mode, pageId, phase: 'selecting' })
    setAnnotationsOpen(false)
    setDrawState(null)
    setContextMenu(null)
    setFindOpen(false)
    setCaptureNotice(null)

    void (async () => {
      try {
        if (previousController !== undefined) {
          await previousController
            .executeJavaScript(buildGuestOverlayScript('teardown'))
            .catch(() => {})
          if (seq !== pickSeqRef.current) return
        }
        await controller.executeJavaScript(buildGuestOverlayScript('arm'))
        if (seq !== pickSeqRef.current) return
        const raw = await controller.executeJavaScript<unknown>(buildGuestOverlayScript('awaitClick'))
        if (seq !== pickSeqRef.current) return
        void controller.executeJavaScript(buildGuestOverlayScript('teardown')).catch(() => {})
        const outcome = parseGrabSelection(raw)
        if (outcome.kind === 'cancelled') {
          setElementPick(null)
          return
        }
        if (outcome.kind === 'invalid') {
          setElementPick({ mode, pageId, phase: 'error', error: t('capture.invalid') })
          return
        }
        setElementPick({ mode, pageId, phase: 'result', payload: outcome.payload })
      } catch (error) {
        if (seq !== pickSeqRef.current) return
        const message = error instanceof Error ? error.message : String(error)
        if (message === 'cancelled') {
          setElementPick(null)
          return
        }
        setElementPick({
          mode,
          pageId,
          phase: 'error',
          error: t('capture.error', { message }),
        })
      }
    })()
  }

  const startDraw = (): void => {
    const controller = controllersRef.current.get(activeId)
    if (controller === undefined) {
      setCaptureNotice(t('capture.noController'))
      return
    }
    if (activePage === undefined || !activePage.started) {
      setCaptureNotice(t('capture.noPage'))
      return
    }
    cancelElementPick()
    setAnnotationsOpen(false)
    setContextMenu(null)
    setFindOpen(false)
    setCaptureNotice(null)
    const pageId = activeId
    void (async () => {
      const screenshot = await controller.captureScreenshot()
      if (activeIdRef.current !== pageId) return
      if (screenshot === null) {
        setCaptureNotice(t('draw.loadFailed'))
        return
      }
      setDrawState({ pageId, screenshot })
    })()
  }

  const deliverText = async (text: string): Promise<DeliverResult> => {
    if (inputActions !== undefined) {
      try {
        const span = inputActions.captureInsertion()
        if (inputActions.insertText(text, span)) return 'inserted'
      } catch (error) {
        console.warn('tw-dsh-browser: could not insert into the chat draft', error)
      }
    }
    return (await copyTextToClipboard(text)) ? 'copied' : 'failed'
  }

  const attachGrabScreenshot = async (
    pageId: string,
    payload: BrowserGrabPayload,
  ): Promise<boolean> => {
    const controller = controllersRef.current.get(pageId)
    if (controller === undefined || onAttachImage === undefined) return false
    const screenshot = await controller.captureScreenshot(payload.target.rectViewport)
    if (screenshot === null) return false
    const blob = await pngDataUrlToBlob(screenshot.dataUrl)
    if (blob === null) return false
    return await onAttachImage(blob, 'browser-grab.png')
  }

  const addAnnotation = (
    pageId: string,
    payload: BrowserGrabPayload,
    comment: string,
  ): boolean => {
    const key = annotationUrlKey(payload.page.sanitizedUrl)
    if (key === '') return false
    const previous = annotationsByUrl[key] ?? []
    if (previous.length >= GRAB_BUDGET.annotationsMaxPerPage) return false
    const annotation: BrowserPageAnnotation = {
      id: newPageId(),
      browserPageId: pageId,
      comment: comment.slice(0, GRAB_BUDGET.annotationCommentMaxLength),
      intent: 'change',
      priority: 'important',
      createdAt: new Date().toISOString(),
      payload: { ...payload, screenshot: null },
    }
    setAnnotationsByUrl((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), annotation],
    }))
    return true
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      if (elementPickRef.current?.phase !== 'selecting') return
      event.preventDefault()
      event.stopPropagation()
      cancelElementPick()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      pickSeqRef.current += 1
    }
  }, [])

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
          annotationCount={activeAnnotations.length}
          onStartGrab={() => startElementPick('grab')}
          onStartAnnotate={() => startElementPick('annotate')}
          onStartDraw={startDraw}
          onOpenAnnotations={() => {
            cancelElementPick()
            setDrawState(null)
            setFindOpen(false)
            setContextMenu(null)
            setAnnotationsOpen(true)
          }}
          onExportBackup={() => void exportBrowserBackup()}
          onImportBackup={importBrowserBackup}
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
      {captureNotice !== null && (
        <div
          role="status"
          className="flex flex-none items-start border-b border-border bg-background px-3 py-1.5 text-xs leading-5 text-muted-foreground"
        >
          <span className="min-w-0 flex-1 break-words">{captureNotice}</span>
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
            onContextMenuRequest={(request) => {
              if (elementPickRef.current !== null || drawState !== null) return
              setContextMenu({ pageId: page.id, request })
            }}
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
        {elementPick !== null && elementPick.phase === 'selecting' && (
          <PickBanner mode={elementPick.mode} t={t} onCancel={cancelElementPick} />
        )}
        {elementPick !== null && elementPick.phase === 'error' && (
          <div
            role="alert"
            className="absolute inset-x-2 top-2 z-50 flex items-start gap-2 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-destructive shadow-lg"
          >
            <span className="min-w-0 flex-1 break-words">{elementPick.error}</span>
            <button
              type="button"
              className="rounded-md border border-border px-2 py-0.5 text-foreground hover:bg-accent"
              onClick={() => setElementPick(null)}
            >
              {t('capture.close')}
            </button>
          </div>
        )}
        {elementPick !== null &&
          elementPick.phase === 'result' &&
          elementPick.mode === 'grab' && (
            <GrabResultPanel
              payload={elementPick.payload}
              t={t}
              onDeliverText={deliverText}
              onAttachScreenshot={() => attachGrabScreenshot(elementPick.pageId, elementPick.payload)}
              onClose={() => setElementPick(null)}
            />
          )}
        {elementPick !== null &&
          elementPick.phase === 'result' &&
          elementPick.mode === 'annotate' && (
            <AnnotationComposer
              payload={elementPick.payload}
              t={t}
              onAdd={(comment) => {
                const added = addAnnotation(elementPick.pageId, elementPick.payload, comment)
                if (!added) return false
                setElementPick(null)
                setAnnotationsOpen(true)
                return true
              }}
              onCancel={cancelElementPick}
            />
          )}
        {annotationsOpen && activeAnnotations.length > 0 && elementPick === null && (
          <AnnotationsTray
            annotations={activeAnnotations}
            t={t}
            onDeliverText={deliverText}
            onRemove={(id) => {
              setAnnotationsByUrl((current) => ({
                ...current,
                [activeAnnotationKey]: (current[activeAnnotationKey] ?? []).filter(
                  (annotation) => annotation.id !== id,
                ),
              }))
            }}
            onUpdate={(id, patch) => {
              setAnnotationsByUrl((current) => ({
                ...current,
                [activeAnnotationKey]: (current[activeAnnotationKey] ?? []).map((annotation) =>
                  annotation.id === id ? { ...annotation, ...patch } : annotation,
                ),
              }))
            }}
            onClear={() => {
              setAnnotationsByUrl((current) => ({ ...current, [activeAnnotationKey]: [] }))
              setAnnotationsOpen(false)
            }}
            onClose={() => setAnnotationsOpen(false)}
          />
        )}
        {drawState !== null && drawState.pageId === activeId && (
          <DrawOverlay
            screenshot={drawState.screenshot}
            pageUrl={activePage?.url ?? ''}
            t={t}
            onDeliverText={deliverText}
            onAttachImage={onAttachImage}
            onSaveImage={onSaveImage}
            onClose={() => setDrawState(null)}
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
