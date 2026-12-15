# Upstream API gaps — DSH Desktop 0.3.0-rc.2

This note records the concrete DSH Desktop capabilities that a third-party
Client plugin cannot supply itself. It is the follow-up request for the
remaining parity items: persistent profiles / cookie import, CDP automation,
and Host-side agent tools.

## What the installed bridge exposes

`globalThis.dshDesktop.browser` currently exposes only:

```ts
acquire(workspace: string): Promise<{ lease: string; partition: string }>
release(lease: string): Promise<void>
onOpenRequested(lease: string, listener: (url: string) => void): () => void
```

The `<webview>` DOM element adds `executeJavaScript`, `sendInputEvent`,
`capturePage`, `findInPage`, navigation and `context-menu` events. It does not
expose `webContents.debugger`, Electron's `session.cookies`, arbitrary IPC, or a
durable partition.

## Phase 6 recheck — 2026-12-15

The installed `DesktopBrowserBridge` type was re-read after the Harness restart:
it still has exactly `acquire`, `release` and `onOpenRequested`. DSH's
user-actions guidance describes a Host operation plus a Client→Host session
command (`ctx.remote.commands.execute()`); no public Host→Client call was found
for driving a browser tab from a Host agent tool.

A limited `document.cookie` import (current origin, non-HttpOnly cookies) was
considered and deliberately not shipped as “Cookie import”: it cannot read an
existing browser's cookie database, cannot set HttpOnly cookies, and would
misrepresent login portability while storing credentials in plugin storage.
The full profile / cookie and debugger requests remain as specified below.

## 1. Persistent browser profiles and cookie import

### Needed behaviour

- A user-named browser profile maps to a lease partition whose cookies and
  storage survive a DSH Desktop restart.
- A profile belongs to a DSH profile/session scope; it must not silently expose
  another workspace's cookies.
- The client can import a validated set of cookies into that lease's partition
  (for example from the bundled original Electron browser's export), and can
  clear a profile's state.
- The desktop owns the durable storage. A client cannot open cookie databases
  or arbitrary Electron sessions itself.

### Possible surface

```ts
type BrowserProfileId = string
type CookieInput = {
  domain: string
  name: string
  value: string
  path?: string
  secure?: boolean
  httpOnly?: boolean
  sameSite?: 'unspecified' | 'no_restriction' | 'lax' | 'strict'
  expirationDate?: number
}

interface PreviewProfile {
  id: BrowserProfileId
  workspace: string
  name: string
  createdAt: string
}

dshDesktop.browser.profiles.list(): Promise<PreviewProfile[]>
dshDesktop.browser.profiles.create(input: { workspace: string; name: string }): Promise<PreviewProfile>
dshDesktop.browser.profiles.remove(id: BrowserProfileId): Promise<void>
dshDesktop.browser.acquire(input: {
  workspace: string
  profileId?: BrowserProfileId
}): Promise<{ lease: string; partition: string; profileId?: BrowserProfileId }>
dshDesktop.browser.cookies.import(lease: string, cookies: CookieInput[]): Promise<{
  imported: number
  rejected: Array<{ index: number; reason: string }>
}>
dshDesktop.browser.cookies.clear(lease: string): Promise<void>
```

The implementer should choose the exact names; the requirements are stable
profile identity, restart persistence, lease/session scope, validation and a
cookie import/clear verb. It should also flush storage on graceful exit so a
partition is usable immediately after restart.

### Current plugin state

`src/client/profiles.ts` persists profile **names** and gives each profile a
distinct workspace key (`<workspace>:profile:<id>`). DSH creates a random,
process-local partition per workspace key, so cookies and site storage vanish
when DSH Desktop exits. No cookie import is attempted.

## 2. CDP / debugger automation

### Needed behaviour

The original 14 agent tools use Chromium DevTools Protocol against the guest:
DOM snapshot/interaction, navigation, emulation, network observation, etc.
Those need a lease-scoped debugger session controlled by DSH main, not raw
access to Electron internals in the renderer sandbox.

### Possible surface

```ts
type CdpSession = {
  send(method: string, params?: unknown): Promise<unknown>
  onEvent(listener: (event: { method: string; params?: unknown }) => void): () => void
  detach(): Promise<void>
}

dshDesktop.browser.attachDebugger(
  lease: string,
  options?: { domains?: string[] },
): Promise<CdpSession>
```

It should be bound to one lease, end automatically on release/navigation to a
new document if that is the chosen policy, support at least
`Page`/`DOM`/`Runtime`/`Network`/`Emulation`, and reject or selectively allow
CDP methods that escape the guest (for example `Browser.*` system commands).
The host should show that debugging is active and make the permission model
explicit. With such a session, device metrics/touch emulation and the original
automation layer can be revisited.

### Current plugin state

Viewport presets are CSS sizing + transform only. Find uses `findInPage`.
There is no CDP connection and no `webContents.debugger` member on the
WebviewTag DOM API.

## 3. Host-side agent tools and a Host → Client command channel

### Needed behaviour

DSH Host plugins can register tools, but the browser pages live in the
session-scoped Client tab that this plugin owns. A host tool needs a supported
way to address that Client instance and get a structured response (including
screenshots or selected-element context) without private IPC.

A minimal route would be a session-scoped request/response channel:

```ts
// Client registration (conceptual)
ctx.clientCommands.register('tw-dsh-browser', async (command, input, signal) => …)

// Host tool handler
ctx.tools.register({
  name: 'browser_annotate',
  async execute(call, args) {
    const tab = await call.clientRequest({
      capability: 'tw-dsh-browser',
      sessionId: call.sessionId,
      command: 'grab',
      input: args,
      signal: call.signal,
    })
    return formatResult(tab)
  },
})
```

It must carry the session identity, cancellation/deadlines, structured data and
image/file results the Agent can consume. A capability handshake should let the
client expose the active browser tabs and operations, while the user keeps the
final say when an agent drives their UI. Without this channel the original tool
surface cannot be ported even if CDP becomes available.

### Current plugin state

No Host entrypoint is implemented (`index.js` is `export function apply() {}`).
The browser is client-only; agent-visible delivery currently means inserting
text/images into the reviewer's DSH chat draft from the browser UI.

## Order of work

1. **Persistent profiles + cookies** gives the largest user-visible parity
   gain and can be specified independently of automation.
2. **Debugger/CDP** enables more faithful viewport, interaction and automation,
   but still needs item 3 before it is callable as Host tools.
3. **Host → Client channel** unlocks the original agent tool surface and can
   also host non-CDP commands (`grab`, `annotate`, `draw`) built in this
   plugin.
