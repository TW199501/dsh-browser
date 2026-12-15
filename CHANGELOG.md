# Changelog

All notable user-facing changes to `@tw199501/dsh-browser`. Versions follow
the package version and the annotated `vX.Y.Z` tags. Dates are local to
Asia/Taipei.

## [0.7.0] - 2026-12-15

### Added

- **Layer visibility** in Draw: each layer has a show/hide toggle. Hidden
  layers are omitted from the canvas and exports, stay out of canvas
  hit-testing, and toggling is covered by Undo/Redo.
- **JSON backup & restore** in Browser tools: export URL-keyed annotations and
  browsing history through DSH's `fileActions.save`; import merges a validated
  backup JSON without deleting local-only entries. Backup format
  `tw-dsh-browser-backup` version 1.
- Automated Node regression tests for backup parsing/merging, annotation and
  history sanitization, and the PDF builder. `pnpm run check` now runs them.
- `CHANGELOG.md`, `RELEASING.md`, a lightweight `release:check`, and
  `docs/phase7-verification.md`.

### Changed

- The README feature list, next steps and build instructions now reflect the
  completed Phase 7 work. Text-label resizing continues to use the Select-tool
  corner handles; no duplicate font-size handle was added.

## [0.6.0] - 2026-12-15

### Added

- Undoable/redoable Crop with full pre-crop image and shape snapshot history.
- PNG/JPEG/single-page PDF export format picker, including white-background
  JPEG conversion and a dependency-free PDF builder.
- Double-click editing for existing Draw text labels.
- Layers panel with selection, paint-order up/down and delete.

## [0.5.0] - 2026-12-15

### Added

- Draw font family, size (16/22/28/36/48px), and bold controls.
- Crop tool with Apply/Cancel.
- PNG Download and Save as through DSH `fileActions.save`.

### Fixed

- Delete/Backspace now removes the selected Draw shape after toolbar focus
  changes.

## Earlier milestones (0.1.0–0.4.0)

- 0.1.0–0.2.0: sidebar browser foundation, multi-tab `<webview>` lease handling,
  omnibox/history, find, viewport presets, context menu and session profiles.
- 0.3.0–0.4.0: Grab, Annotate (URL-keyed local persistence) and Draw
  selection/history, Markdown delivery and clipboard fixes.
