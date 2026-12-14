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
  new (items: Record<string, Blob>): unknown
}

/** Copy a PNG blob to the system clipboard when Chromium exposes the async API. */
export async function copyPngBlobToClipboard(blob: Blob): Promise<boolean> {
  try {
    const Item = (globalThis as { ClipboardItem?: ClipboardItemConstructor }).ClipboardItem
    if (Item === undefined || typeof navigator.clipboard?.write !== 'function') return false
    const write = navigator.clipboard.write as (items: unknown[]) => Promise<void>
    await write([new Item({ 'image/png': blob })])
    return true
  } catch (error) {
    console.warn('tw-dsh-browser: could not copy image', error)
    return false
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
