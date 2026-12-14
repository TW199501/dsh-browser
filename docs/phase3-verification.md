# Phase 3 verification — Grab, Annotate and Draw

Date: 2026-12-14 (Asia/Taipei)

> Phase 4 follow-up: the intent/priority and persistence limits below were
> added in Phase 4, and the image-clipboard failure was tracked to an unbound
> `navigator.clipboard.write` call and fixed. See
> [`phase4-verification.md`](phase4-verification.md). The notes below describe
> what Phase 3 itself verified.

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile. Bundle: `@tw199501/dsh-browser` from the linked checkout
`dsh-browser-webview`. Branch: `feat/phase3-annotations-grab-draw`.

## What was added

- Ported the original Grab guest scripts (`grab-guest-*`) and the original
  payload clamp + annotation Markdown formatter. The host calls them through
  `<webview>.executeJavaScript` and receives the selected element context.
- A Capture section in the browser tools menu:
  **Capture → Grab element**, **Annotate element**, **Draw on screenshot**, and
  **View annotations (n)** when the active page has annotations.
- Grab result panel: summary/selector, **Add to chat draft**, **Copy text**,
  **Attach screenshot to chat**.
- Annotate composer and in-memory annotation tray: comment per selected element,
  remove/clear, copy Markdown, add Markdown to the chat draft.
- Draw overlay: screenshot from `capturePage`; pen, arrow and rectangle tools;
  four colours; undo and clear; copy image attempt; caption + PNG attachment to
  the chat draft.
- `useLeasedWebview` gained `executeJavaScript` and `captureScreenshot`
  (CSS-pixel crop using the measured guest/bitmap scale).
- Responsive-viewport height fix (see check 7).

## Build checks

- `pnpm run typecheck` (`tsc --noEmit`) passed.
- `pnpm run build` (Tailwind CSS 4 + esbuild) passed and produced `client.js`.
- `node --check client.js` passed.

## In-app checks

The linked bundle was reloaded with `plugin_manager` `set_plugin` on
`include:tw-dsh-browser` (`application: applied`) and exercised in the real
window on `https://example.com/`.

1. **Grab pick** — Tools → **Capture → Grab element** showed the selection
   banner. Moving the pointer over the page drew the original `p` highlight;
   clicking selected `p:nth-of-type(1)` and opened the “Element grabbed” panel
   with selector, text and dimensions.
2. **Grab → chat draft** — **Add to chat draft** inserted
   `Attached browser context from https://example.com/ … Selected element: p …`
   into the DSH composer. The status said the text had been added to the chat
   draft. The draft was not submitted.
3. **Grab screenshot** — **Attach screenshot to chat** captured the selected
   rect with `capturePage`, cropped it, and added a pending image named
   `browser-grab.png` to the composer attachment rail. The composer AX tree
   exposed the `AXImage` with a `blob:dsh-app://…` URL and a
   “Remove image browser-grab.png” control. The attachment was removed again
   after the check.
4. **Annotate** — Tools → **Capture → Annotate element**, selecting the same
   paragraph, opened the comment composer. Entering
   `請把這段文字的語氣改得更正式。` and pressing **Add annotation** produced a
   tray showing **Annotations (1)** with the comment. **Copy Markdown** reported
   “Text copied to clipboard”. **Add to chat draft** inserted the original
   “Design Feedback” Markdown: URL, selector, bounds, nearby text, computed
   styles, HTML and `**Feedback:** 請把這段文字的語氣改得更正式。`. The tray
   and draft were cleared afterwards.
5. **Draw** — Tools → **Capture → Draw on screenshot** showed a canvas over the
   visible page screenshot. A pen drag made a red stroke across the example
   paragraph; **Undo** removed it (checked by screenshot).
6. **Draw → chat draft** — After drawing again, **Add to chat draft** inserted
   `Screenshot markup from https://example.com/ … Image: browser-markup.png
   (299x700)` and added an `AXImage` attachment named `browser-markup.png` to
   the composer. The overlay status read “Added to the chat draft with the
   screenshot attached.” The attachment and draft text were removed again.
7. **Responsive height fix** — Before the fix, the default responsive guest's
   `AXWebArea` was `299 × 150` with blank space above it; the frame used
   `items-center` while the preset-free child had auto height. Removing the
   vertical centring for the responsive path changed the same page's
   `AXWebArea`/`Orca browser page` bounds to `299 × 700`, filling the available
   pane. A Mobile-S preset still centres its fixed-size, scaled container.
8. **Cancel** — Arming Grab again showed the banner; pressing Escape removed it
   and produced no error banner.
9. **Re-arm** — Starting Annotate directly while a Grab result panel was still
   open successfully tore down the previous overlay and armed a new picker.
10. **Cleanup** — Test text, the queued follow-up and both pending image
    attachments were removed from the DSH composer; no message was submitted.
    The example.com page remained open for the final state check.

## Testing notes

- CUA's window-directed click does not produce a guest `pointermove`. The guest
  overlay's hover target is therefore null if a test clicks without first
  moving the pointer; the original `await click` script treats that as a
  cancelled selection. In the real window a physical mouse move before the
  click sets the hover target and selection succeeds. The successful checks
  above used a real system-pointer move for the hover.
- The captured screenshots included the user's conversation and were not
  committed.
- The Draw “Copy image” route reported a failure in this window. Phase 4 found
  that the helper had detached `navigator.clipboard.write` from its Clipboard
  receiver, causing `Illegal invocation`; calling it with the receiver fixed
  the issue. The verified screenshot delivery path in Phase 3 was the
  attachment draft: the conversation controller created an inline image draft
  with `createDrafts(…, uploadImages = false)` and the slot's
  `inputActions.addAttachments` added its id. This is feature-detected; when it
  is unavailable the text falls back to the clipboard.

## Limits / not exercised in this run

- The simplified annotation UI does not expose the original intent/priority
  pickers. Annotations are in-memory only and clear when the page URL changes;
  they do not survive a plugin reload or DSH restart.
- Draw implements pen, arrow, rectangle, four colours, undo and clear. Only pen
  and undo were exercised in this run; arrow, rectangle, clear and colour
  selection were not individually clicked.
- The “Copy image” button's failure is superseded by the Phase 4 clipboard
  fix (see [`phase4-verification.md`](phase4-verification.md)).
- Text insertion and attachment creation rely on DSH Client APIs observed in
  0.3.0-rc.2 (slot `inputActions` and the conversation draft controller); they
  are guarded/feature-detected and should be re-checked on DSH upgrades.
- Cookie import, persistent profiles, CDP/debugger parity and Host-side agent
  tools remain upstream or out-of-scope as documented in
  [`phase2-feasibility.md`](phase2-feasibility.md).
