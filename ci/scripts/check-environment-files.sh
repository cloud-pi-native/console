#!/usr/bin/env bash

set -euo pipefail

unexpected="$(git ls-files | grep -E '(^|/)\.env[^/]*$' || true)"
if [ -n "$unexpected" ]; then
  printf 'Unexpected tracked environment files:\n%s\n' "$unexpected" >&2
  exit 1
fi
