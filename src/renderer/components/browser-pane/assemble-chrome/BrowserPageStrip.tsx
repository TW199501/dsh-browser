import { Plus, X } from 'lucide-react'
import { cn } from '../../../lib/utils'
import { translate } from '../../../i18n'
import type { BrowserPage } from '../../../../shared/browser-workspace-types'
import { displayableFaviconUrl } from '../describe-page/browser-favicon-url'

export function BrowserPageStrip({
  pages,
  activePageId,
  onSelect,
  onClose,
  onCreate
}: {
  pages: readonly BrowserPage[]
  activePageId: string | null
  onSelect: (pageId: string) => void
  onClose: (pageId: string) => void
  /** Optional new-tab control appended after the tab list. */
  onCreate?: () => void
}): React.JSX.Element {
  return (
    <div
      data-orca-browser-page-strip=""
      className="flex h-8 shrink-0 items-stretch gap-px overflow-x-auto border-b border-border bg-muted/40"
    >
      {pages.map((page) => {
        const faviconUrl = displayableFaviconUrl(page.faviconUrl)
        const isActive = page.id === activePageId
        return (
          <div
            key={page.id}
            data-orca-browser-page-strip-item={page.id}
            data-active={String(isActive)}
            className={cn(
              'group flex min-w-0 max-w-48 items-center gap-1 pl-2 pr-1 text-xs',
              isActive ? 'bg-background text-foreground' : 'text-muted-foreground'
            )}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left"
              onClick={() => onSelect(page.id)}
            >
              {faviconUrl ? (
                <img src={faviconUrl} alt="" className="size-3.5 shrink-0" />
              ) : (
                <span className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{page.title}</span>
            </button>
            <button
              type="button"
              aria-label={translate('auto.components.browser.pageStrip.close', 'Close page')}
              className="flex size-4 shrink-0 items-center justify-center rounded hover:bg-muted"
              onClick={() => onClose(page.id)}
            >
              <X className="size-3" />
            </button>
          </div>
        )
      })}
      {onCreate && (
        <button
          type="button"
          aria-label={translate('auto.components.browser.pageStrip.new', 'New tab')}
          title={translate('auto.components.browser.pageStrip.new', 'New tab')}
          className="mx-1 flex size-7 shrink-0 items-center justify-center self-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={onCreate}
        >
          <Plus className="size-3.5" />
        </button>
      )}
    </div>
  )
}
