import { Globe, Search } from 'lucide-react'
import { useId, useMemo, useState, type KeyboardEvent, type RefObject } from 'react'
import type { BrowserHistoryEntry } from '../shared/browser-workspace-types'
import { buildBrowserAddressBarSuggestions } from '../renderer/components/browser-pane/assemble-chrome/browser-address-bar-suggestions'

export interface AddressBarProps {
  value: string
  placeholder: string
  ariaLabel: string
  inputRef: RefObject<HTMLInputElement | null>
  disabled?: boolean
  history: readonly BrowserHistoryEntry[]
  onChange: (value: string) => void
  onSubmit: () => void
  onNavigate: (url: string) => void
  onBlur?: () => void
}

/**
 * Orca's omnibox frame and input styling, driven by the original address-bar
 * suggestion builder. The original Radix/cmdk suggestion popover is replaced by
 * a themed listbox that keeps the same keyboard flow (Arrow keys + Enter/Esc).
 */
export function AddressBar(props: AddressBarProps): React.JSX.Element {
  const {
    value,
    placeholder,
    ariaLabel,
    inputRef,
    disabled = false,
    history,
    onChange,
    onSubmit,
    onNavigate,
    onBlur,
  } = props
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const listId = useId()

  const suggestions = useMemo(
    () =>
      buildBrowserAddressBarSuggestions({
        browserUrlHistory: history,
        searchEngine: 'google',
        value,
      }),
    [history, value],
  )
  const visible = open && !disabled && suggestions.length > 0
  const selectedIndex = activeIndex >= 0 && activeIndex < suggestions.length ? activeIndex : -1

  const choose = (url: string): void => {
    setOpen(false)
    setActiveIndex(-1)
    onChange(url)
    onNavigate(url)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (visible) {
        setOpen(false)
        setActiveIndex(-1)
      } else {
        inputRef.current?.blur()
      }
      return
    }
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) => (index < 0 ? 0 : (index + 1) % suggestions.length))
      return
    }
    if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault()
      setOpen(true)
      setActiveIndex((index) =>
        index < 0 ? suggestions.length - 1 : (index - 1 + suggestions.length) % suggestions.length,
      )
      return
    }
    if (event.key === 'Enter' && visible && selectedIndex >= 0) {
      event.preventDefault()
      const suggestion = suggestions[selectedIndex]
      if (suggestion !== undefined) choose(suggestion.url)
    }
  }

  return (
    <div className="relative flex min-w-0 flex-1 items-stretch">
      <form
        data-twdb-address-bar=""
        className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3 py-1 shadow-sm"
        onSubmit={(event) => {
          event.preventDefault()
          setOpen(false)
          setActiveIndex(-1)
          onSubmit()
        }}
        onClick={() => inputRef.current?.focus()}
      >
        <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          value={value}
          aria-label={ariaLabel}
          placeholder={placeholder}
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          role="combobox"
          aria-expanded={visible}
          aria-controls={listId}
          aria-activedescendant={
            visible && selectedIndex >= 0 ? `${listId}-option-${selectedIndex}` : undefined
          }
          onFocus={(event) => {
            event.currentTarget.select()
            setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setOpen(false)
            setActiveIndex(-1)
            onBlur?.()
          }}
          onChange={(event) => {
            onChange(event.currentTarget.value)
            setOpen(true)
            setActiveIndex(-1)
          }}
          className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-sm text-foreground shadow-none outline-none placeholder:text-muted-foreground/60 focus:ring-0 disabled:opacity-50"
        />
      </form>
      {visible && (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          {suggestions.map((suggestion, index) => {
            const selected = index === selectedIndex
            return (
              <button
                key={`${suggestion.isSearch ? 'search' : 'url'}:${suggestion.url}`}
                id={`${listId}-option-${index}`}
                type="button"
                role="option"
                aria-selected={selected}
                data-twdb-suggestion={suggestion.isSearch ? 'search' : 'url'}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left ${
                  selected ? 'bg-accent text-accent-foreground' : 'text-foreground hover:bg-accent'
                }`}
                onMouseDown={(event) => {
                  // Keep input focus so the click still lands before blur closes the list.
                  event.preventDefault()
                }}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(suggestion.url)}
              >
                {suggestion.isSearch ? (
                  <Search className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <Globe className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="min-w-0 flex-1 overflow-hidden">
                  <span className="block truncate text-sm">{suggestion.title || suggestion.url}</span>
                  {suggestion.subtitle !== '' && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {suggestion.subtitle}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
