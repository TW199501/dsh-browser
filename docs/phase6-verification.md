# Phase 6 verification — Draw history, export formats, layers

Date: 2026-12-15 (Asia/Taipei)

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile. Bundle: `@tw199501/dsh-browser` from the linked checkout
`dsh-browser-webview`. Branch: `feat/phase6-draw-history-export`.

> Full-restart follow-up (2026-12-15, after `v0.6.0` was tagged): DSH Desktop
> was completely quit and relaunched, and the example.com annotation survived.
> See [`full-restart-verification.md`](full-restart-verification.md).

## What was added

- **Undoable crop**: Undo/Redo history now stores the image, canvas dimensions
  and shapes together. Applying a crop no longer resets history; Undo restores
  the pre-crop canvas and all pre-crop shapes, and Redo re-applies the crop.
- **JPEG / PDF export**: the export-format selector offers PNG, JPEG and PDF.
  JPEG is encoded on a white-background canvas. PDF is a dependency-free
  single-page PDF containing the JPEG as an `/Im0` DCTDecode image.
- **Edit existing text labels**: with Select active, double-click a text shape
  to open the text input prefilled with its content; current font family, size
  and bold controls apply. The edit is an undo/redo snapshot.
- **Layers panel**: a toggleable sidebar lists shapes newest-first. Clicking a
  row selects that shape; ↑/↓ changes paint order; × deletes a layer through the
  same snapshot history.

## Build checks

- `pnpm run check` passed.
- After changing xref EOLs to CRLF to keep generated output free of trailing
  whitespace, a standalone esbuild + Node call of `jpegBlobToPdf` produced a
  file that `pypdf` read as one page with MediaBox `[0, 0, 40, 30]` and image
  `/Im0`.

## In-app checks

1. **Layers** — After drawing a pen stroke, rectangle and text label
   `圖層文字`, opening **圖層** showed `圖層文字`, `方框`, `畫筆` (top to
   bottom). Clicking the `方框` row selected it and displayed resize handles.
   Clicking its **下移圖層** changed the order to
   `圖層文字`, `畫筆`, `方框`, confirming reorder through the layer list.
2. **Text editing** — With Select active, a double-click on `圖層文字` opened
   the text input prefilled with `圖層文字`. Changing it to `已編輯文字` and
   pressing Enter replaced the label in the canvas; the input closed and the
   shape stayed selected.
3. **Crop history** — Applied a crop; the displayed canvas changed from
   235×548 to 175×190 and the status read
   `已裁切截圖；…可用 Undo 還原此次裁切。`. Undo restored the 235×548
   canvas with the pen, rectangle and edited text visible; Redo returned to the
   175×190 cropped canvas. This replaces the Phase 5 “crop resets history”
   behavior.
4. **JPEG export** — Selected export format JPEG and clicked **下載**; the
   status reported `/Users/yun/Downloads/browser-markup.jpg`. `file`/`sips`
   confirmed a 175×190 baseline JPEG. Removed afterwards.
5. **PDF export** — Selected PDF in the native format menu and clicked
   **下載**; the status reported `/Users/yun/Downloads/browser-markup.pdf`.
   `pypdf` read it as one page with MediaBox `[0, 0, 175, 190]` and image
   `/Im0`. Removed afterwards.
6. **Upstream recheck** — The installed `DesktopBrowserBridge` type still has
   only `acquire`/`release`/`onOpenRequested`; no public reverse Host→Client
   call was found. A partial `document.cookie` importer was deliberately not
   shipped as cookie import (it cannot set HttpOnly or cross-site cookies and
   cannot read a browser cookie database). `docs/upstream-api-gaps.md` records
   the Phase 6 recheck and remaining API proposals.
7. **Cleanup** — Test exports were removed from Downloads, Draw overlay closed,
   Orca sidebar tab closed and Timeline restored.

## Limits / not exercised

- Save-as dialog was exercised in Phase 5 with PNG; JPEG/PDF were exercised
  through Download using the same `onSaveImage` path. Source `files` and
  cleanup are complete.
- Layer visibility toggles are not implemented; only selection, reorder and
  delete are present. Up-move was not separately clicked (down-move was).
- Undo/redo of the text edit itself was not separately clicked; it uses the
  same snapshot path as the verified shape edits.
- A full DSH Desktop process restart was not part of this Phase 6 run; it was
  completed afterwards on the same commit and passed. See
  [`full-restart-verification.md`](full-restart-verification.md).
- Upstream gaps (persistent profiles/cookies, CDP/debugger, Host-side agent
  tools) remain as documented; no fake implementation was added.
