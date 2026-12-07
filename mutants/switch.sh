#!/usr/bin/env bash
# Usage: mutants/switch.sh <main|mut-01|mut-01-duration|...>
# Checks out the Editly submodule at the given branch, rebuilds it and clears the render cache.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EDITLY="$ROOT/${EDITLY_DIR:-editly}"
REF="${1:?usage: switch-mutation.sh <main|mut-NN[-name]>}"

cd "$EDITLY"

if [[ "$REF" == "main" ]]; then
  BRANCH="$(git rev-parse --verify -q main >/dev/null && echo main || echo master)"
else
  BRANCH="$(git for-each-ref --format='%(refname:short)' "refs/heads/$REF" "refs/heads/$REF-*" | head -1)"
  if [[ -z "$BRANCH" ]]; then
    git fetch --quiet origin 2>/dev/null || true
    BRANCH="$(git for-each-ref --format='%(refname:lstrip=3)' "refs/remotes/origin/$REF" "refs/remotes/origin/$REF-*" | head -1)"
  fi
  if [[ -z "$BRANCH" ]]; then
    echo "no branch matching '$REF' in the editly submodule; run mutants/create.sh" >&2
    exit 1
  fi
fi

if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "editly submodule has uncommitted changes; commit or stash them first" >&2
  exit 1
fi

git checkout --quiet "$BRANCH"
echo "editly -> $BRANCH ($(git rev-parse --short HEAD))"

if [[ ! -d node_modules ]]; then
  npm install --no-fund --no-audit
fi
npm run build >/dev/null
echo "editly rebuilt"

rm -rf "$ROOT/${RUNS_DIR:-runs}/.cache"
echo "render cache cleared"
