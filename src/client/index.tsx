import { en, makeLegacyHost, zh } from './locale'
import { OrcaBrowser } from './orca-browser'
import { LOCALE_NAMESPACE, TAB_ID, TAB_KIND } from './bridge'
import type { DshInputActions } from './types'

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
  get?: (name: string) => unknown
}

interface ConversationAttachmentController {
  createDrafts: (
    sessionId: string,
    files: readonly File[],
    uploadImages: boolean,
  ) => readonly { id: unknown }[]
  releaseDraftAttachments: (drafts: readonly unknown[]) => void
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
  const Body = (slotProps: { inputActions?: DshInputActions; sessionId?: string }) => {
    const inputActions = slotProps?.inputActions
    const onAttachImage = async (blob: Blob, name: string): Promise<boolean> => {
      const conversation = ctx.get?.('conversation') as ConversationAttachmentController | undefined
      if (
        conversation === undefined ||
        typeof conversation.createDrafts !== 'function' ||
        inputActions?.addAttachments === undefined ||
        typeof slotProps?.sessionId !== 'string'
      ) {
        return false
      }
      try {
        const file = new File([blob], name, { type: blob.type || 'image/png' })
        const drafts = conversation.createDrafts(slotProps.sessionId, [file], false)
        if (drafts.length === 0) return false
        if (!inputActions.addAttachments(drafts.map((draft) => draft.id))) {
          conversation.releaseDraftAttachments(drafts)
          return false
        }
        return true
      } catch (error) {
        console.warn('tw-dsh-browser: could not attach the screenshot to the chat draft', error)
        return false
      }
    }
    return (
      <OrcaBrowser
        t={t}
        host={host}
        inputActions={inputActions}
        onAttachImage={onAttachImage}
      />
    )
  }
  ctx.slots.inject('sidebar.right.pane.tab', () =>
    ctx.slots.register(
      { name: 'sidebar.right.pane.tab', key: TAB_ID },
      Body as never,
    ),
  )
}
