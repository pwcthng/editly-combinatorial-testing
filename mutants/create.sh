#!/usr/bin/env bash
# Recreates the mutation branches in the editly submodule from mutants/*.patch.
# Each branch starts from the submodule commit pinned in the parent repo.
# Usage: mutants/create.sh [--push <remote>]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EDITLY="$ROOT/${EDITLY_DIR:-editly}"
PUSH_REMOTE=""
[[ "${1:-}" == "--push" ]] && PUSH_REMOTE="${2:?remote name required}"

BASE="$(git -C "$ROOT" ls-files -s editly | awk '{print $2}')"
[[ -n "$BASE" ]] || BASE="$(git -C "$EDITLY" rev-parse HEAD)"
CURRENT="$(git -C "$EDITLY" rev-parse --abbrev-ref HEAD)"

for patch in "$ROOT"/mutants/*.patch; do
  branch="$(basename "$patch" .patch)"
  git -C "$EDITLY" checkout --quiet -B "$branch" "$BASE"
  git -C "$EDITLY" am --quiet --committer-date-is-author-date "$patch"
  echo "$branch: $(git -C "$EDITLY" log -1 --format='%h %s')"
  [[ -n "$PUSH_REMOTE" ]] && git -C "$EDITLY" push --force "$PUSH_REMOTE" "$branch"
done

git -C "$EDITLY" checkout --quiet "$CURRENT"
