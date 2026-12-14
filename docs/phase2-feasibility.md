# Phase 2 feasibility and blocked items

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2.

The remaining features were checked against the bridge and DOM APIs available
to a third-party DSH Client plugin. Only the following surface exists:

- `globalThis.dshDesktop.browser`: `acquire(workspace)`, `release(lease)`,
  `onOpenRequested(lease, listener)`.
- `<webview>` DOM APIs, including `loadURL`, `executeJavaScript`,
  `sendInputEvent`, `capturePage`, `findInPage`, `stopFindInPage`,
  `insertCSS`, navigation/edit commands, and DOM events such as
  `context-menu` and `found-in-page`.

## Implemented in this batch

| Feature | How |
| --- | --- |
| Omnibox suggestions | Ported original suggestion builder + history matching; persisted history; custom keyboard listbox |
| Find | `webview.findInPage` / `found-in-page` / `stopFindInPage` |
| Viewport presets | Fixed-size guest + CSS transform scaling inside the pane |
| Context menu | Webview `context-menu` DOM event + custom React menu |
| Session profiles | Named workspace keys passed to `bridge.acquire()`; per-process partitions |

## Not achievable with the current bridge alone

### Cookie import and persistent profiles

The bridge does not expose Electron's `session` or `cookies` APIs. A page in the
host renderer can only use `document.cookie` inside an individual guest for the
current origin; that cannot read HttpOnly cookies, cross-site cookies, or a
Chrome/Firefox/Safari cookie database. DSH Desktop creates a random
process-local partition for each workspace key, so cookies and storage are lost
when the app exits.

Required upstream capability: a scoped desktop API for persistent profiles and
cookie import/export (for example `profiles.*` + `cookies.*` limited to a lease's
partition), with validation and same-origin protections.

### CDP-backed agent tools

The original 14 MCP tools use Electron main-process
`webContents.debugger` attached to each guest, a per-tab CDP proxy and the
`agent-browser` binary. The WebviewTag DOM type has no `debugger` member, and
the DSH bridge returns no webContents or arbitrary IPC. A plugin can implement
some automation with `executeJavaScript`, `sendInputEvent` and `capturePage`,
but not the original CDP transport or DevTools emulation.

Host-side DSH tools also need a Host → Client command route. The installed DSH
plugin docs describe Host registration (`ctx.tools.register`) and a right-side
Slot for UI, but no public third-party Host→Client RPC for arbitrary tools; that
would need to be designed or supplied by DSH Desktop alongside a scoped
automation capability.

### Annotation / Grab / Draw (delivered in Phase 3)

This was not a fundamental bridge limitation. Phase 3 ported the original Grab
guest scripts and payload validation, injected the picker with
`executeJavaScript`, captured screenshots with `capturePage`, and added a
host-side annotation tray and draw canvas. Results are inserted into the DSH
chat draft (text via `inputActions.insertText`; PNGs via the DSH conversation
draft attachment controller when available) instead of the original host
`onSendToAgent` callback. See
[`phase3-verification.md`](phase3-verification.md).

## Partial limits of what was delivered

- Viewport presets use CSS only, not `Emulation.setDeviceMetricsOverride`; there
  is no device scale factor or touch emulation.
- Session profiles isolate the current process only. Names persist locally, but
  cookies/storage do not survive restart.
- The omnibox uses the original suggestion builder and keyboard flow but a new
  listbox instead of the original Radix/cmdk popover.
- Cmd/Ctrl+F is handled for focus in the browser chrome. A system-level
  accelerator inside the guest would need a main-process `before-input-event`
  hook; the find button from the tools menu always works.
