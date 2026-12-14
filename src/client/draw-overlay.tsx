import {
  ArrowUpRight,
  Copy,
  MessageSquarePlus,
  PenLine,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { copyPngBlobToClipboard } from './clipboard'
import { formatMarkupAsText } from './grab'
import type { CapturedScreenshot, DeliverResult, Translator } from './types'

type DrawTool = 'pen' | 'arrow' | 'rect'

interface Point {
  x: number
  y: number
}

interface Stroke {
  tool: DrawTool
  color: string
  width: number
  points: Point[]
}

interface DrawOverlayProps {
  screenshot: CapturedScreenshot
  pageUrl: string
  t: Translator
  onDeliverText: (text: string) => Promise<DeliverResult>
  onAttachImage?: (blob: Blob, name: string) => Promise<boolean>
  onClose: () => void
}

const TOOL_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e'] as const
const TOOL_BUTTON =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40'

/**
 * Screenshot markup: the screenshot is captured through the webview's
 * capturePage(); pen/arrow/rectangle strokes are drawn on a host canvas over
 * the screenshot and exported as a composite PNG.
 */
export function DrawOverlay(props: DrawOverlayProps): React.JSX.Element {
  const { screenshot, pageUrl, t, onDeliverText, onAttachImage, onClose } = props
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const strokesRef = useRef<Stroke[]>([])
  const currentStrokeRef = useRef<Stroke | null>(null)
  const activePointerRef = useRef<number | null>(null)
  const [tool, setTool] = useState<DrawTool>('pen')
  const [color, setColor] = useState<string>(TOOL_COLORS[0])
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [statusTone, setStatusTone] = useState<'info' | 'error'>('info')

  const redraw = (): void => {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (canvas === null || image === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) return
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(image, 0, 0)
    const all = currentStrokeRef.current === null
      ? strokesRef.current
      : [...strokesRef.current, currentStrokeRef.current]
    for (const stroke of all) drawStroke(ctx, stroke)
  }

  useEffect(() => {
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      const canvas = canvasRef.current
      if (canvas === null) return
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      imageRef.current = image
      strokesRef.current = []
      currentStrokeRef.current = null
      setReady(true)
      redraw()
    }
    image.onerror = () => {
      if (!cancelled) {
        setStatus(t('draw.loadFailed'))
        setStatusTone('error')
      }
    }
    image.src = screenshot.dataUrl
    return () => {
      cancelled = true
      imageRef.current = null
    }
  }, [screenshot.dataUrl, t])

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current
    if (canvas === null) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: Math.min(canvas.width, Math.max(0, ((event.clientX - rect.left) / rect.width) * canvas.width)),
      y: Math.min(canvas.height, Math.max(0, ((event.clientY - rect.top) / rect.height) * canvas.height)),
    }
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 0 || !ready) return
    const point = pointFromEvent(event)
    if (point === null) return
    const canvas = canvasRef.current
    if (canvas === null) return
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(2, 4 * (canvas.width / Math.max(1, rect.width)))
    currentStrokeRef.current = {
      tool,
      color,
      width,
      points: tool === 'pen' ? [point] : [point, point],
    }
    activePointerRef.current = event.pointerId
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture can be unavailable in synthetic events.
    }
    event.preventDefault()
    redraw()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const stroke = currentStrokeRef.current
    if (stroke === null || activePointerRef.current !== event.pointerId) return
    const point = pointFromEvent(event)
    if (point === null) return
    if (stroke.tool === 'pen') stroke.points.push(point)
    else stroke.points[1] = point
    redraw()
  }

  const finishStroke = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const stroke = currentStrokeRef.current
    if (stroke === null || activePointerRef.current !== event.pointerId) return
    const point = pointFromEvent(event)
    if (point !== null) {
      if (stroke.tool === 'pen') stroke.points.push(point)
      else stroke.points[1] = point
    }
    strokesRef.current.push(stroke)
    currentStrokeRef.current = null
    activePointerRef.current = null
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore a capture that was already released.
    }
    redraw()
  }

  const undo = (): void => {
    strokesRef.current = strokesRef.current.slice(0, -1)
    setStatus(null)
    redraw()
  }

  const clear = (): void => {
    strokesRef.current = []
    currentStrokeRef.current = null
    setStatus(null)
    redraw()
  }

  const canvasToPng = async (): Promise<Blob | null> => {
    const canvas = canvasRef.current
    if (canvas === null) return null
    return await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/png')
      } catch {
        resolve(null)
      }
    })
  }

  const copyImage = async (): Promise<boolean> => {
    const blob = await canvasToPng()
    if (blob === null) return false
    return await copyPngBlobToClipboard(blob)
  }

  const copyImageAction = async (): Promise<void> => {
    const copied = await copyImage()
    setStatusTone(copied ? 'info' : 'error')
    setStatus(t(copied ? 'draw.copySuccess' : 'draw.copyFailed'))
  }

  const addToChatAction = async (): Promise<void> => {
    const canvas = canvasRef.current
    if (canvas === null) return
    const text = formatMarkupAsText({
      pageUrl,
      width: canvas.width,
      height: canvas.height,
    })
    const delivered = await onDeliverText(text)
    const blob = await canvasToPng()
    const attached =
      blob !== null && onAttachImage !== undefined
        ? await onAttachImage(blob, 'browser-markup.png')
        : false
    if (delivered === 'inserted') {
      setStatusTone(attached ? 'info' : 'error')
      setStatus(t(attached ? 'draw.addedImageAndText' : 'draw.addedTextOnly'))
    } else if (delivered === 'copied') {
      const copied = attached || (blob !== null && (await copyPngBlobToClipboard(blob)))
      setStatusTone(copied ? 'info' : 'error')
      setStatus(t(copied ? 'draw.addedCopiedText' : 'draw.copiedTextOnly'))
    } else {
      setStatusTone('error')
      setStatus(t('draw.chatFailed'))
    }
  }

  const toolButton = (value: DrawTool, label: string, icon: React.JSX.Element): React.JSX.Element => (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={tool === value}
      className={`${TOOL_BUTTON} ${tool === value ? 'bg-accent text-accent-foreground' : ''}`}
      onClick={() => setTool(value)}
    >
      {icon}
    </button>
  )

  return (
    <div
      className="absolute inset-0 z-[60] flex flex-col bg-background text-foreground"
      data-twdb-draw=""
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
        event.stopPropagation()
      }}
    >
      <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
        <span className="mr-1 min-w-0 max-w-[8rem] flex-1 truncate text-xs font-medium">
          {t('draw.title')}
        </span>
        {toolButton('pen', t('draw.pen'), <PenLine className="size-4" aria-hidden="true" />)}
        {toolButton('arrow', t('draw.arrow'), <ArrowUpRight className="size-4" aria-hidden="true" />)}
        {toolButton('rect', t('draw.box'), <Square className="size-4" aria-hidden="true" />)}
        <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
        {TOOL_COLORS.map((value, index) => (
          <button
            key={value}
            type="button"
            aria-label={`${t('draw.color')} ${index + 1}`}
            aria-pressed={color === value}
            title={`${t('draw.color')} ${index + 1}`}
            className={`size-5 shrink-0 rounded-full border ${
              color === value ? 'border-foreground ring-2 ring-ring/50' : 'border-border'
            }`}
            style={{ backgroundColor: value }}
            onClick={() => setColor(value)}
          />
        ))}
        <button
          type="button"
          title={t('draw.undo')}
          aria-label={t('draw.undo')}
          className={TOOL_BUTTON}
          disabled={!ready}
          onClick={undo}
        >
          <Undo2 className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t('draw.clear')}
          aria-label={t('draw.clear')}
          className={TOOL_BUTTON}
          disabled={!ready}
          onClick={clear}
        >
          <Trash2 className="size-4" aria-hidden="true" />
        </button>
        <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
        <button
          type="button"
          className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40"
          disabled={!ready}
          title={t('draw.copyImage')}
          onClick={() => void copyImageAction()}
        >
          <Copy className="size-3.5" aria-hidden="true" />
          {t('draw.copyImage')}
        </button>
        <button
          type="button"
          className="flex h-7 shrink-0 items-center gap-1 rounded-md bg-primary px-2 text-xs text-primary-foreground hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
          disabled={!ready}
          title={t('draw.insertChat')}
          onClick={() => void addToChatAction()}
        >
          <MessageSquarePlus className="size-3.5" aria-hidden="true" />
          {t('draw.insertChat')}
        </button>
        <button
          type="button"
          title={t('draw.close')}
          aria-label={t('draw.close')}
          className={`${TOOL_BUTTON} ml-auto`}
          onClick={onClose}
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-background p-2">
        <canvas
          ref={canvasRef}
          data-twdb-draw-canvas=""
          aria-label={t('draw.canvas')}
          className="block max-h-full max-w-full cursor-crosshair touch-none select-none rounded-md shadow-lg"
          style={{ maxWidth: '100%', maxHeight: '100%' }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
        {!ready && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            {t('draw.loading')}
          </div>
        )}
      </div>
      {status !== null && (
        <div
          role="status"
          className={`flex-none border-t border-border px-3 py-1.5 text-xs ${
            statusTone === 'error' ? 'text-destructive' : 'text-muted-foreground'
          }`}
        >
          {status}
        </div>
      )}
    </div>
  )
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  if (stroke.points.length === 0) return
  ctx.save()
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (stroke.tool === 'pen') {
    ctx.beginPath()
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y)
    for (let index = 1; index < stroke.points.length; index += 1) {
      ctx.lineTo(stroke.points[index].x, stroke.points[index].y)
    }
    ctx.stroke()
  } else if (stroke.tool === 'rect') {
    const second = stroke.points[1] ?? stroke.points[0]
    ctx.strokeRect(
      stroke.points[0].x,
      stroke.points[0].y,
      second.x - stroke.points[0].x,
      second.y - stroke.points[0].y,
    )
  } else {
    const second = stroke.points[1] ?? stroke.points[0]
    const dx = second.x - stroke.points[0].x
    const dy = second.y - stroke.points[0].y
    ctx.beginPath()
    ctx.moveTo(stroke.points[0].x, stroke.points[0].y)
    ctx.lineTo(second.x, second.y)
    ctx.stroke()
    const head = Math.max(12, stroke.width * 4)
    const angle = Math.atan2(dy, dx)
    ctx.beginPath()
    ctx.moveTo(second.x, second.y)
    ctx.lineTo(
      second.x - head * Math.cos(angle - Math.PI / 7),
      second.y - head * Math.sin(angle - Math.PI / 7),
    )
    ctx.lineTo(
      second.x - head * Math.cos(angle + Math.PI / 7),
      second.y - head * Math.sin(angle + Math.PI / 7),
    )
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}
