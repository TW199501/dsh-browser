# dsh-browser

DSH (DeepSeek Harness) plugin for an Orca-style browser in the right Sidebar.
This repository is a fresh implementation target for the browser; it does not
modify the original `elf-express/dsh-browser` Electron plugin.

## Status: Phase 1

Phase 0 proved that a third-party DSH Client plugin can use DSH Desktop's
browser lease bridge and render its own Electron `<webview>` in a right-Sidebar
tab. Phase 1 turns that spike into a small multi-tab browser and starts bringing
in the original Orca chrome.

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

Not implemented yet:

- The rest of the original renderer: full address-bar suggestions/edit sessions,
  browser history UI, search-engine picker, profiles/session manager, cookie
  import, browser identity/user-agent switching, viewport presets, find, custom
  context menus, downloads/permission UI, annotation/Grab/Draw, and settings.
- Persistent profiles: DSH Desktop's leased partitions live for the current
  process only.
- Host-side DSH tools and the CDP-backed agent automation.

## Verified

On 2026-12-14 the Phase 1 bundle was reloaded into DSH Desktop 0.3.0-rc.2 on
macOS and exercised through the real app window. Navigation, history Back and
Forward, reload, creating two internal tabs, switching between them with
independent URLs, closing an internal tab, closing the last internal tab, and
restoring the previously open Timeline sidebar tab all behaved as expected.
Details are in [`docs/phase1-verification.md`](docs/phase1-verification.md);
the earlier bridge spike is in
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

1. Port more of the original renderer (omnibox suggestions, toolbars/menus,
   error/retry UI) once the adapter surface it needs is implemented.
2. Add Host-side DSH tools and a Host/Client command channel for agent control.
3. Decide which Desktop-only capabilities need an upstream DSH extension API:
   persistent named profiles, cookie import, debugger-based viewport/DevTools,
   and CDP-backed automation.

## License and attribution

Original code and notice from `elf-express/dsh-browser` are reused under the
MIT license; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Orca-derived
portions retain their original copyright. New implementation additions are
Copyright (c) 2026 TW199501.
