# Agent notes

- Obsidian plugin in TypeScript, bundled with esbuild into `main.js` (not tracked).
- The one check: `./scripts/check.sh` (shared `check-obsidian.sh`: manifest, versions, build, `node --test`, official lint). CI and the pre-push hook run it too.
- Domain rules live in `src/diary.ts`, free of Obsidian, and are tested in `test/`. A missing property means unknown; never write "no pain" or "no medication" on the user's behalf. Medication counts days, not doses.
- No network access, no telemetry, no medical advice.
- Never commit real health data: tests and screenshots use synthetic records.
- Work goes Issue → branch → pull request with green CI → merge. Releases follow `RELEASING.md`.
- GitHub Actions is unavailable on this account (support ticket open). CI: push the branch, run `./scripts/ci-local.sh`; main requires the `ci/local` status. Releases: `./scripts/release-local.sh <version>`, only on the maintainer's instruction. Keep the Actions workflows intact for when it returns.
