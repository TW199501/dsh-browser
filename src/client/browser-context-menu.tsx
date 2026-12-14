import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  Clipboard,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Link as LinkIcon,
  MousePointer2,
  RefreshCw,
  Scissors,
} from 'lucide-react'
import type { BrowserContextMenuRequest, Translator } from './types'

export interface BrowserContextMenuProps {
  request: BrowserContextMenuRequest
  t: Translator
  canGoBack: boolean
  canGoForward: boolean
  onClose: () => void
  onBack: () => void
  onForward: () => void
  onReload: () => void
  onOpenInNewTab: (url: string) => void
  onCopyText: (text: string) => void
  onCopySelection: () => void
  onCut: () => void
  onPaste: () => void
  onSelectAll: () => void
}

function MenuItem(props: {
  children: ReactNode
  disabled?: boolean
  onSelect: () => void
}): React.JSX.Element {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={props.disabled === true}
      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40"
      onClick={props.onSelect}
    >
      {props.children}
    </button>
  )
}

function Separator(): React.JSX.Element {
  return <div role="separator" className="my-1 h-px bg-border" />
}

function isHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Custom menu built from the webview's context-menu DOM event. DSH's main
 * process does not install a native menu for leased guests, so the plugin
 * draws and controls this one entirely in the page.
 */
export function BrowserContextMenu(props: BrowserContextMenuProps): React.JSX.Element {
  const { request, t, onClose } = props
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) onClose()
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    const close = (): void => onClose()
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', close)
    }
  }, [onClose])

  const hasLink = isHttpUrl(request.linkURL)
  const hasImage = request.mediaType === 'image' && isHttpUrl(request.srcURL)
  const hasSelection = request.selectionText !== ''
  const style: CSSProperties = {
    left: Math.min(Math.max(8, request.clientX), Math.max(8, window.innerWidth - 216)),
    top: Math.min(Math.max(8, request.clientY), Math.max(8, window.innerHeight - 340)),
  }
  const closeAnd = (run: () => void): (() => void) => () => {
    onClose()
    run()
  }

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={t('contextMenu.label')}
      className="fixed z-[1000] w-52 overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-xl"
      style={style}
      data-twdb-context-menu=""
      onContextMenu={(event) => event.preventDefault()}
    >
      {hasLink && (
        <>
          <MenuItem onSelect={closeAnd(() => props.onOpenInNewTab(request.linkURL))}>
            <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('contextMenu.openLinkNewTab')}</span>
          </MenuItem>
          <MenuItem onSelect={closeAnd(() => props.onCopyText(request.linkURL))}>
            <LinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('contextMenu.copyLink')}</span>
          </MenuItem>
          <Separator />
        </>
      )}
      {hasImage && (
        <>
          <MenuItem onSelect={closeAnd(() => props.onOpenInNewTab(request.srcURL))}>
            <ImageIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('contextMenu.openImageNewTab')}</span>
          </MenuItem>
          <Separator />
        </>
      )}
      {hasSelection && (
        <MenuItem onSelect={closeAnd(props.onCopySelection)}>
          <Copy className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t('contextMenu.copy')}</span>
        </MenuItem>
      )}
      {request.isEditable && (
        <>
          <MenuItem onSelect={closeAnd(props.onCut)}>
            <Scissors className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('contextMenu.cut')}</span>
          </MenuItem>
          <MenuItem onSelect={closeAnd(props.onCopySelection)}>
            <Copy className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('contextMenu.copy')}</span>
          </MenuItem>
          <MenuItem onSelect={closeAnd(props.onPaste)}>
            <Clipboard className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t('contextMenu.paste')}</span>
          </MenuItem>
          <Separator />
        </>
      )}
      <MenuItem onSelect={closeAnd(props.onSelectAll)}>
        <MousePointer2 className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('contextMenu.selectAll')}</span>
      </MenuItem>
      <Separator />
      <MenuItem disabled={!props.canGoBack} onSelect={closeAnd(props.onBack)}>
        <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('back')}</span>
      </MenuItem>
      <MenuItem disabled={!props.canGoForward} onSelect={closeAnd(props.onForward)}>
        <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('forward')}</span>
      </MenuItem>
      <MenuItem onSelect={closeAnd(props.onReload)}>
        <RefreshCw className="size-3.5 shrink-0" aria-hidden="true" />
        <span>{t('reload')}</span>
      </MenuItem>
    </div>,
    document.body,
  )
}
