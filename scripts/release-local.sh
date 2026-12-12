#!/bin/sh
# Local release, for as long as GitHub Actions is unavailable on this account.
# Does what .github/workflows/release.yml does, from a clean clone of origin/main:
# check the version, run scripts/check.sh, tag, publish main.js, manifest.json,
# styles.css and SHA256SUMS.txt, and read the release back.
#
#   ./scripts/release-local.sh 0.1.0
#   ./scripts/release-local.sh 0.1.0 --dry-run   # everything except tag and publish
#
# Only the maintainer, or an agent the maintainer asked to release (RELEASING.md).
set -eu

fail() { printf 'release-local: %s\n' "$1" >&2; exit 1; }
dry=0
[ "${2:-}" = "--dry-run" ] && dry=1
[ $# -eq 1 ] || [ $dry -eq 1 ] || fail "usage: scripts/release-local.sh <version> [--dry-run]"
version=$1
printf '%s' "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || fail "version must look like 1.2.3 (no v)"
command -v gh >/dev/null || fail "gh is required"

root=$(git rev-parse --show-toplevel)
cd "$root"
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
url="https://github.com/$repo.git"
git ls-remote --exit-code --tags "$url" "refs/tags/$version" >/dev/null 2>&1 && fail "tag $version already exists"

cache="${XDG_CACHE_HOME:-$HOME/.cache}/obsidian-headache-diary/release"
dir="$cache/$version"
mkdir -p "$cache"
rm -rf "$dir"
trap 'rm -rf "$dir"' EXIT

printf '== Clean clone of %s main\n' "$repo"
git clone -q --branch main "$url" "$dir"
cd "$dir"
sha=$(git rev-parse HEAD)

manifest=$(jq -r .version manifest.json)
[ "$manifest" = "$version" ] || fail "manifest.json on main has $manifest, not $version"
awk -v v="## [$version]" 'index($0, v) == 1 {f = 1; next} /^## \[|^\[/ {f = 0} f' CHANGELOG.md >notes.md
[ -s notes.md ] || fail "CHANGELOG.md has no section for $version"

printf '== Check and build\n'
./scripts/check.sh

printf '== Checksums\n'
shasum -a 256 main.js manifest.json styles.css >SHA256SUMS.txt
cat SHA256SUMS.txt
{
	printf '\n---\nBuilt from %s with `scripts/release-local.sh` on a clean clone (GitHub Actions unavailable). SHA-256:\n\n```text\n' "$sha"
	cat SHA256SUMS.txt
	printf '```\n'
} >>notes.md

if [ $dry -eq 1 ]; then
	printf 'release-local: dry run passed for %s at %s; nothing tagged or published\n' "$version" "$sha"
	exit 0
fi

printf '== Tag %s at %s\n' "$version" "$sha"
git tag -a "$version" -m "$version"
git push -q origin "refs/tags/$version"

printf '== Create the release\n'
gh release create "$version" main.js manifest.json styles.css SHA256SUMS.txt \
	--repo "$repo" --title "$version" --notes-file notes.md --verify-tag

printf '== Read the release back\n'
./scripts/check.sh --release
printf 'release-local: %s published from %s\n' "$version" "$sha"
