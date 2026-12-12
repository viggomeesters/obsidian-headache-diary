# Contributing

Thanks for helping. Open an issue first for anything larger than a small fix, so we can agree on the approach.

## Check

One command runs everything a change must pass: the manifest and version rules, the build, the tests and the official Obsidian lint.

```bash
npm ci
./scripts/check.sh
```

Enable the pre-push hook once per clone so the check runs before every push:

```bash
git config core.hooksPath .githooks
```

CI runs the same `./scripts/check.sh` on every pull request; it must pass before merging.

### While GitHub Actions is unavailable

GitHub Actions is currently unavailable on this account. CI then runs on the maintainer's machine:

```bash
./scripts/ci-local.sh          # after pushing the branch
```

It clones the pushed commit into `~/.cache/obsidian-headache-diary/ci/`, runs `./scripts/check.sh` there and reports the result as the commit status `ci/local`. `main` requires that status, so a pull request merges only when the exact commit passed on a clean clone.

The script runs the commit's own code on the maintainer's machine, without the sandbox Actions gives, so it only accepts the head of a branch in this repository. A contribution from a fork is read first and then pushed to a branch here before it is checked. The workflow in `.github/workflows/ci.yml` stays; once Actions works again, the required check switches back to its `check` job.

## Data

Never commit real health data. Tests, fixtures and screenshots use made-up records only. For a full synthetic diary of the last two years, run `node scripts/make-fixtures.mjs <test-vault>/headache-diary` (deterministic, with more headaches on Sundays).
