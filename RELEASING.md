# Releasing

This repository follows [`BRANCHING.md`](BRANCHING.md) (the third branch model:
self-owned project). Do not move a published tag.

## Release checklist

1. Work on `feat/…` or `chore/…` from `dev`. Update:
   - `package.json` `version`
   - `CHANGELOG.md` with a matching `## [X.Y.Z] - YYYY-MM-DD` section
   - README/docs and a verification record when behavior changed
2. Run:

   ```bash
   pnpm install --frozen-lockfile
   pnpm run check   # typecheck + regression tests + build + generated bundle syntax
   ```

3. Open a PR to `dev` (merge commit), merge it, and wait for **dev CI** to pass.
4. Fast-forward `release` to the tested dev commit and wait for **release CI**:

   ```bash
   git fetch origin
   git push origin <tested-sha>:refs/heads/release
   ```

5. Fast-forward `main` to the same commit. The `main` workflow also runs
   `notify-index`; wait for all its jobs to succeed:

   ```bash
   git push origin <tested-sha>:refs/heads/main
   ```

6. Create and push an **annotated** tag at the tested commit, then publish the
   GitHub Release. Replace `X.Y.Z`; keep the release notes in
   `CHANGELOG.md` in sync and include the DSH badge.

   ```bash
   git tag -a vX.Y.Z <tested-sha> -m "vX.Y.Z — <summary>"
   git push origin refs/tags/vX.Y.Z
   gh release create vX.Y.Z --verify-tag --latest \
     --title "vX.Y.Z — <summary>" \
     --notes-file /tmp/dsh-browser-vX.Y.Z-notes.md
   ```

7. Verify on GitHub: release is not a draft, tag target equals `release`/`main`,
   and the release notes call out any remaining verification limits.

`v0.6.0` was the first tag and was published after its Phase 6 verification.
Later docs/CI-only commits may leave `main` ahead of that tag without changing
its contents. A new release requires a new version and tag.
