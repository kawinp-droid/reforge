#!/usr/bin/env bash
# Makes the commit that goes public: the files of the last commit on dev, without the working notes,
# on top of what is public already. Moves only the local branch `release`; pushes nothing.
set -euo pipefail
cd "$(dirname "$0")/.."
git fetch -q origin
export GIT_INDEX_FILE="$(git rev-parse --git-dir)/public-index"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
git read-tree dev
git rm -rq --cached CLAUDE.md docs/START-LAYER-1.md docs/setup-login.md docs/ideas docs/superpowers
parent=$(git rev-parse -q --verify origin/main || true)
commit=$(git commit-tree "$(git write-tree)" ${parent:+-p "$parent"} -m "${1:-Re:Forge release}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>")
git branch -f release "$commit"
git show --stat --oneline release -- | tail -1
