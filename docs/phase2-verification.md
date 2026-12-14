# Phase 2 verification

Date: 2026-12-14 (Asia/Taipei)

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop` profile.
Bundle: `@tw199501/dsh-browser` from the linked checkout `dsh-browser-webview`.

## Build checks

- `pnpm run typecheck` (`tsc --noEmit`) passed.
- `pnpm run build` (Tailwind CSS 4 + esbuild) passed and produced `client.js`.
- `node --check client.js` passed.

## In-app checks

The linked bundle was reloaded with `plugin_manager` `set_plugin` on
`include:tw-dsh-browser` (`application: applied`) and exercised in the real window.

1. **Page load regression** — clicking the omnibox, entering `example.com` and
   pressing Enter loaded `https://example.com/` (AXWebArea `Example Domain`).
2. **Omnibox suggestions** — typing `example` opened a listbox containing a
   search suggestion (`Google 搜尋` subtitle). Typing `example.com` showed the
   direct URL option; ArrowDown marked it selected and Enter navigated to
   `https://example.com/`.
3. **History suggestions** — after loading a page, opening a second internal tab
   and typing `exa` showed both the search suggestion and a history row
   (`Example Domain` with `https://example.com/`). History is stored under the
   original `orca-browser:history:v1` localStorage key.
4. **Find** — Tools menu → Find opened the find bar. Searching `domain` reported
   `1 / 2`; clicking Next advanced to `2 / 2`. After moving focus to a find-bar
   button, Escape closed the bar (the first iteration only handled Escape on the
   input and was fixed).
5. **Viewport preset** — choosing Mobile S in the tools menu changed its
   `aria-checked` state to selected. The guest's accessibility bounds changed to
   roughly 283 × 504 (a 320 × 568 layout scaled to fit the sidebar), and the page
   reflowed to the narrower viewport. The menu marks the current preset.
6. **Context menu** — right-clicking the page area opened the custom menu with
   Copy, Select all, Back, Forward and Reload. After scrolling the page link into
   view, right-clicking `Learn more` also offered **Open link in new tab** and
   **Copy link address**. Choosing Open link in new tab created a third internal
   tab and loaded `https://www.iana.org/help/example-domains` (title `Example
   Domains`), leaving the original tabs intact.
7. **Session profile** — Tools → New session profile created `工作階段 1` and
   selected it; reopening the menu showed **Default** unchecked and
   `工作階段 1` checked. The profile list is persisted in localStorage. Actual
   cookie isolation was not independently measured in this window run; the
   implementation passes a distinct workspace key to `bridge.acquire()` for
   non-default profiles and new tabs inherit the selected profile.
8. **Sidebar state** — the test Orca sidebar tab was closed afterwards and the
   pre-existing Timeline sidebar tab remained available.

## Limits of this verification

- Viewport presets were checked visually and through accessibility bounds. This
  is CSS viewport sizing; CDP device pixel ratio and touch emulation are absent.
- Cmd/Ctrl+F was implemented for focus inside the browser chrome but not
  separately exercised in this run; the menu path was exercised.
- Copy actions for link/page text were not individually verified against the
  system clipboard.
- No screenshot was committed because it would include the user's open
  conversation.
