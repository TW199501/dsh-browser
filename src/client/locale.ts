import type { BrowserRendererHost } from '../renderer/host-context'
import type { Translator } from './types'

export const zh = {
  'tab.title': 'Orca 瀏覽器',
  'tab.new': '新分頁',
  'tab.close': '關閉分頁',
  'guide.title': 'Orca 瀏覽器',
  'guide.description': '在右側邊欄開啟多分頁瀏覽器',
  'address.placeholder': '輸入網址或搜尋',
  'address.label': '網址',
  'go': '前往',
  back: '上一頁',
  forward: '下一頁',
  reload: '重新載入',
  stop: '停止載入',
  'webview.label': 'Orca 瀏覽器頁面',
  'start.title': 'Orca 瀏覽器',
  'start.hint': '在網址列輸入網址或搜尋關鍵字開始瀏覽。',
  'unavailable.title': '這個分頁需要 DSH Desktop',
  'unavailable.detail': '目前的 DSH 環境沒有提供 dshDesktop browser bridge，因此無法使用 Electron webview。',
  'error.empty': '請輸入網址。',
  'error.invalid': '這個網址無效。',
  'error.protocol': '只支援 HTTP 與 HTTPS 網址。',
  'error.credentials': '網址不能包含使用者名稱或密碼。',
  'error.load': '頁面載入失敗（{code}）：{description}',
  'error.command': '瀏覽器操作失敗：{message}',
  'error.process': 'webview 的頁面程序已結束。',
  'error.acquire': '取得 webview lease 失敗：{message}',
  'error.attach': '附加 webview 失敗：{message}',
} as const

export type LocaleKey = keyof typeof zh

export const en: Record<LocaleKey, string> = {
  'tab.title': 'Orca browser',
  'tab.new': 'New tab',
  'tab.close': 'Close tab',
  'guide.title': 'Orca browser',
  'guide.description': 'Open a multi-tab browser in the right Sidebar',
  'address.placeholder': 'Search or enter address',
  'address.label': 'Address',
  go: 'Go',
  back: 'Back',
  forward: 'Forward',
  reload: 'Reload',
  stop: 'Stop loading',
  'webview.label': 'Orca browser page',
  'start.title': 'Orca browser',
  'start.hint': 'Search or enter an address to start browsing.',
  'unavailable.title': 'This tab needs DSH Desktop',
  'unavailable.detail': 'This DSH environment does not provide the dshDesktop browser bridge, so the Electron webview is unavailable.',
  'error.empty': 'Enter an address.',
  'error.invalid': 'That address is not valid.',
  'error.protocol': 'Only HTTP and HTTPS addresses are supported.',
  'error.credentials': 'Addresses cannot include a username or password.',
  'error.load': 'Page load failed ({code}): {description}',
  'error.command': 'Browser command failed: {message}',
  'error.process': 'The webview page process ended.',
  'error.acquire': 'Could not acquire a webview lease: {message}',
  'error.attach': 'Could not attach the webview: {message}',
}

/**
 * Original Orca components call their own `translate(key, fallback)` helper.
 * Route the handful we render through this plugin's DSH locale.
 */
const legacyKeyMap: Readonly<Record<string, LocaleKey>> = {
  'browser.navigation.back': 'back',
  'browser.navigation.forward': 'forward',
  'browser.navigation.reload': 'reload',
  'auto.components.browser.pageStrip.close': 'tab.close',
  'auto.components.browser.pageStrip.new': 'tab.new',
}

function interpolateFallback(text: string, vars?: Record<string, string | number>): string {
  if (vars === undefined) return text
  return text.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    Object.hasOwn(vars, name) ? String(vars[name]) : match,
  )
}

/** Adapt this plugin's locale to the small `t` contract the copied chrome expects. */
export function makeLegacyHost(t: Translator): BrowserRendererHost {
  return {
    t(key, fallback, vars) {
      const mapped = legacyKeyMap[key]
      if (mapped !== undefined) return t(mapped, vars)
      return interpolateFallback(fallback, vars)
    },
  }
}
