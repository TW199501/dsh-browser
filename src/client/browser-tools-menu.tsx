import {
  Check,
  Crosshair,
  Download,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  BROWSER_VIEWPORT_PRESETS,
  type BrowserViewportPreset,
} from '../shared/browser-viewport-presets'
import type { BrowserViewportPresetId } from '../shared/browser-workspace-types'
import type { SessionProfile } from './profiles'
import type { Translator } from './types'

export interface BrowserToolsMenuProps {
  t: Translator
  viewportPresetId: BrowserViewportPresetId | null
  onFind: () => void
  onViewportChange: (preset: BrowserViewportPresetId | null) => void
  profiles: readonly SessionProfile[]
  selectedProfileId: string
  onSelectProfile: (profileId: string) => void
  onCreateProfile: () => void
  annotationCount: number
  onStartGrab: () => void
  onStartAnnotate: () => void
  onStartDraw: () => void
  onOpenAnnotations: () => void
  onExportBackup: () => void
  onImportBackup: (raw: string) => void
}

function shortPresetLabel(preset: BrowserViewportPreset): string {
  return preset.label.split(' — ')[0] ?? preset.label
}

/** The compact overflow menu keeps the narrow DSH sidebar's omnibox usable. */
export function BrowserToolsMenu(props: BrowserToolsMenuProps): React.JSX.Element {
  const { t, viewportPresetId, onFind, onViewportChange } = props
  const { profiles, selectedProfileId, onSelectProfile, onCreateProfile } = props
  const {
    annotationCount,
    onStartGrab,
    onStartAnnotate,
    onStartDraw,
    onOpenAnnotations,
    onExportBackup,
    onImportBackup,
  } = props
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [open])

  const close = (): void => setOpen(false)
  const itemClass =
    'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-foreground hover:bg-accent hover:text-accent-foreground'

  return (
    <div ref={rootRef} className="relative shrink-0">
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-hidden="true"
        tabIndex={-1}
        className="hidden"
        onChange={(event) => {
          const input = event.currentTarget
          const file = input.files?.[0]
          input.value = ''
          if (file === undefined) return
          close()
          void file
            .text()
            .then(onImportBackup)
            .catch(() => onImportBackup(''))
        }}
      />
      <button
        type="button"
        aria-label={t('tools.label')}
        title={t('tools.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t('tools.label')}
          className="absolute right-0 top-full z-50 mt-1 max-h-[70vh] w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
        >
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">
            {t('capture.section')}
          </div>
          {[
            ['grab', t('capture.grabAction'), <Crosshair className="size-3.5 shrink-0" aria-hidden="true" />, onStartGrab],
            ['annotate', t('capture.annotateAction'), <MessageSquarePlus className="size-3.5 shrink-0" aria-hidden="true" />, onStartAnnotate],
            ['draw', t('capture.drawAction'), <PenLine className="size-3.5 shrink-0" aria-hidden="true" />, onStartDraw],
          ].map(([id, label, icon, run]) => (
            <button
              key={id as string}
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                close()
                ;(run as () => void)()
              }}
            >
              {icon as React.ReactNode}
              <span className="flex-1">{label as string}</span>
            </button>
          ))}
          {annotationCount > 0 && (
            <button
              type="button"
              role="menuitem"
              className={itemClass}
              onClick={() => {
                close()
                onOpenAnnotations()
              }}
            >
              <MessageSquare className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="flex-1">{t('capture.viewAnnotations', { count: annotationCount })}</span>
            </button>
          )}
          <div className="my-1 h-px bg-border" role="separator" />
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              close()
              onFind()
            }}
          >
            <Search className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('find.open')}</span>
          </button>
          <div className="my-1 h-px bg-border" role="separator" />
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">
            {t('viewport.label')}
          </div>
          <button
            type="button"
            role="menuitemradio"
            aria-checked={viewportPresetId === null}
            className={itemClass}
            onClick={() => {
              onViewportChange(null)
              close()
            }}
          >
            <span className="flex-1">{t('viewport.responsive')}</span>
            {viewportPresetId === null && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
          </button>
          {BROWSER_VIEWPORT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              role="menuitemradio"
              aria-checked={viewportPresetId === preset.id}
              title={preset.label}
              className={itemClass}
              onClick={() => {
                onViewportChange(preset.id)
                close()
              }}
            >
              <span className="flex-1">
                {shortPresetLabel(preset)}
                <span className="ml-1 text-muted-foreground">
                  {preset.width} × {preset.height}
                </span>
              </span>
              {viewportPresetId === preset.id && (
                <Check className="size-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
          ))}
          <div className="px-2 pb-1 pt-1.5 text-[11px] leading-4 text-muted-foreground">
            {t('viewport.description')}
          </div>
          <div className="my-1 h-px bg-border" role="separator" />
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">
            {t('profile.label')}
          </div>
          {profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              role="menuitemradio"
              aria-checked={selectedProfileId === profile.id}
              className={itemClass}
              onClick={() => {
                onSelectProfile(profile.id)
                close()
              }}
            >
              <span className="flex-1 truncate">{profile.label}</span>
              {selectedProfileId === profile.id && (
                <Check className="size-3.5 shrink-0" aria-hidden="true" />
              )}
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              onCreateProfile()
              close()
            }}
          >
            <Plus className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('profile.create')}</span>
          </button>
          <div className="px-2 pb-1 pt-1.5 text-[11px] leading-4 text-muted-foreground">
            {t('profile.note')}
          </div>
          <div className="my-1 h-px bg-border" role="separator" />
          <div className="px-2 pb-1 pt-1.5 text-[11px] font-medium text-muted-foreground">
            {t('backup.section')}
          </div>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              close()
              onExportBackup()
            }}
          >
            <Download className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('backup.export')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              close()
              fileInputRef.current?.click()
            }}
          >
            <Upload className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{t('backup.import')}</span>
          </button>
          <div className="px-2 pb-1 pt-1.5 text-[11px] leading-4 text-muted-foreground">
            {t('backup.note')}
          </div>
        </div>
      )}
    </div>
  )
}
