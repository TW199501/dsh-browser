import { Copy, Crosshair, Image as ImageIcon, X } from 'lucide-react'
import { useState } from 'react'
import {
  GRAB_BUDGET,
  type BrowserAnnotationIntent,
  type BrowserAnnotationPriority,
  type BrowserGrabPayload,
  type BrowserPageAnnotation,
} from '../shared/browser-grab-types'
import { formatBrowserAnnotationsAsMarkdown } from '../renderer/components/browser-pane/annotate/browser-annotation-output'
import { copyTextToClipboard } from './clipboard'
import { formatGrabPayloadAsText } from './grab'
import type { DeliverResult, Translator } from './types'

const BUTTON =
  'rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-50'
const PRIMARY_BUTTON =
  'rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 disabled:pointer-events-none disabled:opacity-50'
const PANEL =
  'absolute inset-x-2 bottom-2 z-50 max-h-[70%] overflow-y-auto rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl'

export function PickBanner(props: {
  mode: 'grab' | 'annotate'
  t: Translator
  onCancel: () => void
}): React.JSX.Element {
  const { mode, t, onCancel } = props
  return (
    <div
      role="status"
      className="absolute inset-x-2 top-2 z-50 flex items-center gap-2 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg"
    >
      <Crosshair className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1 leading-5">
        {mode === 'grab' ? t('capture.pickGrab') : t('capture.pickAnnotate')}
      </span>
      <button type="button" className={BUTTON} onClick={onCancel}>
        {t('capture.cancel')}
      </button>
    </div>
  )
}

function elementSummary(payload: BrowserGrabPayload): string {
  return (
    payload.target.accessibility.accessibleName ||
    payload.target.textSnippet ||
    payload.target.selector
  )
}

function ResultStatus(props: { message: string | null; tone: 'info' | 'error' }): React.JSX.Element | null {
  if (props.message === null) return null
  return (
    <p
      role="status"
      className={`mt-2 whitespace-pre-wrap break-words text-xs ${
        props.tone === 'error' ? 'text-destructive' : 'text-muted-foreground'
      }`}
    >
      {props.message}
    </p>
  )
}

export function GrabResultPanel(props: {
  payload: BrowserGrabPayload
  t: Translator
  onDeliverText: (text: string) => Promise<DeliverResult>
  onAttachScreenshot: () => Promise<boolean>
  onClose: () => void
}): React.JSX.Element {
  const { payload, t, onDeliverText, onAttachScreenshot, onClose } = props
  const [status, setStatus] = useState<string | null>(null)
  const [tone, setTone] = useState<'info' | 'error'>('info')
  const text = formatGrabPayloadAsText(payload)

  const deliver = async (): Promise<void> => {
    const result = await onDeliverText(text)
    setTone(result === 'failed' ? 'error' : 'info')
    setStatus(t(result === 'inserted' ? 'capture.inserted' : result === 'copied' ? 'capture.copied' : 'capture.failed'))
  }

  const copyText = async (): Promise<void> => {
    const copied = await copyTextToClipboard(text)
    setTone(copied ? 'info' : 'error')
    setStatus(t(copied ? 'capture.textCopied' : 'capture.copyFailed'))
  }

  const attachScreenshot = async (): Promise<void> => {
    const attached = await onAttachScreenshot()
    setTone(attached ? 'info' : 'error')
    setStatus(t(attached ? 'capture.screenshotAttached' : 'capture.screenshotAttachFailed'))
  }

  return (
    <div className={PANEL} data-twdb-capture-panel="grab">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{t('capture.grabTitle')}</h2>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {payload.target.tagName} · {payload.target.selector}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('capture.close')}
          title={t('capture.close')}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={onClose}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <pre className="mt-2 max-h-24 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs">
        {elementSummary(payload)}
      </pre>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={PRIMARY_BUTTON} onClick={() => void deliver()}>
          {t('capture.addToChat')}
        </button>
        <button type="button" className={BUTTON} onClick={() => void copyText()}>
          <Copy className="mr-1 inline size-3" aria-hidden="true" />
          {t('capture.copyText')}
        </button>
        <button type="button" className={BUTTON} onClick={() => void attachScreenshot()}>
          <ImageIcon className="mr-1 inline size-3" aria-hidden="true" />
          {t('capture.attachScreenshot')}
        </button>
      </div>
      <ResultStatus message={status} tone={tone} />
    </div>
  )
}

export function AnnotationComposer(props: {
  payload: BrowserGrabPayload
  t: Translator
  onAdd: (comment: string) => boolean
  onCancel: () => void
}): React.JSX.Element {
  const { payload, t, onAdd, onCancel } = props
  const [comment, setComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (): void => {
    const value = comment.trim()
    if (value === '') {
      setError(t('capture.commentRequired'))
      return
    }
    if (!onAdd(value)) {
      setError(t('capture.annotationLimit'))
      return
    }
    setError(null)
  }

  return (
    <div className={PANEL} data-twdb-capture-panel="annotate">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">{t('capture.annotateTitle')}</h2>
          <p className="mt-1 break-words text-xs text-muted-foreground">
            {payload.target.tagName} · {payload.target.selector}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('capture.cancel')}
          title={t('capture.cancel')}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={onCancel}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <pre className="mt-2 max-h-20 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-2 text-xs">
        {elementSummary(payload)}
      </pre>
      <textarea
        autoFocus
        rows={3}
        maxLength={2000}
        value={comment}
        aria-label={t('capture.commentLabel')}
        placeholder={t('capture.commentPlaceholder')}
        onChange={(event) => {
          setComment(event.currentTarget.value)
          if (error !== null) setError(null)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            onCancel()
            return
          }
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            submit()
          }
        }}
        className="mt-2 w-full resize-none rounded-md border border-border bg-background p-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      />
      {error !== null && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={PRIMARY_BUTTON} onClick={submit}>
          {t('capture.addAnnotation')}
        </button>
        <button type="button" className={BUTTON} onClick={onCancel}>
          {t('capture.cancel')}
        </button>
      </div>
    </div>
  )
}

export function AnnotationsTray(props: {
  annotations: readonly BrowserPageAnnotation[]
  t: Translator
  onDeliverText: (text: string) => Promise<DeliverResult>
  onRemove: (id: string) => void
  onUpdate: (
    id: string,
    patch: Partial<Pick<BrowserPageAnnotation, 'comment' | 'intent' | 'priority'>>,
  ) => void
  onClear: () => void
  onClose: () => void
}): React.JSX.Element {
  const { annotations, t, onDeliverText, onRemove, onUpdate, onClear, onClose } = props
  const [status, setStatus] = useState<string | null>(null)
  const [tone, setTone] = useState<'info' | 'error'>('info')
  const markdown = formatBrowserAnnotationsAsMarkdown([...annotations])
  const intents: readonly BrowserAnnotationIntent[] = ['fix', 'change', 'question', 'approve']
  const priorities: readonly BrowserAnnotationPriority[] = ['blocking', 'important', 'suggestion']
  const intentLabels: Record<BrowserAnnotationIntent, string> = {
    fix: t('capture.intent.fix'),
    change: t('capture.intent.change'),
    question: t('capture.intent.question'),
    approve: t('capture.intent.approve'),
  }
  const priorityLabels: Record<BrowserAnnotationPriority, string> = {
    blocking: t('capture.priority.blocking'),
    important: t('capture.priority.important'),
    suggestion: t('capture.priority.suggestion'),
  }

  const deliver = async (): Promise<void> => {
    const result = await onDeliverText(markdown)
    setTone(result === 'failed' ? 'error' : 'info')
    setStatus(t(result === 'inserted' ? 'capture.inserted' : result === 'copied' ? 'capture.copied' : 'capture.failed'))
  }

  const copyMarkdown = async (): Promise<void> => {
    const copied = await copyTextToClipboard(markdown)
    setTone(copied ? 'info' : 'error')
    setStatus(t(copied ? 'capture.textCopied' : 'capture.copyFailed'))
  }

  return (
    <div className={PANEL} data-twdb-annotations-tray="">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">
            {t('capture.annotationsTitle')} ({annotations.length})
          </h2>
          <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
            {t('capture.persistedHint')}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('capture.close')}
          title={t('capture.close')}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          onClick={onClose}
        >
          <X className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto">
        {annotations.map((annotation, index) => (
          <li key={annotation.id} className="rounded-md border border-border bg-background p-2 text-xs">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {index + 1}. {annotation.payload.target.tagName}{' '}
                  {annotation.payload.target.accessibility.accessibleName
                    ? `“${annotation.payload.target.accessibility.accessibleName}”`
                    : ''}
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span>{t('capture.intentLabel')}</span>
                    <select
                      value={annotation.intent}
                      aria-label={`${t('capture.intentLabel')} ${index + 1}`}
                      className="h-6 rounded border border-border bg-background px-1 text-[11px] text-foreground"
                      onChange={(event) =>
                        onUpdate(annotation.id, {
                          intent: event.currentTarget.value as BrowserAnnotationIntent,
                        })
                      }
                    >
                      {intents.map((value) => (
                        <option key={value} value={value}>
                          {intentLabels[value]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span>{t('capture.priorityLabel')}</span>
                    <select
                      value={annotation.priority}
                      aria-label={`${t('capture.priorityLabel')} ${index + 1}`}
                      className="h-6 rounded border border-border bg-background px-1 text-[11px] text-foreground"
                      onChange={(event) =>
                        onUpdate(annotation.id, {
                          priority: event.currentTarget.value as BrowserAnnotationPriority,
                        })
                      }
                    >
                      {priorities.map((value) => (
                        <option key={value} value={value}>
                          {priorityLabels[value]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <textarea
                  rows={2}
                  maxLength={GRAB_BUDGET.annotationCommentMaxLength}
                  value={annotation.comment}
                  aria-label={`${t('capture.commentLabel')} ${index + 1}`}
                  onChange={(event) => onUpdate(annotation.id, { comment: event.currentTarget.value })}
                  className="mt-1 w-full resize-y rounded border border-border bg-background p-1 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                />
              </div>
              <button
                type="button"
                aria-label={t('capture.removeAnnotation')}
                title={t('capture.removeAnnotation')}
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                onClick={() => onRemove(annotation.id)}
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className={PRIMARY_BUTTON} onClick={() => void deliver()}>
          {t('capture.addToChat')}
        </button>
        <button type="button" className={BUTTON} onClick={() => void copyMarkdown()}>
          {t('capture.copyMarkdown')}
        </button>
        <button type="button" className={BUTTON} onClick={onClear}>
          {t('capture.clearAnnotations')}
        </button>
      </div>
      <ResultStatus message={status} tone={tone} />
    </div>
  )
}
