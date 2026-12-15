# Phase 7 verification — plugin polish, layer visibility and backup

Date: 2026-12-15 (Asia/Taipei)

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile, linked checkout `dsh-browser-webview`, branch
`feat/phase7-plugin-polish`, version `0.7.0`.

## Build and regression checks

- `pnpm install --frozen-lockfile` passed.
- `pnpm run check` passed: TypeScript, `release:check`, five Node regression
  tests, Tailwind + esbuild, and `node --check client.js`.
- The automated tests cover backup round-trip/validation/merge, unsafe
  annotation/history input filtering, and the PDF builder's page/image/xref
  offsets. The lockfile includes `@types/node` for test typechecking.

## In-app checks

1. **Layer visibility** — Opened Draw on `https://example.com/`, drew a pen
   line, a rectangle and a text label (`圖層可見性`), and opened **Layers**.
   Pressed the middle row's **隱藏圖層** eye button: it became
   **顯示圖層**, and the rectangle disappeared from the canvas. Undo restored
   all layers to the visible state; Redo hid the rectangle again; pressing
   **顯示圖層** brought it back. The visibility toggle is part of the snapshot
   history.
2. **Backup export** — Added the probe annotation
   `BACKUP_ROUNDTRIP_20261215 — 備份匯入後應存在` on example.com, then chose
   **瀏覽器工具 → 匯出備份 JSON**. With `fileActions.save`, DSH reported
   `已儲存備份：/Users/yun/Downloads/dsh-browser-backup-2026-12-15 (1).json`.
   The file has format `tw-dsh-browser-backup`, version `1`, 1 annotation
   (the probe) and 4 history entries. (The earlier anchor-download prototype
   produced no timely confirmation in this window; the shipped export uses
   DSH's file save service instead.)
3. **Backup import merge** — Cleared the annotation with **清除全部** and
   confirmed the text area disappeared. Chose
   **瀏覽器工具 → 匯入備份 JSON（合併）**, picked the exported file through the
   native Open dialog, and observed
   `已合併 1 則標註與 4 筆瀏覽歷史。`. **檢視標註（1）** showed the original
   probe text again. The annotation was cleared once more.
4. **JPEG Save As** — Switched the Draw export format to JPEG, used
   **另存新檔…**, and saved as `dsh-browser-saveas-test.jpg` from the native
   sheet. `file`/`sips` confirmed a 617×1336 baseline JPEG. Removed afterwards.
5. **PDF Save As** — Switched to PDF, used **另存新檔…**, and saved as
   `dsh-browser-saveas-test.pdf` from the native sheet. `file` read it as
   PDF 1.4, 1 page; `pypdf` read MediaBox `[0, 0, 617, 1336]` and image
   `/Im0`. Removed afterwards.
6. **Cleanup** — All four Phase 7 test downloads were removed, the annotation
   was cleared, Draw was closed with Escape, the test Orca sidebar tab was
   closed and Timeline restored.

## Notes and limits

- Text-label resizing was already implemented in Phase 4 via the Select-tool
  four-corner handles (`resizeStroke` scales the font with the box). Phase 7
  did not add a duplicate text-size handle; the README now records that.
- Backup contains only the plugin's URL-keyed annotations and history. It
  deliberately excludes cookies/login state, session profiles, and bookmarks
  (the plugin has no bookmark store).
- Import is a merge: local-only annotations/history are kept, matching
  annotation ids take the imported version, history is deduped by normalized
  URL (newest title/timestamp, max visit count), and counts are capped as in
  normal storage.
- The full DSH process-restart annotation check was completed separately on
  the same day; see
  [`full-restart-verification.md`](full-restart-verification.md).
