#!/usr/bin/env bash

set -euo pipefail

unexpected="$(git ls-files | grep -E '(^|/)\.env[^/]*$' || true)"
if [ -n "$unexpected" ]; then
  printf 'Unexpected tracked environment files:\n%s\n' "$unexpected" >&2
  exit 1
fi

if git grep -nE 'getDotenvPaths|dotenv\.utils|loadEnvFile|envFilePath' -- \
  apps/backend/src apps/backend/test apps/backend/prisma.config.ts apps/client/vite.config.ts playwright/playwright.config.ts; then
  printf 'Unexpected dotenv loader. Inject configuration into the process instead.\n' >&2
  exit 1
fi
