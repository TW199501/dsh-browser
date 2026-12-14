import { en, makeLegacyHost, zh } from './locale'
import { OrcaBrowser } from './orca-browser'
import { LOCALE_NAMESPACE, TAB_ID, TAB_KIND } from './bridge'

declare const __TWDB_CSS__: string

interface ClientContext {
  locale: {
    bind: (namespace: string) => (key: string, vars?: Record<string, string | number>) => string
    register: (namespace: string, dictionaries: { zh: Record<string, string>; en: Record<string, string> }) => () => void
  }
  sidebarRightTabs: {
    register: (definition: Record<string, unknown>) => () => void
  }
  slots: {
    inject: (name: string, factory: () => () => void) => void
    register: (options: Record<string, unknown>, component: (...args: never[]) => unknown) => () => void
  }
  effect: (fn: () => (() => void) | void, label?: string) => void
}

export const inject = ['slots', 'locale', 'sidebarRightTabs']

export function apply(ctx: ClientContext): void {
  const t = ctx.locale.bind(LOCALE_NAMESPACE)

  ctx.effect(
    () => ctx.locale.register(LOCALE_NAMESPACE, { zh, en }),
    'tw-dsh-browser: locale',
  )

  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.twDshBrowser = ''
    style.textContent = __TWDB_CSS__
    document.head.appendChild(style)
    return () => style.remove()
  }, 'tw-dsh-browser: styles')

  ctx.effect(
    () =>
      ctx.sidebarRightTabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        multiple: true,
        keepMounted: true,
        title: () => t('tab.title'),
        guide: [
          {
            id: 'new',
            order: 35,
            title: () => t('guide.title'),
            description: () => t('guide.description'),
          },
        ],
      }),
    'tw-dsh-browser: tab type',
  )

  const host = makeLegacyHost(t)
  const Body = () => <OrcaBrowser t={t} host={host} />
  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register(
      { name: 'sidebar.right.pane.tab', key: TAB_ID },
      Body as never,
    ),
  )
}
