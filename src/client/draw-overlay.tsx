import {
  ArrowUpRight,
  Copy,
  Crop,
  Download,
  Eye,
  EyeOff,
  Layers,
  MessageSquarePlus,
  MousePointer2,
  PenLine,
  Redo2,
  Save,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { copyPngBlobToClipboard, copyPngToClipboardDetailed } from './clipboard'
import { formatMarkupAsText } from './grab'
import { jpegBlobToPdf } from './pdf-export'
import type {
  CapturedScreenshot,
  DeliverResult,
  SaveImageMode,
  SaveImageResult,
  Translator,
} from './types'

type DrawTool = 'pen' | 'arrow' | 'rect' | 'text'
type ActiveTool = DrawTool | 'select' | 'crop'
type FontFamily = 'sans' | 'serif' | 'mono'
type ExportFormat = 'png' | 'jpeg' | 'pdf'

interface Point {
  x: number
  y: number
}

interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

interface Stroke {
  tool: DrawTool
  color: string
  width: number
  points: Point[]
  text?: string
  fontFamily?: FontFamily
  fontWeight?: 'normal' | 'bold'
  hidden?: boolean
}

interface PendingText {
  x: number
  y: number
  color: string
  value: string
  editingIndex?: number
}

interface TransformState {
  mode: 'move' | 'resize'
  index: number
  start: Point
  original: Stroke
  originalBounds: Bounds
  anchor: Point | null
  before: HistorySnapshot
  changed: boolean
}

interface HistorySnapshot {
  image: HTMLImageElement
  width: number
  height: number
  strokes: Stroke[]
}

interface DrawOverlayProps {
  screenshot: CapturedScreenshot
  pageUrl: string
  t: Translator
  onDeliverText: (text: string) => Promise<DeliverResult>
  onAttachImage?: (blob: Blob, name: string) => Promise<boolean>
  onSaveImage?: (
    blob: Blob,
    name: string,
    mode: SaveImageMode,
  ) => Promise<SaveImageResult>
  onClose: () => void
}

const TOOL_COLORS = ['#ef4444', '#f59e0b', '#3b82f6', '#22c55e'] as const
const TEXT_SIZES = [16, 22, 28, 36, 48] as const
const EXPORT_FILES: Record<ExportFormat, { name: string; mediaType: string }> = {
  png: { name: 'browser-markup.png', mediaType: 'image/png' },
  jpeg: { name: 'browser-markup.jpg', mediaType: 'image/jpeg' },
  pdf: { name: 'browser-markup.pdf', mediaType: 'application/pdf' },
}
const TOOL_BUTTON =
  'flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40'
const TEXT_FONT_FAMILIES: Record<FontFamily, string> = {
  sans: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  serif: 'Georgia, "Times New Roman", "Songti TC", "Noto Serif CJK TC", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Noto Sans Mono", monospace',
}

function fontForStroke(stroke: Stroke): string {
  const family = TEXT_FONT_FAMILIES[stroke.fontFamily ?? 'sans']
  return `${stroke.fontWeight ?? 'normal'} ${stroke.width}px ${family}`
}

function selectionBounds(start: Point, end: Point): Bounds {
  return {
    x: Math.min(start.x, end.x),
    y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
    height: Math.abs(end.y - start.y),
  }
}

async function canvasToJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const flattened = document.createElement('canvas')
  flattened.width = canvas.width
  flattened.height = canvas.height
  const ctx = flattened.getContext('2d')
  if (ctx === null) return null
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, flattened.width, flattened.height)
  ctx.drawImage(canvas, 0, 0)
  return await new Promise<Blob | null>((resolve) => {
    try {
      flattened.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92)
    } catch {
      resolve(null)
    }
  })
}

function cloneStroke(stroke: Stroke): Stroke {
  return { ...stroke, points: stroke.points.map((point) => ({ x: point.x, y: point.y })) }
}

function cloneStrokes(strokes: readonly Stroke[]): Stroke[] {
  return strokes.map(cloneStroke)
}

function cornersOf(bounds: Bounds): Point[] {
  return [
    { x: bounds.x, y: bounds.y },
    { x: bounds.x + bounds.width, y: bounds.y },
    { x: bounds.x, y: bounds.y + bounds.height },
    { x: bounds.x + bounds.width, y: bounds.y + bounds.height },
  ]
}

function pointInBounds(point: Point, bounds: Bounds, padding: number): boolean {
  return (
    point.x >= bounds.x - padding &&
    point.x <= bounds.x + bounds.width + padding &&
    point.y >= bounds.y - padding &&
    point.y <= bounds.y + bounds.height + padding
  )
}

function strokeBounds(ctx: CanvasRenderingContext2D, stroke: Stroke): Bounds {
  if (stroke.tool === 'text') {
    ctx.save()
    ctx.font = fontForStroke(stroke)
    const width = ctx.measureText(stroke.text ?? '').width
    ctx.restore()
    return {
      x: stroke.points[0].x,
      y: stroke.points[0].y,
      width: Math.max(1, width),
      height: Math.max(1, stroke.width * 1.2),
    }
  }
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const point of stroke.points) {
    minX = Math.min(minX, point.x)
    minY = Math.min(minY, point.y)
    maxX = Math.max(maxX, point.x)
    maxY = Math.max(maxY, point.y)
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, width: 1, height: 1 }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  }
}

function moveStroke(stroke: Stroke, dx: number, dy: number): Stroke {
  const next = cloneStroke(stroke)
  next.points = next.points.map((point) => ({ x: point.x + dx, y: point.y + dy }))
  return next
}

function resizeStroke(
  stroke: Stroke,
  originalBounds: Bounds,
  nextBounds: Bounds,
): Stroke {
  const sx = nextBounds.width / Math.max(1, originalBounds.width)
  const sy = nextBounds.height / Math.max(1, originalBounds.height)
  const next = cloneStroke(stroke)
  next.points = stroke.points.map((point) => ({
    x: nextBounds.x + (point.x - originalBounds.x) * sx,
    y: nextBounds.y + (point.y - originalBounds.y) * sy,
  }))
  if (stroke.tool === 'text') {
    next.width = Math.max(10, stroke.width * Math.min(Math.abs(sx), Math.abs(sy)))
  }
  return next
}

function handleHitRadius(canvasWidth: number): number {
  return Math.max(8, canvasWidth / 70)
}

/**
 * Screenshot markup: capturePage() supplies the screenshot; the host canvas
 * composes pen/arrow/rectangle/text shapes over it. History stores immutable
 * snapshots so undo/redo also covers moves, resizes and deletes.
 */
export function DrawOverlay(props: DrawOverlayProps): React.JSX.Element {
  const { screenshot, pageUrl, t, onDeliverText, onAttachImage, onSaveImage, onClose } = props
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const strokesRef = useRef<Stroke[]>([])
  const undoRef = useRef<HistorySnapshot[]>([])
  const redoRef = useRef<HistorySnapshot[]>([])
  const currentStrokeRef = useRef<Stroke | null>(null)
  const activePointerRef = useRef<number | null>(null)
  const selectedIndexRef = useRef<number | null>(null)
  const transformRef = useRef<TransformState | null>(null)
  const cropRectRef = useRef<Bounds | null>(null)
  const cropStartRef = useRef<Point | null>(null)
  const toolBeforeCropRef = useRef<ActiveTool>('pen')
  const [historyVersion, setHistoryVersion] = useState(0)
  const [tool, setTool] = useState<ActiveTool>('pen')
  const [color, setColor] = useState<string>(TOOL_COLORS[0])
  const [ready, setReady] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [statusTone, setStatusTone] = useState<'info' | 'error'>('info')
  const [pendingText, setPendingText] = useState<PendingText | null>(null)
  const [fontFamily, setFontFamily] = useState<FontFamily>('sans')
  const [fontSizeCss, setFontSizeCss] = useState<number>(22)
  const [textBold, setTextBold] = useState(false)
  const [cropRect, setCropRect] = useState<Bounds | null>(null)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('png')
  const [layersOpen, setLayersOpen] = useState(false)

  const bumpHistory = (): void => {
    setHistoryVersion((value) => value + 1)
  }

  const captureSnapshot = (): HistorySnapshot | null => {
    const canvas = canvasRef.current
    const image = imageRef.current
    if (canvas === null || image === null) return null
    return {
      image,
      width: canvas.width,
      height: canvas.height,
      strokes: cloneStrokes(strokesRef.current),
    }
  }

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
    for (const stroke of all) {
      if (stroke.hidden !== true) drawStroke(ctx, stroke)
    }
    const selectedIndex = selectedIndexRef.current
    if (selectedIndex !== null) {
      const selected = strokesRef.current[selectedIndex]
      if (selected !== undefined && selected.hidden !== true) {
        drawSelection(ctx, selected, canvas.width)
      }
    }
    if (tool === 'crop' && cropRectRef.current !== null) {
      drawCropMask(ctx, cropRectRef.current, canvas.width, canvas.height)
    }
  }

  const restoreSnapshot = (snapshot: HistorySnapshot): void => {
    const canvas = canvasRef.current
    if (canvas === null) return
    imageRef.current = snapshot.image
    canvas.width = snapshot.width
    canvas.height = snapshot.height
    strokesRef.current = cloneStrokes(snapshot.strokes)
    selectedIndexRef.current = null
    transformRef.current = null
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    setPendingText(null)
    redraw()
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
      undoRef.current = []
      redoRef.current = []
      currentStrokeRef.current = null
      selectedIndexRef.current = null
      transformRef.current = null
      cropStartRef.current = null
      cropRectRef.current = null
      setCropRect(null)
      setPendingText(null)
      bumpHistory()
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

  const pointFromClient = (clientX: number, clientY: number): Point | null => {
    const canvas = canvasRef.current
    if (canvas === null) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: Math.min(canvas.width, Math.max(0, ((clientX - rect.left) / rect.width) * canvas.width)),
      y: Math.min(canvas.height, Math.max(0, ((clientY - rect.top) / rect.height) * canvas.height)),
    }
  }

  const pointFromEvent = (event: ReactPointerEvent<HTMLCanvasElement>): Point | null =>
    pointFromClient(event.clientX, event.clientY)

  const startTransform = (
    event: ReactPointerEvent<HTMLCanvasElement>,
    mode: 'move' | 'resize',
    index: number,
    point: Point,
    anchor: Point | null,
    originalBounds: Bounds,
  ): void => {
    const original = strokesRef.current[index]
    if (original === undefined) return
    const before = captureSnapshot()
    if (before === null) return
    transformRef.current = {
      mode,
      index,
      start: point,
      original: cloneStroke(original),
      originalBounds,
      anchor,
      before,
      changed: false,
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

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (event.button !== 0 || !ready) return
    event.currentTarget.focus({ preventScroll: true })
    const point = pointFromEvent(event)
    if (point === null) return
    const canvas = canvasRef.current
    if (canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) return

    if (tool === 'crop') {
      selectedIndexRef.current = null
      cropStartRef.current = point
      cropRectRef.current = null
      setCropRect(null)
      activePointerRef.current = event.pointerId
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Pointer capture can be unavailable in synthetic events.
      }
      event.preventDefault()
      redraw()
      return
    }

    if (tool === 'select') {
      const selectedIndex = selectedIndexRef.current
      if (selectedIndex !== null && selectedIndex < strokesRef.current.length) {
        const selectedShape = strokesRef.current[selectedIndex]
        if (selectedShape.hidden !== true) {
          const bounds = strokeBounds(ctx, selectedShape)
          const corners = cornersOf(bounds)
          const radius = handleHitRadius(canvas.width)
          const hitCorner = corners.findIndex(
            (corner) =>
              Math.abs(point.x - corner.x) <= radius && Math.abs(point.y - corner.y) <= radius,
          )
          if (hitCorner >= 0) {
            startTransform(event, 'resize', selectedIndex, point, corners[3 - hitCorner], bounds)
            return
          }
        }
      }
      const padding = Math.max(4, canvas.width / 140)
      let hitIndex = -1
      for (let index = strokesRef.current.length - 1; index >= 0; index -= 1) {
        const shape = strokesRef.current[index]
        if (shape.hidden === true) continue
        if (pointInBounds(point, strokeBounds(ctx, shape), padding)) {
          hitIndex = index
          break
        }
      }
      if (hitIndex < 0) {
        selectedIndexRef.current = null
        bumpHistory()
        redraw()
        return
      }
      selectedIndexRef.current = hitIndex
      bumpHistory()
      redraw()
      startTransform(
        event,
        'move',
        hitIndex,
        point,
        null,
        strokeBounds(ctx, strokesRef.current[hitIndex]),
      )
      return
    }

    if (tool === 'text') {
      if (pendingText !== null) return
      selectedIndexRef.current = null
      setPendingText({ x: point.x, y: point.y, color, value: '' })
      setStatus(t('draw.textHint'))
      setStatusTone('info')
      redraw()
      return
    }

    selectedIndexRef.current = null
    bumpHistory()
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(2, 4 * (canvas.width / Math.max(1, rect.width)))
    currentStrokeRef.current = {
      tool,
      color,
      width: tool === 'pen' ? width : Math.max(2, width * 0.75),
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

  const onDoubleClick = (event: ReactMouseEvent<HTMLCanvasElement>): void => {
    if (!ready || tool !== 'select') return
    const canvas = canvasRef.current
    if (canvas === null) return
    const ctx = canvas.getContext('2d')
    if (ctx === null) return
    const point = pointFromClient(event.clientX, event.clientY)
    if (point === null) return
    const padding = Math.max(4, canvas.width / 140)
    let hitIndex = -1
    for (let index = strokesRef.current.length - 1; index >= 0; index -= 1) {
      const shape = strokesRef.current[index]
      if (shape.tool !== 'text' || shape.hidden === true) continue
      if (pointInBounds(point, strokeBounds(ctx, shape), padding)) {
        hitIndex = index
        break
      }
    }
    if (hitIndex < 0) return
    const shape = strokesRef.current[hitIndex]
    const rect = canvas.getBoundingClientRect()
    const cssFontSize = Math.max(
      12,
      Math.round(shape.width * (rect.width / Math.max(1, canvas.width))),
    )
    const nearestSize = TEXT_SIZES.reduce(
      (best, size) => (Math.abs(size - cssFontSize) < Math.abs(best - cssFontSize) ? size : best),
      TEXT_SIZES[0],
    )
    selectedIndexRef.current = hitIndex
    setFontFamily(shape.fontFamily ?? 'sans')
    setFontSizeCss(nearestSize)
    setTextBold(shape.fontWeight === 'bold')
    setPendingText({
      x: shape.points[0].x,
      y: shape.points[0].y,
      color: shape.color,
      value: shape.text ?? '',
      editingIndex: hitIndex,
    })
    setStatus(t('draw.editHint'))
    setStatusTone('info')
    redraw()
    event.preventDefault()
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (activePointerRef.current !== event.pointerId) return
    const point = pointFromEvent(event)
    if (point === null) return
    if (tool === 'crop') {
      const start = cropStartRef.current
      if (start === null) return
      const bounds = selectionBounds(start, point)
      cropRectRef.current = bounds
      setCropRect(bounds)
      redraw()
      return
    }
    const transform = transformRef.current
    if (transform !== null) {
      if (transform.mode === 'move') {
        strokesRef.current[transform.index] = moveStroke(
          transform.original,
          point.x - transform.start.x,
          point.y - transform.start.y,
        )
      } else {
        const anchor = transform.anchor ?? { x: transform.originalBounds.x, y: transform.originalBounds.y }
        const nextBounds: Bounds = {
          x: Math.min(anchor.x, point.x),
          y: Math.min(anchor.y, point.y),
          width: Math.max(4, Math.abs(point.x - anchor.x)),
          height: Math.max(4, Math.abs(point.y - anchor.y)),
        }
        strokesRef.current[transform.index] = resizeStroke(
          transform.original,
          transform.originalBounds,
          nextBounds,
        )
      }
      transform.changed = true
      redraw()
      return
    }
    const stroke = currentStrokeRef.current
    if (stroke === null) return
    if (stroke.tool === 'pen') stroke.points.push(point)
    else stroke.points[1] = point
    redraw()
  }

  const deleteSelected = (): void => {
    const index = selectedIndexRef.current
    if (index === null || index >= strokesRef.current.length) return
    const before = captureSnapshot()
    if (before === null) return
    undoRef.current.push(before)
    redoRef.current = []
    strokesRef.current.splice(index, 1)
    selectedIndexRef.current = null
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const selectLayer = (index: number): void => {
    if (index < 0 || index >= strokesRef.current.length) return
    if (strokesRef.current[index].hidden === true) {
      selectedIndexRef.current = null
      setStatus(t('draw.hiddenLayerHint'))
      setStatusTone('info')
      bumpHistory()
      redraw()
      return
    }
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    setPendingText(null)
    transformRef.current = null
    setTool('select')
    selectedIndexRef.current = index
    setStatus(t('draw.selectHint'))
    setStatusTone('info')
    bumpHistory()
    redraw()
  }

  const toggleLayerVisibility = (index: number): void => {
    const shape = strokesRef.current[index]
    if (shape === undefined) return
    const before = captureSnapshot()
    if (before === null) return
    undoRef.current.push(before)
    redoRef.current = []
    const next = cloneStroke(shape)
    next.hidden = next.hidden !== true
    strokesRef.current[index] = next
    if (next.hidden === true && selectedIndexRef.current === index) {
      selectedIndexRef.current = null
    }
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const moveLayer = (index: number, direction: -1 | 1): void => {
    const target = index + direction
    if (
      index < 0 ||
      index >= strokesRef.current.length ||
      target < 0 ||
      target >= strokesRef.current.length
    ) {
      return
    }
    const before = captureSnapshot()
    if (before === null) return
    undoRef.current.push(before)
    redoRef.current = []
    const shapes = strokesRef.current
    const moved = shapes[index]
    shapes[index] = shapes[target]
    shapes[target] = moved
    selectedIndexRef.current = target
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const layerLabel = (stroke: Stroke): string => {
    if (stroke.tool === 'text') return stroke.text?.trim().slice(0, 30) || t('draw.text')
    if (stroke.tool === 'arrow') return t('draw.arrow')
    if (stroke.tool === 'rect') return t('draw.box')
    return t('draw.pen')
  }

  const finishPointer = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    if (activePointerRef.current !== event.pointerId) return
    if (tool === 'crop') {
      const start = cropStartRef.current
      const point = pointFromEvent(event)
      if (start !== null && point !== null) {
        const bounds = selectionBounds(start, point)
        cropRectRef.current = bounds
        setCropRect(bounds)
      }
      cropStartRef.current = null
      activePointerRef.current = null
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // Ignore a capture that was already released.
      }
      redraw()
      return
    }
    const transform = transformRef.current
    if (transform !== null) {
      transformRef.current = null
      activePointerRef.current = null
      if (transform.changed) {
        undoRef.current.push(transform.before)
        redoRef.current = []
        bumpHistory()
      }
      try {
        event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // Ignore a capture that was already released.
      }
      redraw()
      return
    }
    const stroke = currentStrokeRef.current
    if (stroke === null) return
    const point = pointFromEvent(event)
    if (point !== null) {
      if (stroke.tool === 'pen') stroke.points.push(point)
      else stroke.points[1] = point
    }
    const before = captureSnapshot()
    if (before === null) return
    undoRef.current.push(before)
    redoRef.current = []
    strokesRef.current.push(stroke)
    currentStrokeRef.current = null
    selectedIndexRef.current = null
    activePointerRef.current = null
    bumpHistory()
    try {
      event.currentTarget.releasePointerCapture(event.pointerId)
    } catch {
      // Ignore a capture that was already released.
    }
    redraw()
  }

  const undo = (): void => {
    const previous = undoRef.current.pop()
    if (previous === undefined) return
    const current = captureSnapshot()
    if (current !== null) redoRef.current.push(current)
    restoreSnapshot(previous)
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const redo = (): void => {
    const next = redoRef.current.pop()
    if (next === undefined) return
    const current = captureSnapshot()
    if (current !== null) undoRef.current.push(current)
    restoreSnapshot(next)
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const clear = (): void => {
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    setPendingText(null)
    if (strokesRef.current.length === 0 && currentStrokeRef.current === null) {
      setStatus(null)
      return
    }
    const before = captureSnapshot()
    if (before === null) return
    undoRef.current.push(before)
    redoRef.current = []
    strokesRef.current = []
    currentStrokeRef.current = null
    selectedIndexRef.current = null
    transformRef.current = null
    bumpHistory()
    setStatus(null)
    redraw()
  }

  const commitPendingText = (): void => {
    const pending = pendingText
    if (pending === null) return
    const text = pending.value.trim()
    if (text === '') {
      setPendingText(null)
      return
    }
    const canvas = canvasRef.current
    if (canvas === null) return
    const rect = canvas.getBoundingClientRect()
    const fontSize = Math.max(
      12,
      Math.round(fontSizeCss * (canvas.width / Math.max(1, rect.width))),
    )
    const before = captureSnapshot()
    if (before === null) return
    const editingIndex = pending.editingIndex
    if (editingIndex !== undefined) {
      const existing = strokesRef.current[editingIndex]
      if (existing === undefined || existing.tool !== 'text') {
        setPendingText(null)
        return
      }
      undoRef.current.push(before)
      redoRef.current = []
      strokesRef.current[editingIndex] = {
        ...existing,
        color: pending.color,
        width: fontSize,
        text,
        fontFamily,
        fontWeight: textBold ? 'bold' : 'normal',
      }
      selectedIndexRef.current = editingIndex
      setPendingText(null)
      bumpHistory()
      setStatus(null)
      redraw()
      return
    }
    undoRef.current.push(before)
    redoRef.current = []
    strokesRef.current.push({
      tool: 'text',
      color: pending.color,
      width: fontSize,
      points: [{ x: pending.x, y: pending.y }],
      text,
      fontFamily,
      fontWeight: textBold ? 'bold' : 'normal',
    })
    selectedIndexRef.current = null
    setPendingText(null)
    bumpHistory()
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

  const copyImageAction = async (): Promise<void> => {
    const result = await copyPngToClipboardDetailed(canvasToPng())
    if (result.ok && result.method === 'async-api') {
      setStatusTone('info')
      setStatus(t('draw.copySuccess'))
      return
    }
    const detail = result.error === undefined ? '' : ` (${result.error})`
    setStatusTone('error')
    setStatus(`${t(result.ok ? 'draw.copyFallback' : 'draw.copyFailed')}${detail}`)
  }

  const saveImageAction = async (mode: SaveImageMode): Promise<void> => {
    const spec = EXPORT_FILES[exportFormat]
    const canvas = canvasRef.current
    if (canvas === null) return
    let blob: Blob | null = null
    if (exportFormat === 'png') {
      blob = await canvasToPng()
    } else {
      const jpeg = await canvasToJpeg(canvas)
      if (jpeg !== null) {
        blob = exportFormat === 'pdf'
          ? await jpegBlobToPdf(jpeg, canvas.width, canvas.height)
          : jpeg
      }
    }
    if (blob === null) {
      setStatusTone('error')
      setStatus(t('draw.saveFailed', { message: 'encoding failed' }))
      return
    }
    if (onSaveImage !== undefined) {
      try {
        const result = await onSaveImage(blob, spec.name, mode)
        if (result.status === 'cancelled') {
          setStatusTone('info')
          setStatus(t('draw.saveCancelled'))
        } else if (!result.ok) {
          setStatusTone('error')
          setStatus(t('draw.saveFailed', { message: result.error ?? 'unknown error' }))
        } else if (result.status === 'saved') {
          setStatusTone('info')
          setStatus(t('draw.savedTo', { path: result.path ?? '' }))
        } else {
          setStatusTone('info')
          setStatus(t('draw.saveStarted'))
        }
        return
      } catch (error) {
        setStatusTone('error')
        setStatus(
          t('draw.saveFailed', { message: error instanceof Error ? error.message : String(error) }),
        )
        return
      }
    }
    if (mode === 'saveAs') {
      setStatusTone('error')
      setStatus(t('draw.saveFailed', { message: 'fileActions service unavailable' }))
      return
    }
    try {
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = spec.name
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setStatusTone('info')
      setStatus(t('draw.saveStarted'))
    } catch (error) {
      setStatusTone('error')
      setStatus(
        t('draw.saveFailed', { message: error instanceof Error ? error.message : String(error) }),
      )
    }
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

  const applyCrop = async (): Promise<void> => {
    const canvas = canvasRef.current
    const bounds = cropRectRef.current
    if (canvas === null || bounds === null) return
    const x = Math.min(canvas.width, Math.max(0, Math.round(bounds.x)))
    const y = Math.min(canvas.height, Math.max(0, Math.round(bounds.y)))
    const width = Math.min(canvas.width - x, Math.round(bounds.width))
    const height = Math.min(canvas.height - y, Math.round(bounds.height))
    if (width < 4 || height < 4) {
      setStatusTone('error')
      setStatus(t('draw.cropTooSmall'))
      return
    }
    const before = captureSnapshot()
    if (before === null) return
    // Remove the mask before sampling; the crop result includes every mark.
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    redraw()
    const cropped = document.createElement('canvas')
    cropped.width = width
    cropped.height = height
    const ctx = cropped.getContext('2d')
    if (ctx === null) {
      setStatusTone('error')
      setStatus(t('draw.cropFailed'))
      return
    }
    ctx.drawImage(canvas, x, y, width, height, 0, 0, width, height)
    let dataUrl: string
    try {
      dataUrl = cropped.toDataURL('image/png')
    } catch {
      setStatusTone('error')
      setStatus(t('draw.cropFailed'))
      return
    }
    const image = new Image()
    try {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('cropped image failed to load'))
        image.src = dataUrl
      })
    } catch {
      setStatusTone('error')
      setStatus(t('draw.cropFailed'))
      return
    }
    if (canvasRef.current !== canvas) return
    imageRef.current = image
    canvas.width = width
    canvas.height = height
    strokesRef.current = []
    undoRef.current.push(before)
    redoRef.current = []
    currentStrokeRef.current = null
    selectedIndexRef.current = null
    transformRef.current = null
    setPendingText(null)
    bumpHistory()
    const previous = toolBeforeCropRef.current
    setTool(previous === 'crop' ? 'pen' : previous)
    setStatusTone('info')
    setStatus(t('draw.cropApplied'))
    redraw()
  }

  const cancelCrop = (): void => {
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    const previous = toolBeforeCropRef.current
    setTool(previous === 'crop' ? 'pen' : previous)
    setStatus(null)
    redraw()
  }

  const chooseTool = (value: ActiveTool): void => {
    setPendingText(null)
    selectedIndexRef.current = null
    if (value === 'crop') {
      if (tool !== 'crop') toolBeforeCropRef.current = tool
      cropStartRef.current = null
      cropRectRef.current = null
      setCropRect(null)
      setTool('crop')
      setStatus(t('draw.cropHint'))
      setStatusTone('info')
      redraw()
      return
    }
    cropStartRef.current = null
    cropRectRef.current = null
    setCropRect(null)
    setTool(value)
    if (value === 'text') {
      setStatus(t('draw.textHint'))
      setStatusTone('info')
    } else if (value === 'select') {
      setStatus(t('draw.selectHint'))
      setStatusTone('info')
    } else {
      setStatus(null)
    }
    bumpHistory()
    redraw()
  }

  const toolButton = (
    value: ActiveTool,
    label: string,
    icon: React.JSX.Element,
  ): React.JSX.Element => (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={tool === value}
      className={`${TOOL_BUTTON} ${tool === value ? 'bg-accent text-accent-foreground' : ''}`}
      onClick={() => chooseTool(value)}
    >
      {icon}
    </button>
  )

  return (
    <div
      className="absolute inset-0 z-[60] flex flex-col bg-background text-foreground"
      data-twdb-draw=""
      onKeyDown={(event) => {
        const target = event.target as HTMLElement | null
        if (
          target !== null &&
          (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
        ) {
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          if (tool === 'crop') cancelCrop()
          else if (pendingText !== null) setPendingText(null)
          else if (selectedIndexRef.current !== null) {
            selectedIndexRef.current = null
            redraw()
          } else onClose()
          return
        }
        if (
          (event.key === 'Delete' || event.key === 'Backspace') &&
          selectedIndexRef.current !== null
        ) {
          event.preventDefault()
          event.stopPropagation()
          deleteSelected()
          return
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
        {toolButton('text', t('draw.text'), <Type className="size-4" aria-hidden="true" />)}
        {toolButton('select', t('draw.select'), <MousePointer2 className="size-4" aria-hidden="true" />)}
        {toolButton('crop', t('draw.crop'), <Crop className="size-4" aria-hidden="true" />)}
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
          disabled={!ready || undoRef.current.length === 0}
          onClick={undo}
        >
          <Undo2 className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          title={t('draw.redo')}
          aria-label={t('draw.redo')}
          className={TOOL_BUTTON}
          disabled={!ready || redoRef.current.length === 0}
          onClick={redo}
        >
          <Redo2 className="size-4" aria-hidden="true" />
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
        <button
          type="button"
          title={t('draw.layers')}
          aria-label={t('draw.layers')}
          aria-pressed={layersOpen}
          className={`${TOOL_BUTTON} ${layersOpen ? 'bg-accent text-accent-foreground' : ''}`}
          onClick={() => setLayersOpen((value) => !value)}
        >
          <Layers className="size-4" aria-hidden="true" />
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
        <select
          aria-label={t('draw.exportFormat')}
          title={t('draw.exportFormat')}
          value={exportFormat}
          onChange={(event) => setExportFormat(event.currentTarget.value as ExportFormat)}
          className="h-7 shrink-0 rounded-md border border-border bg-background px-1 text-xs text-foreground"
        >
          <option value="png">PNG</option>
          <option value="jpeg">JPEG</option>
          <option value="pdf">PDF</option>
        </select>
        <button
          type="button"
          className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40"
          disabled={!ready}
          title={t('draw.downloadImage')}
          onClick={() => void saveImageAction('download')}
        >
          <Download className="size-3.5" aria-hidden="true" />
          {t('draw.downloadImage')}
        </button>
        <button
          type="button"
          className="flex h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground disabled:pointer-events-none disabled:opacity-40"
          disabled={!ready}
          title={t('draw.saveAsImage')}
          onClick={() => void saveImageAction('saveAs')}
        >
          <Save className="size-3.5" aria-hidden="true" />
          {t('draw.saveAsImage')}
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
      {(tool === 'text' || pendingText !== null) && (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1 text-[11px] text-muted-foreground"
          data-twdb-draw-fonts=""
        >
          <label className="flex items-center gap-1">
            <span>{t('draw.fontFamily')}</span>
            <select
              aria-label={t('draw.fontFamily')}
              value={fontFamily}
              onChange={(event) => setFontFamily(event.currentTarget.value as FontFamily)}
              className="h-6 rounded border border-border bg-background px-1 text-[11px] text-foreground"
            >
              <option value="sans">{t('draw.font.sans')}</option>
              <option value="serif">{t('draw.font.serif')}</option>
              <option value="mono">{t('draw.font.mono')}</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            <span>{t('draw.fontSize')}</span>
            <select
              aria-label={t('draw.fontSize')}
              value={fontSizeCss}
              onChange={(event) => setFontSizeCss(Number(event.currentTarget.value))}
              className="h-6 rounded border border-border bg-background px-1 text-[11px] text-foreground"
            >
              {TEXT_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}px
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-label={t('draw.bold')}
            aria-pressed={textBold}
            title={t('draw.bold')}
            className={`h-6 rounded border px-2 text-[11px] ${
              textBold
                ? 'border-foreground bg-accent text-accent-foreground'
                : 'border-border text-muted-foreground hover:bg-accent'
            }`}
            onClick={() => setTextBold((value) => !value)}
          >
            <strong>B</strong>
          </button>
        </div>
      )}
      {tool === 'crop' && (
        <div
          className="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1 text-[11px] text-muted-foreground"
          data-twdb-draw-crop=""
        >
          <span className="min-w-0 flex-1 leading-4">{t('draw.cropHint')}</span>
          <button
            type="button"
            className="rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
            disabled={cropRect === null}
            onClick={() => void applyCrop()}
          >
            {t('draw.applyCrop')}
          </button>
          <button
            type="button"
            className="rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-accent hover:text-accent-foreground"
            onClick={cancelCrop}
          >
            {t('draw.cancelCrop')}
          </button>
        </div>
      )}
      <div className="flex min-h-0 min-w-0 flex-1">
        <div className="relative flex min-h-0 min-w-0 flex-1 items-center justify-center overflow-hidden bg-background p-2">
        <canvas
          ref={canvasRef}
          data-twdb-draw-canvas=""
          aria-label={t('draw.canvas')}
          tabIndex={0}
          className={`block max-h-full max-w-full touch-none select-none rounded-md shadow-lg ${
            tool === 'select' ? 'cursor-default' : tool === 'text' ? 'cursor-text' : 'cursor-crosshair'
          } outline-none focus-visible:ring-2 focus-visible:ring-ring/50`}
          style={{ maxWidth: '100%', maxHeight: '100%' }}
          onPointerDown={onPointerDown}
          onDoubleClick={onDoubleClick}
          onPointerMove={onPointerMove}
          onPointerUp={finishPointer}
          onPointerCancel={finishPointer}
        />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
              {t('draw.loading')}
            </div>
          )}
        </div>
        {layersOpen && (
          <aside
            className="flex w-32 flex-none flex-col overflow-hidden border-l border-border bg-background p-2 text-xs"
            data-twdb-draw-layers={String(historyVersion)}
          >
            <div className="flex items-center justify-between gap-1 text-[11px] font-medium">
              <span>{t('draw.layers')}</span>
              <span className="text-muted-foreground">{strokesRef.current.length}</span>
            </div>
            {strokesRef.current.length === 0 ? (
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                {t('draw.layersEmpty')}
              </p>
            ) : (
              <ul className="mt-1.5 min-h-0 flex-1 space-y-1 overflow-y-auto">
                {strokesRef.current
                  .map((stroke, index) => ({ stroke, index }))
                  .reverse()
                  .map(({ stroke, index }) => (
                    <li
                      key={index}
                      className={`rounded border p-1 ${
                        selectedIndexRef.current === index
                          ? 'border-primary bg-accent'
                          : 'border-border'
                      }`}
                    >
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          title={layerLabel(stroke)}
                          className={`block min-w-0 flex-1 truncate text-left ${
                            stroke.hidden === true ? 'text-muted-foreground line-through' : ''
                          }`}
                          onClick={() => selectLayer(index)}
                        >
                          {layerLabel(stroke)}
                        </button>
                        <button
                          type="button"
                          aria-label={t(stroke.hidden === true ? 'draw.showLayer' : 'draw.hideLayer')}
                          title={t(stroke.hidden === true ? 'draw.showLayer' : 'draw.hideLayer')}
                          aria-pressed={stroke.hidden !== true}
                          className="flex size-4 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                          onClick={() => toggleLayerVisibility(index)}
                        >
                          {stroke.hidden === true ? (
                            <EyeOff className="size-3.5" aria-hidden="true" />
                          ) : (
                            <Eye className="size-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      <div className="mt-0.5 flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={t('draw.moveLayerUp')}
                          title={t('draw.moveLayerUp')}
                          className="h-5 rounded border border-border px-1 text-[11px] leading-none hover:bg-accent disabled:opacity-30"
                          disabled={index === strokesRef.current.length - 1}
                          onClick={() => moveLayer(index, 1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={t('draw.moveLayerDown')}
                          title={t('draw.moveLayerDown')}
                          className="h-5 rounded border border-border px-1 text-[11px] leading-none hover:bg-accent disabled:opacity-30"
                          disabled={index === 0}
                          onClick={() => moveLayer(index, -1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          aria-label={t('draw.removeLayer')}
                          title={t('draw.removeLayer')}
                          className="ml-auto h-5 rounded border border-border px-1 text-[11px] leading-none hover:bg-accent"
                          onClick={() => {
                            selectedIndexRef.current = index
                            deleteSelected()
                          }}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </aside>
        )}
      </div>
      {pendingText !== null && (
        <div
          className="absolute inset-x-2 bottom-10 z-20 flex items-center gap-1 rounded-md border border-border bg-popover p-2 shadow-lg"
          data-twdb-draw-text=""
        >
          <input
            autoFocus
            value={pendingText.value}
            aria-label={t('draw.textPlaceholder')}
            placeholder={t('draw.textPlaceholder')}
            onChange={(event) => {
              const value = event.currentTarget.value
              setPendingText((current) => (current === null ? current : { ...current, value }))
            }}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') {
                event.preventDefault()
                commitPendingText()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setPendingText(null)
              }
            }}
            className="min-w-0 flex-1 rounded border border-border bg-background px-2 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
          />
          <button
            type="button"
            className="shrink-0 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground hover:opacity-90"
            onClick={commitPendingText}
          >
            {t('draw.textAdd')}
          </button>
          <button
            type="button"
            title={t('draw.close')}
            aria-label={t('draw.close')}
            className={TOOL_BUTTON}
            onClick={() => setPendingText(null)}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}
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
  if (stroke.tool === 'text') {
    ctx.font = fontForStroke(stroke)
    ctx.textBaseline = 'top'
    ctx.lineJoin = 'round'
    ctx.lineWidth = Math.max(2, stroke.width * 0.12)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)'
    ctx.strokeText(stroke.text ?? '', stroke.points[0].x, stroke.points[0].y)
    ctx.fillText(stroke.text ?? '', stroke.points[0].x, stroke.points[0].y)
  } else if (stroke.tool === 'pen') {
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

function drawSelection(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  canvasWidth: number,
): void {
  const bounds = strokeBounds(ctx, stroke)
  const pad = Math.max(3, canvasWidth / 120)
  const handleSize = handleHitRadius(canvasWidth)
  ctx.save()
  ctx.strokeStyle = '#3b82f6'
  ctx.lineWidth = Math.max(1.5, canvasWidth / 250)
  ctx.setLineDash([Math.max(5, canvasWidth / 60), Math.max(4, canvasWidth / 80)])
  ctx.strokeRect(
    bounds.x - pad,
    bounds.y - pad,
    bounds.width + pad * 2,
    bounds.height + pad * 2,
  )
  ctx.setLineDash([])
  for (const corner of cornersOf(bounds)) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(corner.x - handleSize / 2, corner.y - handleSize / 2, handleSize, handleSize)
    ctx.strokeRect(corner.x - handleSize / 2, corner.y - handleSize / 2, handleSize, handleSize)
  }
  ctx.restore()
}

function drawCropMask(
  ctx: CanvasRenderingContext2D,
  rect: Bounds,
  canvasWidth: number,
  canvasHeight: number,
): void {
  const x = Math.max(0, Math.min(canvasWidth, rect.x))
  const y = Math.max(0, Math.min(canvasHeight, rect.y))
  const width = Math.max(0, Math.min(canvasWidth - x, rect.width))
  const height = Math.max(0, Math.min(canvasHeight - y, rect.height))
  ctx.save()
  ctx.fillStyle = 'rgba(15, 23, 42, 0.55)'
  ctx.fillRect(0, 0, canvasWidth, y)
  ctx.fillRect(0, y, x, height)
  ctx.fillRect(x + width, y, canvasWidth - x - width, height)
  ctx.fillRect(0, y + height, canvasWidth, canvasHeight - y - height)
  ctx.strokeStyle = '#f8fafc'
  ctx.lineWidth = Math.max(2, canvasWidth / 220)
  ctx.setLineDash([Math.max(6, canvasWidth / 60), Math.max(4, canvasWidth / 90)])
  ctx.strokeRect(x, y, width, height)
  ctx.setLineDash([])
  const handleSize = handleHitRadius(canvasWidth)
  ctx.fillStyle = '#ffffff'
  for (const corner of cornersOf({ x, y, width, height })) {
    ctx.fillRect(corner.x - handleSize / 2, corner.y - handleSize / 2, handleSize, handleSize)
  }
  ctx.restore()
}
