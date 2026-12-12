#!/bin/sh
# The one check: locally, in the pre-push hook, in CI and in the release workflow.
# After publishing a release: ./scripts/check.sh --release also checks the GitHub release.
exec "$(dirname "$0")/check-obsidian.sh" "$@"
