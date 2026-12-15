# Phase 4 verification — annotation and Draw parity

Date: 2026-12-14 (Asia/Taipei)

> Phase 5 follow-up: the colour-swatch and Delete-key checks below were
> completed, and Draw now has font controls, crop, Download PNG and Save as.
> See [`phase5-verification.md`](phase5-verification.md).

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile. Bundle: `@tw199501/dsh-browser` from the linked checkout
`dsh-browser-webview`. Branch: `feat/phase4-annotation-draw-parity`.

## What was added

- Annotation intent/priority selects, inline comment editing, and persistence
  by sanitized page URL in `localStorage`
  (`tw-dsh-browser:annotations:v1`). Restored entries are validated again with
  `clampGrabPayload`.
- The annotation Markdown now carries the selected **Priority** as well as
  **Intent**.
- Draw history is snapshot-based: undo/redo covers pen/arrow/rectangle/text
  additions, moves, resizes and clear.
- Draw text labels: the Text tool places a click-point label through an inline
  input (Enter commits, Escape cancels).
- Draw Select tool: click a shape to select it, drag to move, drag one of four
  corner handles to resize, and Delete/Backspace to remove the selected shape.
- Clipboard fix: `navigator.clipboard.write` is now invoked through its
  `Clipboard` receiver. Phase 3 had extracted the method and called it bare,
  producing `TypeError: Illegal invocation`; that made “Copy image” fall through
  to a non-image selection copy. A lazy `ClipboardItem` write is attempted
  first, then a resolved-blob write, then a DOM-selection fallback.

## Build checks

- `pnpm run check` (`tsc --noEmit` → Tailwind/esbuild → `node --check client.js`)
  passed after the final clipboard fix.

## In-app checks

The linked bundle was reloaded into the real DSH window and the following were
exercised on `https://example.com/`.

1. **Annotation editing** — After adding an annotation, the tray showed native
   selects for **Intent** and **Priority**. They were changed from
   `change` / `important` to `question` / `blocking`; the comment textarea was
   edited to `已修改：請把標題改為 Example Domain`.
2. **Annotation Markdown** — **Copy Markdown** reported success and
   `pbpaste` showed `**Intent:** question`, `**Priority:** blocking` and
   `**Feedback:** 已修改：請把標題改為 Example Domain`, alongside the URL and
   viewport metadata.
3. **Persistence** — The same annotation was still present after reloading the
   plugin, and after closing the Orca sidebar tab, reopening it from the guide,
   and navigating back to example.com. The tools menu showed
   `檢視標註（1）`; choosing it restored the edited comment, intent and priority.
   The test annotation was then cleared.
4. **Draw text and history** — The Text tool's inline input accepted
   `測試文字`; Enter placed a visible red label. Undo hid it and enabled Redo;
   Redo restored it and disabled Redo again. The earlier crash from reading
   `event.currentTarget` inside a state updater was fixed by capturing the
   value before the updater call and retested.
5. **Draw select/move/resize** — Selecting the text shape showed four blue
   corner handles. Dragging inside the shape moved it; dragging the
   bottom-right handle enlarged the text and its handle box. The shape retained
   the new geometry when switching tools.
6. **More tools** — A rectangle and an arrow were drawn with their tools.
   **Clear** removed all marks; **Undo** restored the complete drawing.
   (Colour swatches and Delete-key removal were implemented but not
   individually clicked in this run.)
7. **Copy image** — With DSH in the foreground, a real system click on
   **Copy image** reported `圖片已複製到剪貼簿。`. `osascript -e 'clipboard info'`
   showed a `PNGf` clipboard flavor (along with the system's derived image
   formats), confirming an image was actually copied. This replaced the Phase 3
   limitation.
8. **Draw → chat draft regression** — After the Draw rewrite, drawing a pen
   stroke and choosing **Add to chat draft** inserted
   `Screenshot markup from https://example.com/ … Image: browser-markup.png
   (299x700)` and added the `browser-markup.png` pending attachment.
9. **Cleanup** — The test annotation was cleared, and the caption, queued
   draft and pending image were removed from the composer. The Orca sidebar tab
   was closed and the Timeline tab restored.

## Current limits / not exercised

- Persistence was initially verified across plugin reload, tab close/reopen and
  navigation; a full DSH Desktop process restart was later completed on
  2026-12-15 and also passed (see
  [`full-restart-verification.md`](full-restart-verification.md)). The storage
  stores sanitized URLs only (query and fragment are stripped).
- Delete/Backspace for the selected Draw shape and the four colour swatches
  were not individually exercised in this run.
- Draw still has no font controls, image crop or file-save dialog. The original
  annotation card layout is not cloned.
- Host-side agent tools, CDP/debugger, cookie import and persistent profiles
  remain upstream work; the concrete API request is in
  [`upstream-api-gaps.md`](upstream-api-gaps.md).
