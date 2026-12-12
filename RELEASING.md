# Releasing

A release is built by GitHub Actions from a version tag on `main`. The same `scripts/check.sh` runs locally, in CI on every pull request (required to merge) and in the release workflow.

## Who may release

The maintainer, or an agent the maintainer has asked to release.

## Steps

1. Set the same version in `manifest.json` and `package.json`, add it to `versions.json` with its `minAppVersion`, and move the `[Unreleased]` notes in `CHANGELOG.md` under the new version and date.
2. Run `./scripts/check.sh`, merge the change through a pull request with green CI.
3. Tag the merge commit with exactly the manifest version, without a `v`:

```bash
VERSION=0.1.0
git tag -a "$VERSION" -m "$VERSION"
git push origin "$VERSION"
```

The tag starts `.github/workflows/release.yml`: from a clean checkout it checks that the tag equals the manifest version, runs `scripts/check.sh`, attests `main.js`, `manifest.json` and `styles.css`, creates the release with the changelog section as notes, and reads the release back with `./scripts/check.sh --release`. Follow it with `gh run watch`.

Verify an asset:

```bash
gh release download "$VERSION" -p main.js -D /tmp/hd && gh attestation verify /tmp/hd/main.js --repo viggomeesters/obsidian-headache-diary
```

A failure before the release exists: fix on `main`, delete the tag and tag again. Once a release exists it stays as it is; a fix gets a new version.

## Community plugins

The first release is submitted once at [community.obsidian.md](https://community.obsidian.md) by the maintainer, after `./scripts/check.sh --release` is green and the id `headache-diary` is still free.
