# dsh-browser

DSH (DeepSeek Harness) plugin for an Orca-style browser in the right Sidebar.
This repository is a fresh implementation target for the browser; it does not
modify the original `elf-express/dsh-browser` Electron plugin.

## Status: Phase 0 feasibility spike

The goal of Phase 0 is to prove that a third-party DSH Client plugin can use DSH
Desktop's browser lease bridge and render its own Electron `<webview>` in a
right-Sidebar tab.

Implemented in this snapshot:

- DSH bundle manifest and insertion patch (`@tw199501/dsh-browser`).
- A right-Sidebar tab type, `orca-browser`, with a guide entry.
- Lease acquisition through `globalThis.dshDesktop.browser.acquire()`.
- `<webview>` creation with the approved partition and `about:blank#<lease>`.
- Address bar, back, forward, reload, page title/URL state, and load errors.
- Release of the lease when the tab body unmounts.
- English and Traditional Chinese copy.

Not implemented yet:

- Orca's original renderer, multi-profile manager, cookie import, user-agent and
  viewport controls, annotation/Grab/Draw, or agent tools.
- Persistent profiles: DSH Desktop's leased partitions live for the current
  process only.

## Verified

On 2026-12-14 this bundle was installed into a local DSH Desktop
0.3.0-rc.2 (macOS) and exercised through the real app window. The guide showed
the **Orca 瀏覽器** entry, the tab loaded `https://example.com/`, the address
bar navigated to `https://example.org/`, and back, forward and reload all
returned the expected page. Closing the tab unmounted the body and collapsed
the sidebar. Details are in
[`docs/phase0-verification.md`](docs/phase0-verification.md).

## Install locally

Keep this directory at its checkout path; DSH links local bundle directories
instead of copying them.

1. Open **Plugins** in DSH Desktop > **Add plugin** > choose this local directory
   (or use the `plugin_manager` `install_bundle` action with this path).
2. Open a Session, expand the right Sidebar, and pick **Orca browser** in the
   guide. In Chinese the entry is **Orca 瀏覽器**.

The tab only works in DSH Desktop. In the Web profile there is no
`dshDesktop.browser` bridge and the tab shows an explanation instead.

## How the spike uses DSH

- The `package.json` `dsh.bundle.patch` inserts the plugin row, and
  `dsh.client` makes `client.js` a loadable Client module.
- `client.js` registers the tab type with
  `ctx.sidebarRightTabs.register({ id, kind, multiple, keepMounted, title, guide })`
  and its body in the keyed `sidebar.right.pane.tab` slot.
- A body calls `dshDesktop.browser.acquire(workspaceKey)` to get a lease and a
  partition. DSH's main process only attaches a `<webview>` when its `src` is
  `about:blank#<lease>` and its `partition` equals the lease's partition.
- `onOpenRequested` forwards approved popup URLs; this spike navigates the
  current tab for them. `release(lease)` runs on unmount.

`dshDesktop.browser` is the bridge DSH Desktop's bundled Browser uses. It is
versioned by `dshDesktop.protocolVersion === 1` but is not listed as a public
third-party plugin API in DSH's plugin documentation. This spike pins nothing
about future DSH releases; a feature-detect guards the bridge.

## Next steps

1. Confirm the Phase 0 behavior on the packaged DSH Desktop 0.3.0-rc.2.
2. Port the original renderer UI and replace `window.browserAPI` with a
   lease-backed adapter.
3. Decide which Desktop-only capabilities need an upstream DSH extension API:
   persistent named profiles, cookie import, debugger-based viewport/DevTools,
   and CDP-backed agent automation.
4. Add Host-side DSH tools and the Host/Client command channel.

## License

This is a new implementation. When code from `elf-express/dsh-browser` or Orca
is reused later, keep their MIT license and NOTICE attributions.
