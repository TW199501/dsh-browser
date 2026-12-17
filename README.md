# dsh-browser-webview

DSH (DeepSeek Harness) plugin for an Orca-style browser in the right Sidebar.
This repository is a fresh implementation target for the browser; it does not
modify the original `elf-express/dsh-browser` Electron plugin.

## Status: Phase 7 (plugin polish & backup)

Phase 0 proved that a third-party DSH Client plugin can use DSH Desktop's
browser lease bridge and render its own Electron `<webview>` in a right-Sidebar
tab. Phase 1 turned that spike into a multi-tab browser and brought in original
Orca chrome. Phase 2 added omnibox suggestions, find, viewport presets, the
context menu and session profiles. Phase 3 added the client-side Grab, Annotate
and Draw workflows using the original guest selection scripts, webview
`capturePage`, and a host-side annotation/draw UI. Phase 4 adds annotation
editing and URL-keyed persistence, Draw redo/text/select-and-resize tools, and
fixes the image clipboard path. Phase 5 adds Draw font controls, crop, PNG
download/save-as, and closes the Delete-key/swatch verification gaps. Phase 6
adds undoable crops, JPEG/PDF export, double-click text editing and a layer
panel. Phase 7 adds per-layer visibility, JSON backup/merge for annotations and
history, automated regression tests and release documentation. The package
name stays
`@tw199501/dsh-browser` (the DSH entry id); only the repository and checkout
directory are named `dsh-browser-webview`.

## Progress at a glance (v0.7.0)

| Capability | Status | Notes |
| --- | --- | --- |
| Browser UI | **Done** | Multi-tab `<webview>`, omnibox/search, history, Find, viewport presets, context menu. |
| Capture / review | **Done** | Grab, Annotate, Draw, chat-draft handoff and clipboard paths. |
| Draw | **Done** | Pen/arrow/rectangle/text, resize/select, Undo/Redo, crop, fonts, text editing, layers, visibility and PNG/JPEG/PDF export. |
| Local data | **Done** | Annotations and history persist in DSH's `localStorage`; JSON backup/merge is available. |
| Session profiles | **Partial** | Named profiles isolate tabs within the current DSH process; profile names persist, but browser partitions do not. |
| Persistent profiles | **Blocked by DSH Desktop** | The bridge only returns process-local partitions; no durable profile/session API exists. |
| Cookie import | **Blocked by DSH Desktop** | No session-cookie API; HttpOnly cookies and an existing browser cookie database cannot be read or imported. No partial `document.cookie` shim is shipped. |
| CDP / debugger automation | **Blocked by DSH Desktop** | The webview DOM has no `webContents.debugger`; no lease-scoped automation API exists. |
| Host-side agent tools | **Blocked by DSH Desktop** | The browser is Client-only; there is no Host tool or Host→Client command channel. Chat delivery is a user-triggered draft insert. |

### Still implementable without changing DSH

- Optional plugin-only polish: more original chrome details, accessibility/keyboard improvements and additional UI test coverage.
- The four **Blocked by DSH Desktop** rows cannot be completed inside this plugin; concrete API requests are in [`docs/upstream-api-gaps.md`](docs/upstream-api-gaps.md).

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
- **Grab**: **Capture → Grab element** injects the original guest hover/click
  overlay with `webview.executeJavaScript`, returns the selected element's
  sanitized DOM context (validated with the original `clampGrabPayload`), and
  shows it in a result panel. Text can be copied or inserted into the current
  DSH chat draft; the selected element can be captured with `capturePage` and
  attached to that draft as `browser-grab.png`.
- **Annotate**: **Capture → Annotate element** uses the same element picker,
  then opens a comment composer. Added annotations appear in a tray for the
  page (up to the original 20), with inline comment editing and
  intent/priority selects. They are saved on this device by sanitized page URL
  in `localStorage` (`tw-dsh-browser:annotations:v1`), reload with the page, and
  can be removed or cleared, copied, or inserted into the chat draft as the
  original "Design Feedback" Markdown (now also carrying **Priority**).
- **Draw**: **Capture → Draw on screenshot** captures the visible guest with
  `capturePage`, shows a host canvas over the screenshot, and supports pen,
  arrow, rectangle and text-label tools in four colours. Snapshot-based
  undo/redo and clear cover drawing, moves, resizes and deletes. A Select tool
  moves shapes by dragging and shows four corner handles for resizing; Delete
  removes the selected shape. **Add to chat draft** inserts a caption and
  attaches the composed PNG as `browser-markup.png`. Text labels have font
  family, size (16/22/28/36/48px) and bold controls. The **Crop** tool takes a
  drag-selected region with Apply/Cancel; applied crops bake into a new image
  and are undoable/redoable together with the pre-crop image and all shapes.
  **Export format** selects PNG, JPEG or single-page PDF; **Download** and
  **Save as…** use DSH's `fileActions.save` service. Double-clicking a text
  label with the Select tool edits its content and style. The **Layers** panel
  lists shapes, selects them, toggles visibility and moves/deletes entries.
  Hidden layers stay off the canvas and exports; selection, visibility and
  order changes are Undo/Redo snapshots. Text labels resize with the same
  Select-tool corner handles (no separate text-size handle is needed).
- **Backup & restore**: Browser tools has **匯出備份 JSON** /
  **匯入備份 JSON（合併）**. Export uses DSH's `fileActions.save` service. The
  versioned `tw-dsh-browser-backup` v1 file contains URL-keyed annotations and
  browser history only — not cookies, sign-in state or bookmarks (this plugin
  has no bookmark store). Import re-validates and merges by annotation id and
  normalized history URL, preserves local-only entries, and reports counts.
- **Result delivery**: text insertion uses the session-scope `inputActions`
  received by the sidebar slot (`insertText`) and does not submit the message;
  the user reviews the draft and sends it. PNG attachments are feature-detected
  through the conversation draft attachment APIs (`createDrafts` plus
  `addAttachments`). When those are unavailable the text path falls back to
  the clipboard. **Copy image** hands a lazy `ClipboardItem` to
  `navigator.clipboard.write` with its required Clipboard receiver and keeps a
  DOM-selection fallback; a real click placed an image (`PNGf`) on the macOS
  clipboard in the verification run.
- **Responsive height fix**: a responsive guest now fills the pane height; the
  prior vertical centring combined with an auto-height child left the default
  viewport at about 150 px tall. The preset-mode centring is unchanged.

Not implemented yet:

- Cookie import and persistent profiles. DSH Desktop's current bridge exposes
  only `acquire`/`release`/`onOpenRequested`, and its partitions are process
  local; see [`docs/phase2-feasibility.md`](docs/phase2-feasibility.md).
- Browser identity/user-agent switching, downloads/permission UI, search-engine
  picker, the original Radix/cmdk suggestion popover and settings panels.
- Host-side DSH agent tools and the CDP-backed automation layer.
- The original Radix/cmdk suggestion popover, original annotation card layout
  and other optional chrome polish.

## Verified

On 2026-12-15 the Phase 6 bundle was exercised in DSH Desktop 0.3.0-rc.2 on
macOS: double-click text editing, Layers selection and reordering, Crop
Apply→Undo→Redo restoring the uncropped canvas and shapes, JPEG and PDF
downloads (verified on disk: 175×190, single PDF page with `/Im0`), and direct
PDF selection via the native menu. Test exports were removed. Phase 5 checks
(colour swatches, Delete, font controls, PNG Save As) were already verified;
a persisted annotation was found in on-disk Local Storage. A follow-up on
2026-12-15 then fully quit and relaunched DSH Desktop (old app/server/PTC
processes exited; new app/server PIDs and Web GUI port appeared), navigated
back to `https://example.com/`, and found the probe annotation through
**檢視標註（1）** with its text, intent and priority intact. Details are in
[`docs/full-restart-verification.md`](docs/full-restart-verification.md),
[`docs/phase6-verification.md`](docs/phase6-verification.md) and
[`docs/phase5-verification.md`](docs/phase5-verification.md) and
[`docs/phase4-verification.md`](docs/phase4-verification.md) and
[`docs/phase3-verification.md`](docs/phase3-verification.md) and
[`docs/phase2-verification.md`](docs/phase2-verification.md);
the earlier milestones are in
[`docs/phase1-verification.md`](docs/phase1-verification.md) and
[`docs/phase0-verification.md`](docs/phase0-verification.md).

On the same day the Phase 7 bundle was exercised in DSH Desktop: per-layer
hide/show with Undo→Redo, JSON backup export, clearing the page annotation,
re-importing the backup and reopening the restored annotation, and JPEG/PDF
Save As through the native save sheet (617×1336 files, PDF one page with
`/Im0`). Test downloads and annotations were removed. Details are in
[`docs/phase7-verification.md`](docs/phase7-verification.md).

## Build

```bash
pnpm install
pnpm run check   # tsc, version/CHANGELOG check, tests, Tailwind + esbuild, node --check
```

Release steps and the annotated-tag convention are in
[`RELEASING.md`](RELEASING.md); user-facing changes are tracked in
[`CHANGELOG.md`](CHANGELOG.md).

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

1. Request DSH Desktop upstream APIs for persistent named profiles and cookie
   import, and for debugger/automation capabilities (the CDP layer, lease-scoped
   cookie/profile storage). These remain blocked by the bridge; see
   [`docs/upstream-api-gaps.md`](docs/upstream-api-gaps.md).
2. When those APIs exist, add Host-side DSH tools and a Host/Client command
   channel for agent control, with the CDP limitation documented in the
   feasibility note.
3. Optional local polish: more original chrome details and accessibility /
   keyboard improvements.

## License and attribution

Original code and notice from `elf-express/dsh-browser` are reused under the
MIT license; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). Orca-derived
portions retain their original copyright. New implementation additions are
Copyright (c) 2026 TW199501.
