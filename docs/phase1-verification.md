# Phase 1 verification

Date: 2026-12-14 (Asia/Taipei)

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop` profile

Bundle: `@tw199501/dsh-browser@0.1.0` (local linked checkout)

## Build checks

- `pnpm run typecheck` (`tsc --noEmit`) passed.
- `pnpm run build` (Tailwind CSS 4 then esbuild, wrapped as a DSH
  `window.__ModuleLoader__.load` module) passed.
- `node --check client.js` passed.
- Rebuilding produced identical `client.js` and CSS hashes.

## In-app checks

1. **Reload** — after rebuilding, `plugin_manager` `set_plugin` on
   `include:tw-dsh-browser` reported `application: applied`. The live module was
   the rebuilt Phase 1 client (confirmed by the multi-tab UI below).
2. **Guide and start state** — a new right-Sidebar tab → guide showed
   **Orca 瀏覽器**. Selecting it opened a tab with the ported Orca tab strip
   (**新分頁**, close, plus), navigation row (Back, Forward, Reload, address
   input) and the new-tab screen. The address input held focus on first open.
3. **First navigation** — entering `https://example.com/` loaded an
   `AXWebArea` with URL `https://example.com/`; the tab title became
   `Example Domain`, and the address input showed the normalized URL. Back was
   disabled after this first page (the synthetic `about:blank#<lease>` entry is
   cleared after the first real commit).
4. **History** — after navigating to `https://example.org/`, Back returned to
   `https://example.com/` (disabled Back, enabled Forward) and Forward returned
   to `https://example.org/`. The URL field and guest URL matched each step.
5. **Two internal tabs** — the plus button added a second **新分頁**, focused
   its empty address input, and loaded `https://example.com/`. Selecting the
   first tab showed `https://example.org/` in the address field and as the
   active guest URL; selecting the second showed `https://example.com/`. Both
   tab titles and close buttons remained in the strip.
6. **Close and replace** — closing the first internal tab left the second tab
   active and its page usable. Reload on it kept `https://example.com/` loaded.
   Closing the last internal tab produced a fresh focused **新分頁** with the
   new-tab hint and its own lease-backed webview.
7. **Restore user state** — closing the DSH sidebar's Orca browser tab selected
   the previously open 時間軸 tab again.

## Limits of this verification

- The test pages were `example.com` and `example.org`; both share the title
  `Example Domain`, so tab switching was confirmed by the URL field and the
  active `AXWebArea` URL rather than by distinct tab titles.
- Popup-to-tab forwarding is implemented through `onOpenRequested` but was not
  separately exercised in this window run.
- The main-process lease map was not instrumented. Release is implemented in
  the page hook's unmount cleanup and tab-close paths completed without a visible
  error.
- Rendered plugin-manager detail metadata was not opened in this run.
- No screenshot was committed because it would include the user's open
  conversation.
