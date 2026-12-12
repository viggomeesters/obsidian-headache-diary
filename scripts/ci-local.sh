#!/bin/sh
# Local CI, for as long as GitHub Actions is unavailable on this account.
# Runs scripts/check.sh on a clean clone of one pushed commit (never on your
# working tree) and reports the result on GitHub as the commit status
# "ci/local", which main requires before a pull request can merge.
#
#   ./scripts/ci-local.sh            # the commit of the current branch
#   ./scripts/ci-local.sh <ref|sha>  # any pushed commit, e.g. a PR head
#
# Logs go to ~/.cache/obsidian-headache-diary/ci/<sha>.log.
set -eu

fail() { printf 'ci-local: %s\n' "$1" >&2; exit 1; }
command -v gh >/dev/null || fail "gh is required"

root=$(git rev-parse --show-toplevel)
sha=$(git -C "$root" rev-parse "${1:-HEAD}^{commit}")
cd "$root"
repo=$(gh repo view --json nameWithOwner -q .nameWithOwner)
gh api "repos/$repo/commits/$sha" --silent 2>/dev/null || fail "$sha is not on GitHub yet; push it first"

cache="${XDG_CACHE_HOME:-$HOME/.cache}/obsidian-headache-diary/ci"
dir="$cache/$sha"
log="$cache/$sha.log"
mkdir -p "$cache"
rm -rf "$dir"
trap 'rm -rf "$dir"' EXIT

status() {
	gh api -X POST "repos/$repo/statuses/$sha" --silent \
		-f state="$1" -f context=ci/local -f description="$2"
}

status pending "scripts/check.sh on a clean clone (node $(node -v))"
printf 'ci-local: checking %s in a clean clone\n' "$sha"
if {
	git clone -q --no-checkout "$root" "$dir" &&
		git -C "$dir" checkout -q --detach "$sha" &&
		(cd "$dir" && ./scripts/check.sh)
} >"$log" 2>&1; then
	status success "check.sh passed on a clean clone (node $(node -v))"
	printf 'ci-local: passed, reported as ci/local on %s\n' "$sha"
else
	status failure "check.sh failed; see the local log"
	tail -n 30 "$log" >&2
	fail "check failed; full log in $log"
fi
