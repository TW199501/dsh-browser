/** Copy plain text, preferring the async clipboard API in the DSH app page. */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Fall through to the legacy path; some embedded origins lack the async API.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.left = '-9999px'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.focus()
    area.select()
    const copied = document.execCommand('copy')
    area.remove()
    return copied
  } catch (error) {
    console.warn('tw-dsh-browser: could not copy text', error)
    return false
  }
}

interface ClipboardItemConstructor {
  new (items: Record<string, Blob | Promise<Blob>>): unknown
}

export interface PngClipboardResult {
  readonly ok: boolean
  readonly method: 'async-api' | 'selection' | 'none'
  readonly error?: string
}

function describeError(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

/**
 * Copy a PNG to the system clipboard. First hand the blob promise to
 * ClipboardItem so the write starts inside the click's transient user
 * activation, then retry with the resolved blob, and finally fall back to
 * selecting an off-screen <img> and using the legacy copy command.
 */
export async function copyPngToClipboardDetailed(
  source: Blob | Promise<Blob | null>,
): Promise<PngClipboardResult> {
  const sourcePromise = Promise.resolve(source)
  const itemPromise = sourcePromise.then((blob) => {
    if (blob === null) throw new Error('PNG encoding returned no blob')
    return blob
  })
  // We may not hand this promise to ClipboardItem at all; avoid an unhandled rejection.
  itemPromise.catch(() => {})
  const Item = (globalThis as { ClipboardItem?: ClipboardItemConstructor }).ClipboardItem
  const clipboard = navigator.clipboard
  const canWrite = clipboard !== undefined && typeof clipboard.write === 'function'
  let asyncError: string | undefined = Item === undefined
    ? 'ClipboardItem unavailable'
    : !canWrite
      ? 'clipboard.write unavailable'
      : undefined
  // Call write through its Clipboard receiver. Extracting the method and
  // invoking it bare throws "Illegal invocation" in Chromium.
  const write = async (item: unknown): Promise<void> => {
    const fn = clipboard.write as (items: unknown[]) => Promise<void>
    await fn.call(clipboard, [item])
  }
  if (Item !== undefined && canWrite) {
    try {
      await write(new Item({ 'image/png': itemPromise }))
      return { ok: true, method: 'async-api' }
    } catch (error) {
      asyncError = describeError(error)
      console.warn('tw-dsh-browser: lazy image clipboard write failed', error)
    }
  }
  let blob: Blob | null = null
  try {
    blob = await sourcePromise
  } catch {
    blob = null
  }
  if (blob === null) return { ok: false, method: 'none', error: asyncError ?? 'PNG encoding failed' }
  if (Item !== undefined && canWrite) {
    try {
      await write(new Item({ 'image/png': blob }))
      return { ok: true, method: 'async-api' }
    } catch (error) {
      asyncError = describeError(error)
      console.warn('tw-dsh-browser: resolved image clipboard write failed', error)
    }
  }
  const selectionCopied = await copyImageBlobViaSelection(blob)
  return selectionCopied
    ? { ok: true, method: 'selection', ...(asyncError === undefined ? {} : { error: asyncError }) }
    : { ok: false, method: 'none', ...(asyncError === undefined ? {} : { error: asyncError }) }
}

export async function copyPngToClipboard(source: Blob | Promise<Blob | null>): Promise<boolean> {
  return (await copyPngToClipboardDetailed(source)).ok
}

export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  return await copyPngToClipboard(blob)
}

async function copyImageBlobViaSelection(blob: Blob): Promise<boolean> {
  const url = URL.createObjectURL(blob)
  const host = document.createElement('div')
  host.setAttribute('data-twdb-copy-image', '')
  host.contentEditable = 'true'
  host.style.cssText =
    'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none;'
  const image = new Image()
  image.alt = 'browser-markup.png'
  image.src = url
  await new Promise<void>((resolve) => {
    let finished = false
    const done = (): void => {
      if (finished) return
      finished = true
      resolve()
    }
    image.addEventListener('load', done, { once: true })
    image.addEventListener('error', done, { once: true })
    setTimeout(done, 500)
  })
  host.appendChild(image)
  document.body.appendChild(host)
  const selection = window.getSelection()
  try {
    const range = document.createRange()
    range.selectNode(image)
    selection?.removeAllRanges()
    selection?.addRange(range)
    return document.execCommand('copy')
  } catch (error) {
    console.warn('tw-dsh-browser: DOM image copy failed', error)
    return false
  } finally {
    selection?.removeAllRanges()
    host.remove()
    URL.revokeObjectURL(url)
  }
}

export async function copyPngDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  const blob = await pngDataUrlToBlob(dataUrl)
  if (blob === null) return false
  return await copyPngBlobToClipboard(blob)
}

export async function pngDataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  try {
    const response = await fetch(dataUrl)
    const blob = await response.blob()
    return blob.type === 'image/png' ? blob : null
  } catch (error) {
    console.warn('tw-dsh-browser: could not decode PNG data URL', error)
    return null
  }
}
