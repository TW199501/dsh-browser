import { Globe } from 'lucide-react'
import type { KeyboardEvent, RefObject } from 'react'

export interface AddressBarProps {
  value: string
  placeholder: string
  ariaLabel: string
  inputRef: RefObject<HTMLInputElement | null>
  disabled?: boolean
  onChange: (value: string) => void
  onSubmit: () => void
  onBlur?: () => void
}

/**
 * Compact omnibox modeled on Orca's BrowserAddressBar frame and input styling.
 * The suggestion popover needs the original store/IPC layer and is deferred.
 */
export function AddressBar(props: AddressBarProps): React.JSX.Element {
  const { value, placeholder, ariaLabel, inputRef, disabled = false, onChange, onSubmit, onBlur } = props

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Escape') {
      event.preventDefault()
      inputRef.current?.blur()
    }
  }

  return (
    <form
      data-twdb-address-bar=""
      className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl border border-border bg-background px-3 py-1 shadow-sm"
      onSubmit={(event) => {
        event.preventDefault()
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
        onFocus={(event) => event.currentTarget.select()}
        onKeyDown={handleKeyDown}
        onBlur={onBlur}
        onChange={(event) => onChange(event.currentTarget.value)}
        className="h-auto min-w-0 flex-1 border-0 bg-transparent px-0 text-sm text-foreground shadow-none outline-none placeholder:text-muted-foreground/60 focus:ring-0 disabled:opacity-50"
      />
    </form>
  )
}
