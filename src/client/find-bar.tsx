import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import type { LeasedWebviewController, Translator } from './types'

export interface FindBarProps {
  controller: LeasedWebviewController | undefined
  t: Translator
  onClose: () => void
}

/**
 * Find-in-page uses the webview's native Chromium find session. Unlike the
 * original main-process IPC path, both `findInPage` and its found-in-page
 * results are available directly on the webview element.
 */
export function FindBar({ controller, t, onClose }: FindBarProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const activeQueryRef = useRef<string | null>(null)
  const [query, setQuery] = useState('')
  const [activeMatch, setActiveMatch] = useState(0)
  const [totalMatches, setTotalMatches] = useState(0)
  const trimmed = query.trim()

  useEffect(() => {
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [])

  useEffect(() => {
    if (controller === undefined) return
    return controller.onFoundInPage((result) => {
      setActiveMatch(result.activeMatchOrdinal)
      setTotalMatches(result.matches)
    })
  }, [controller])

  useEffect(() => {
    return () => {
      controller?.stopFindInPage('clearSelection')
    }
  }, [controller])

  useEffect(() => {
    if (controller === undefined) return
    if (trimmed === '') {
      activeQueryRef.current = null
      controller.stopFindInPage('clearSelection')
      setActiveMatch(0)
      setTotalMatches(0)
      return
    }
    // A changed query starts a fresh session; debounce so typing does not flash.
    const timer = window.setTimeout(() => {
      if (activeQueryRef.current === trimmed) return
      activeQueryRef.current = trimmed
      controller.findInPage(trimmed, { forward: true, findNext: true })
    }, 180)
    return () => window.clearTimeout(timer)
  }, [trimmed, controller])

  const findNext = (forward: boolean): void => {
    if (controller === undefined || trimmed === '') return
    const fresh = activeQueryRef.current !== trimmed
    activeQueryRef.current = trimmed
    controller.findInPage(trimmed, { forward, findNext: fresh })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      onClose()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      findNext(!event.shiftKey)
    }
  }

  const iconButtonClass =
    'flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40'

  return (
    <div
      role="search"
      className="absolute right-2 top-2 z-50 flex w-72 max-w-[calc(100%-1rem)] items-center gap-1 rounded-lg border border-border bg-popover px-2 py-1 text-popover-foreground shadow-lg"
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.defaultPrevented) return
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <input
        ref={inputRef}
        type="text"
        value={query}
        placeholder={t('find.placeholder')}
        aria-label={t('find.placeholder')}
        spellCheck={false}
        onChange={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={handleKeyDown}
        className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      {trimmed !== '' && (
        <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
          {totalMatches > 0
            ? t('find.position', { current: activeMatch, total: totalMatches })
            : t('find.noMatches')}
        </span>
      )}
      <div className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      <button
        type="button"
        className={iconButtonClass}
        aria-label={t('find.previous')}
        title={t('find.previous')}
        onClick={() => findNext(false)}
      >
        <ChevronUp className="size-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        className={iconButtonClass}
        aria-label={t('find.next')}
        title={t('find.next')}
        onClick={() => findNext(true)}
      >
        <ChevronDown className="size-3.5" aria-hidden="true" />
      </button>
      <div className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      <button
        type="button"
        className={iconButtonClass}
        aria-label={t('find.close')}
        title={t('find.close')}
        onClick={onClose}
      >
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </div>
  )
}
