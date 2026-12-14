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
  'omnibox.searchSubtitle': '{value0} 搜尋',
  'tools.label': '瀏覽器工具',
  'find.open': '在頁面中尋找…',
  'find.placeholder': '在頁面中尋找…',
  'find.previous': '上一個符合項目',
  'find.next': '下一個符合項目',
  'find.close': '關閉尋找',
  'find.noMatches': '沒有符合項目',
  'find.position': '{current} / {total}',
  'viewport.label': '視口大小',
  'viewport.responsive': '符合視窗',
  'viewport.description': '目前以 CSS 尺寸模擬視口；這不是 CDP 裝置模擬。',
  'contextMenu.label': '頁面選單',
  'contextMenu.openLinkNewTab': '在新分頁開啟連結',
  'contextMenu.copyLink': '複製連結網址',
  'contextMenu.openImageNewTab': '在新分頁開啟圖片',
  'contextMenu.copy': '複製',
  'contextMenu.cut': '剪下',
  'contextMenu.paste': '貼上',
  'contextMenu.selectAll': '全選',
  'profile.label': '工作階段 Profile',
  'profile.default': '預設',
  'profile.newLabel': '工作階段 {number}',
  'profile.create': '新增工作階段 Profile',
  'profile.note': 'Profile 僅在本次 DSH 行程內隔離，重啟後會清除；新分頁會使用所選的 Profile。',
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
  'omnibox.searchSubtitle': '{value0} Search',
  'tools.label': 'Browser tools',
  'find.open': 'Find in page…',
  'find.placeholder': 'Find in page…',
  'find.previous': 'Previous match',
  'find.next': 'Next match',
  'find.close': 'Close find',
  'find.noMatches': 'No matches',
  'find.position': '{current} / {total}',
  'viewport.label': 'Viewport size',
  'viewport.responsive': 'Fit to pane',
  'viewport.description': 'The viewport is sized with CSS; this is not CDP device emulation.',
  'contextMenu.label': 'Page menu',
  'contextMenu.openLinkNewTab': 'Open link in new tab',
  'contextMenu.copyLink': 'Copy link address',
  'contextMenu.openImageNewTab': 'Open image in new tab',
  'contextMenu.copy': 'Copy',
  'contextMenu.cut': 'Cut',
  'contextMenu.paste': 'Paste',
  'contextMenu.selectAll': 'Select all',
  'profile.label': 'Session profiles',
  'profile.default': 'Default',
  'profile.newLabel': 'Session {number}',
  'profile.create': 'New session profile',
  'profile.note': 'Profiles are isolated only for this DSH process and reset on restart. New tabs use the selected profile.',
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
  'auto.components.browser.pane.browser.address.bar.suggestions.87fcdd0da9':
    'omnibox.searchSubtitle',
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
