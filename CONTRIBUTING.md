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

## Data

Never commit real health data. Tests, fixtures and screenshots use made-up records only.
