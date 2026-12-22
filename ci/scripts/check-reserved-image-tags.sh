#!/usr/bin/env bash

set -euo pipefail

# Check the final metadata, including explicit tags added by callers.
if ! jq -e --arg publish_main "$1" '
  .tags as $tags
  | ($tags | length > 0) and (
      $publish_main == "true"
      or all($tags[]; ascii_downcase | test(":(main|latest)$") | not)
    )
' <<< "$2" > /dev/null; then
  printf 'Refusing to publish: expected non-empty image tags without reserved aliases outside the main publication.\n' >&2
  exit 1
fi
