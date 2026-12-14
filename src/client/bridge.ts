/** Typed access to the DSH Desktop product bridge used by the bundled Browser. */
export interface DesktopBrowserReservation {
  readonly lease: string
  readonly partition: string
}

/**
 * The small surface exposed by `globalThis.dshDesktop.browser`. Main keeps the
 * Electron webContents and approves only webviews that match a live lease.
 */
export interface DesktopBrowserBridge {
  acquire(workspace: string): Promise<DesktopBrowserReservation>
  release(lease: string): Promise<void>
  onOpenRequested(lease: string, listener: (url: string) => void): () => void
}

interface DesktopCarrier {
  readonly protocolVersion?: number
  readonly browser?: DesktopBrowserBridge
}

export const TAB_ID = '@tw199501/dsh-browser'
export const TAB_KIND = 'orca-browser'
export const LOCALE_NAMESPACE = 'twDshBrowser'

/**
 * DSH Desktop keys its process-local browser partition by this string. Using
 * our own account keeps Orca cookies separate from the bundled Browser while
 * still letting every Orca page share one profile during this process.
 */
export const WORKSPACE_KEY = '@tw199501/dsh-browser:default'

export function getDesktopBrowserBridge(): DesktopBrowserBridge | undefined {
  const carrier = (globalThis as { dshDesktop?: DesktopCarrier }).dshDesktop
  if (carrier === undefined || carrier.protocolVersion !== 1) return undefined
  const bridge = carrier.browser
  if (
    bridge === undefined ||
    typeof bridge.acquire !== 'function' ||
    typeof bridge.release !== 'function' ||
    typeof bridge.onOpenRequested !== 'function'
  ) {
    return undefined
  }
  return bridge
}
