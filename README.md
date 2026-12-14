# dsh-browser-webview

DSH (DeepSeek Harness) plugin for an Orca-style browser in the right Sidebar.
This repository is a fresh implementation target for the browser; it does not
modify the original `elf-express/dsh-browser` Electron plugin.

## Status: Phase 2 (client-side batch)

Phase 0 proved that a third-party DSH Client plugin can use DSH Desktop's
browser lease bridge and render its own Electron `<webview>` in a right-Sidebar
tab. Phase 1 turned that spike into a multi-tab browser and brought in original
Orca chrome. Phase 2 adds more of the original browser behaviour that can be
implemented with the leased webview on the Client side. The package name stays
`@tw199501/dsh-browser` (the DSH entry id); only the repository and checkout
directory are named `dsh-browser-webview`.

Implemented in this snapshot:

- TypeScript/TSX sources built with esbuild and Tailwind CSS 4 into a single
  DSH Client module (`client.js`). The built file is committed.
- A right-Sidebar tab type, `orca-browser`, with a guide entry.
- Multiple internal browser tabs per sidebar tab: new tab, select, close, and a
  fresh-tab replacement when the last one closes. Each page owns one lease and
  one `<webview>`; inactive pages stay mounted and invisible so history and
  form state survive switching.
- Address bar backed by the original browser URL/search normalization, plus
  back, forward, reload, and stop controls.
- Page title, URL, favicon, loading, and load-error state. Popup requests
  approved by DSH main open as a new internal tab.
- Ported from the original Orca browser source (MIT, see `NOTICE`):
  `BrowserPageStrip` (with an optional new-tab button added),
  `BrowserNavigationControlRow`, `Button`, the i18n helper, favicon helper, and
  the shared URL/type helpers it needs.
- English and Traditional Chinese copy. The copied Orca chrome is wired back to
  this plugin's DSH locale through the original `translate` host contract.
- Style isolation: Tailwind theme/utilities only (no global preflight), with
  shadcn-style semantic colors mapped onto DSH theme tokens.
- **Omnibox suggestions**: the original `browser-address-bar-suggestions` and
  history-matching code now powers a keyboard-navigable suggestion list. Browser
  history is persisted in `localStorage` under the original
  `orca-browser:history:v1` key. Known URLs and search suggestions both appear.
- **Find**: a themed find bar uses the webview's native `findInPage` session,
  shows active/total matches, supports previous/next and Escape, and is also
  available from the browser tools menu. Cmd/Ctrl+F opens it when focus is in
  the browser chrome.
- **Viewport presets**: the original mobile/tablet/laptop/desktop presets resize
  and scale the guest inside the pane. This is CSS viewport sizing, not CDP
  device emulation, so devicePixelRatio and touch emulation are not reproduced.
- **Context menu**: a custom menu built from the webview `context-menu` event
  offers link/image actions, copy/cut/paste/select-all, back, forward and reload.
- **Session profiles**: named profiles in the tools menu select a different
  DSH lease workspace key for new tabs, giving each profile a separate partition
  for the current DSH process. Profile names are stored in `localStorage`.

Not implemented yet:

- Cookie import and persistent profiles. DSH Desktop's current bridge exposes
  only `acquire`/`release`/`onOpenRequested`, and its partitions are process
  local; see [`docs/phase2-feasibility.md`](docs/phase2-feasibility.md).
- Browser identity/user-agent switching, downloads/permission UI, search-engine
  picker, the original Radix/cmdk suggestion popover and settings panels.
- Annotation, Grab and Draw (a larger renderer + guest-script port).
- Host-side DSH agent tools and the CDP-backed automation layer.

## Verified

On 2026-12-14 the Phase 2 bundle was reloaded into DSH Desktop 0.3.0-rc.2 on
macOS and exercised through the real app window: omnibox suggestions, persisted
history suggestions, find with match counts and Escape, a scaled mobile
viewport, link/page context menus (including opening a link in a new internal
tab) and a named session profile. Phase 1 navigation, multi-tab switching and
close behaviour still worked. Details are in
[`docs/phase2-verification.md`](docs/phase2-verification.md);
the earlier milestones are in
[`docs/phase1-verification.md`](docs/phase1-verification.md) and
[`docs/phase0-verification.md`](docs/phase0-verification.md).

## Build

```bash
pnpm install
pnpm run check   # tsc --noEmit, then Tailwind + esbuild, then node --check client.js
```

`client.js` is generated from `src/client/index.tsx` and the ported files under
`src/renderer` and `src/shared`. Edit the sources, not the generated bundle.
The build inlines the compiled CSS and bundles the UI libraries; React,
`react/jsx-runtime`, `react-dom` and `react-dom/client` stay external and come
from DSH's browser module table.

## Install locally

Keep this directory at its checkout path; DSH links local bundle directories
instead of copying them.

1. Open **Plugins** in DSH Desktop > **Add plugin** > choose this local directory
   (or use the `plugin_manager` `install_bundle` action with this path).
2. Open a Session, expand the right Sidebar, and pick **Orca browser** in the
   guide. In Chinese the entry is **Orca 瀏覽器**.

The tab only works in DSH Desktop. In the Web profile there is no
`dshDesktop.browser` bridge and the tab shows an explanation instead.

## Architecture

- `package.json` `dsh.bundle.patch` inserts the plugin row; `dsh.client` exposes
  `client.js` as a loadable Client module.
- The Client module registers the tab type with
  `ctx.sidebarRightTabs.register({ id, kind, multiple, keepMounted, title, guide })`
  and its body in the keyed `sidebar.right.pane.tab` slot.
- `src/client/use-leased-webview.ts` calls
  `dshDesktop.browser.acquire(workspaceKey)`. DSH main only attaches a
  `<webview>` when its `src` is `about:blank#<lease>` and its `partition`
  equals the lease's partition. The helper owns navigation commands, guest
  events, popup requests from `onOpenRequested`, and `release(lease)` on unmount.
- `src/client/orca-browser.tsx` owns the internal tab list, address bar and
  status chrome. Every page gets its own webview inside the single DSH sidebar
  tab; switching internal tabs does not recreate the DSH sidebar tab.

`dshDesktop.browser` is the bridge DSH Desktop's bundled Browser uses. It is
versioned by `dshDesktop.protocolVersion === 1` but is not listed as a public
third-party plugin API in DSH's plugin documentation. The plugin feature-detects
it, and future DSH releases still need re-verification.

## Next steps

1. Port annotation/Grab/Draw using `executeJavaScript` + `capturePage`.
2. Add Host-side DSH tools and a Host/Client command channel for agent control,
   with the CDP limitation documented in the feasibility note.
3. Decide which Desktop-only capabilities need an upstream DSH extension API:
   persistent named profiles, cookie import, debugger-based viewport/DevTools,
   and CDP-backed automation.

## License and attribution

Original code and notice from `elf-express/dsh-browser` are reused under the
MIT license; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Orca-derived
portions retain their original copyright. New implementation additions are
Copyright (c) 2026 TW199501.
