#!/usr/bin/env bash
# Fails when contract/ at HEAD differs from the nearest contract-v* tag (brief D3).
# Needs full history and tags: check out with fetch-depth: 0.
set -euo pipefail
tag="$(git describe --tags --match 'contract-v*' --abbrev=0)"
if ! git diff --quiet "$tag" HEAD -- contract/; then
  echo "contract/ differs from $tag; tag a new contract version first" >&2
  git diff --stat "$tag" HEAD -- contract/ >&2
  exit 1
fi
echo "contract/ matches $tag"
