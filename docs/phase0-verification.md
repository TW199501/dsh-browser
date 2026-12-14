# Phase 0 verification

Date: 2026-12-14 (Asia/Taipei)  
Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop` profile
Bundle: `@tw199501/dsh-browser@0.0.1`

## Result

The third-party DSH Client plugin successfully used DSH Desktop's leased
webview bridge from its own right-Sidebar tab. No DSH Desktop files were edited.

## Evidence

1. **Installation** — `plugin_manager` `install_bundle` with the local checkout
   path reported `application: applied`, bundle `@tw199501/dsh-browser`,
   version `0.0.1`.
2. **Client registration** — `cordis_inspect` `Slots.listSubTree` for
   `sidebar.right.pane.tab` listed an active occupant with key
   `@tw199501/dsh-browser`, registered by the plugin.
3. **Guide entry** — after opening a new right-Sidebar tab, the guide showed
   the **Orca 瀏覽器** entry contributed by this plugin.
4. **Lease-backed page** — selecting the entry opened the Orca 瀏覽器 tab and
   attached an Electron `<webview>`; the accessibility tree then contained an
   `AXWebArea` named `Example Domain` with URL `https://example.com/`.
5. **Navigation** — editing the address field and pressing Enter navigated to
   `https://example.org/` (AXWebArea `Example Domain`, URL
   `https://example.org/`). The Back button returned to
   `https://example.com/`; Forward returned to `https://example.org/`; Reload
   kept `https://example.org/` loaded.
6. **Unmount** — closing the Orca tab from its tab menu removed the tab and
   collapsed the sidebar without a visible error. The body's cleanup calls
   `bridge.release(lease)`. Direct instrumentation of the main-process lease
   map was not performed in this spike.
7. **Restore** — the user's previously open 時間軸 tab was restored afterwards
   from the guide.

## Notes and limits

- `dshDesktop.browser` is exposed only in the DSH Desktop application main
  frame (`dsh-app://app/`) and only when `protocolVersion === 1`. The Web
  profile has no lease bridge and the tab shows an unavailable message there.
- The bridge is the one used by the bundled Browser; it is not listed as a
  public third-party plugin API in the installed documentation. It currently
  authenticates the main-window renderer rather than a plugin identity, and
  the installed main process rejects unleased or mismatched `<webview>`
  attachments.
- DSH forces leased guests to stay sandboxed with context isolation, blocks
  downloads and permission requests, and disables guest DevTools in packaged
  builds. Persistent named profiles, cookie import, viewport emulation via the
  Electron debugger, and CDP agent automation therefore remain outside this
  Phase 0 adapter.
- The screenshot of the verification was not committed; it would include the
  user's open conversation.
