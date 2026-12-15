# Phase 5 verification — Draw polish and remaining checks

Date: 2026-12-15 (Asia/Taipei)

> Phase 6 follow-up: layered history now makes Crop undoable, existing text
> labels can be edited, and JPEG/PDF export plus the Layers panel exist. See
> [`phase6-verification.md`](phase6-verification.md).

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile. Bundle: `@tw199501/dsh-browser` from the linked checkout
`dsh-browser-webview`. Branch: `feat/phase5-draw-polish`.

## What was added

- Draw text font controls: family (Sans / Serif / Mono), size
  (16 / 22 / 28 / 36 / 48 px, stored at the screenshot's natural scale) and
  bold. Existing text bounds and rendering use the same font description.
- **Crop** tool: drag a region, **Apply crop** bakes the visible marks into a
  new image and resets shape history; **Cancel crop** restores the pre-crop
  tool and image. Escape cancels crop mode.
- **Download PNG** and **Save as…**: a composed Blob is passed to DSH's
  `fileActions.save` service (with a plain anchor download fallback when the
  service is unavailable). Results show the saved path, cancellation or error.
- The Draw canvas now takes focus on pointer-down (`tabIndex=0`). The earlier
  Delete-key handler depended on focus staying inside the overlay; after a
  toolbar click the keydown never reached it. Focusing the canvas makes
  Delete/Backspace remove the selected shape in the normal click-then-key flow.

## Build checks

- `pnpm run check` (`tsc --noEmit` → Tailwind/esbuild → `node --check client.js`)
  passed.

## In-app checks

1. **Colour swatches** — Each of 顏色 1–4 was clicked in turn. After each click
   the accessibility state moved from the previous swatch to the clicked one
   (`1=1,2=0,3=0,4=0` → `2=1` → `3=1` → `4=1`).
2. **Delete key** — Drew a rectangle, switched to Select, clicked the rectangle
   (four blue handles appeared), then pressed Backspace. The rectangle and
   handles disappeared. The first attempt exposed the canvas-focus bug above;
   after adding focus handling the same flow passed.
3. **Font controls** — With the Text tool active, the font bar showed
   `字體 無襯線` and `大小 22px` plus Bold. These were changed to
   `襯線` (Serif), `36px`, and Bold on. A placed `粗體文字` label rendered
   visibly larger and bolder; the toolbar still showed the selected values.
4. **Crop apply** — With a 36px text label and a rectangle on the canvas,
   switched to Crop, dragged a region, and clicked **Apply crop**. The image
   shrank from the full displayed 249×580 canvas to 165×206; Undo and Redo
   became disabled and the status read
   `已裁切截圖；畫記已烘焙進新截圖，Undo 歷史已重設。`. The cropped content
   included the text label.
5. **Crop cancel** — Entered Crop, dragged a new region, clicked **Cancel
   crop**. The tool returned to Text, the crop hint/mask disappeared, and the
   already-cropped 165×206 image remained unchanged.
6. **Download PNG** — Clicked **下載 PNG**. The status reported
   `/Users/yun/Downloads/browser-markup.png`; `file`/`sips` confirmed a
   164×205 PNG and the test file was removed.
7. **Save as dialog** — Clicked **另存新檔…**. A native macOS save sheet
   appeared (`AXSheet`, "Where: Downloads", "Save As: browser-markup.png").
   The filename was changed to `dsh-browser-saveas-test.png`, Save was invoked,
   and the status reported the saved path. The file was a 164×205 PNG; it was
   removed afterwards.
8. **On-disk annotation persistence** — Re-created an annotation
   `重啟持久化測試`; reading DSH's
   `~/Library/Application Support/@deepseek-ai/dsh-desktop/Local Storage/leveldb/000035.log`
   while the app was running showed both `tw-dsh-browser:annotations:v1` and
   the UTF-16 annotation value with that comment and its payload. The
   annotation was cleared afterwards.
9. **Cleanup** — Test annotation cleared, test PNGs removed from Downloads,
   Draft/attachment state left empty, Orca tab closed and Timeline restored.

## Limits / not exercised

- **A full DSH Desktop process restart was not performed.** This agent session
  runs inside DSH Desktop, so quitting the process would terminate the
  session executing the test. The persisted annotation was verified in the
  on-disk Local Storage LevelDB and earlier across plugin reload/tab remount/
  navigation; a manually restarted app is the remaining confirmation. Cmd+R
  did not produce an observable reload in this Electron window.
- Crop works by rasterizing the cropped result; shapes are intentionally reset
  after applying (Undo history is reset).
- PDF/JPEG export and multi-step undo across a crop are not implemented.
- The existing upstream gaps (persistent profiles/cookies, CDP/debugger and
  Host-side agent tools) remain unchanged; see
  [`upstream-api-gaps.md`](upstream-api-gaps.md).
