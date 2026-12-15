# Full DSH Desktop process restart — annotation persistence

Date: 2026-12-15, about 17:34–17:37 Asia/Taipei

Environment: packaged DeepSeek Harness Desktop 0.3.0-rc.2 on macOS, `desktop`
profile, linked bundle `@tw199501/dsh-browser` at commit `f2cbff7` (tag
`v0.6.0`).

This closes the remaining annotation-persistence verification gap from
Phases 4–6. It is a follow-up performed after `v0.6.0` was tagged; the tag was
not moved.

## Result

**Passed.** A test annotation on `https://example.com/` was still present and
readable after the complete DSH Desktop process tree exited and was relaunched.

## Procedure

1. Opened a fresh **Orca browser** sidebar tab and loaded
   `https://example.com/`.
2. Used **Browser tools → 標註頁面元素** to annotate the page paragraph
   (`This domain is for use in documentation examples…`) with:
   `DSH_RESTART_PROBE_20261215_1732 — 重啟後仍應存在`.
3. Before restart, the annotation tray showed **標註 (1)** with that text
   (intent **變更**, priority **重要**). The DSH-level `localStorage` LevelDB
   (`~/Library/Application Support/@deepseek-ai/dsh-desktop/Local Storage/leveldb/000039.log`)
   contained the UTF-8 key `tw-dsh-browser:annotations:v1` and the probe text
   as UTF-16 JSON.
4. A detached helper was started to poll the old processes. `Cmd+Q` was then
   sent to DSH Desktop. The helper recorded the old DSH app PID 942, Web GUI
   server PID 1141 and PTC runtime PID 12180 as alive at 17:35:02, all gone by
   17:35:12, and relaunched the app with `open -a` at 17:35:15. The old Web
   GUI server port `49247` had no listener afterwards.
5. After relaunch, the new DSH app PID was 13373 and the new Web GUI server PID
   was 13424, listening on the new port `50972`. This was a new process tree,
   not a renderer reload.
6. The right-sidebar **Orca browser** tab had survived, but its internal page
   tab was back at the blank new-tab screen. Entered `example.com` again. Once
   loaded, **Browser tools** showed **檢視標註（1）**. Opening it showed
   **標註 (1)** with the original probe text, intent **變更** and priority
   **重要**.
7. Cleanup: chose **清除全部**, then reopened Orca and loaded
   `https://example.com/` again. The Browser tools menu no longer offered
   **檢視標註** and the probe text was gone. Closed the Orca sidebar tab and
   restored **Timeline**.

## Notes

- The annotation store is keyed by sanitized page URL; the inner page view
  itself does not survive a full app restart. Re-entering the URL loads the
  saved annotation.
- The LevelDB log is append-only, so the cleared probe's old bytes can remain in
  an old log file after **清除全部**. The live UI and the reopened page showed
  no annotation after cleanup.
- The old `Cmd+Q` attempt and the detached-helper timestamps are in
  `/tmp/dsh-restart-verify.log` for this local run. The key assertion is the
  old process/PID/port disappearance followed by a new app/server instance,
  then the annotation reappearing from storage.
