# Releasing

> **GitHub Actions is currently unavailable on this account.** Until it is back, `scripts/release-local.sh <version>` does what the release workflow does, from a clean clone of `origin/main`, and publishes SHA-256 checksums instead of a build attestation. See [Without GitHub Actions](#without-github-actions). The workflow stays in the repository, so nothing changes once Actions works again.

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

## Without GitHub Actions

Steps 1 and 2 stay the same, except that the pull request needs the `ci/local` status (see CONTRIBUTING.md) instead of the CI job. Then, instead of tagging by hand:

```bash
./scripts/release-local.sh 0.1.0 --dry-run   # everything except tagging and publishing
./scripts/release-local.sh 0.1.0
```

It clones `origin/main` into `~/.cache/obsidian-headache-diary/release/`, checks that `manifest.json` has that version and `CHANGELOG.md` a section for it, runs `scripts/check.sh`, writes `SHA256SUMS.txt`, tags and pushes the tag, creates the release with the changelog section, the commit and the checksums as notes, and reads it back with `scripts/check.sh --release`. Nothing from your working tree is published. If publishing fails after the tag was pushed, the script removes the tag and any draft again, so you can simply run it again. It never removes a release that is already public, or one whose state it cannot read; once the release exists, a later problem gets a new version.

Verify the assets: `shasum -a 256 -c SHA256SUMS.txt` (or `sha256sum -c`) in a folder with the downloaded files. The script does this itself after publishing.

When Actions works again, release with a tag as above. A tag pushed by `release-local.sh` while Actions runs would also start the workflow, whose "Create the release" step then fails because the release exists; that failure is harmless.

## Community plugins

The first release is submitted once at [community.obsidian.md](https://community.obsidian.md) by the maintainer, after `./scripts/check.sh --release` is green and the id `headache-diary` is still free.
