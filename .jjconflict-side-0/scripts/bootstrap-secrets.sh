#!/usr/bin/env bash

set -euo pipefail

case "${FNOX_PROFILE:-default}" in
  default)
    store=pass
    if ! command -v pass >/dev/null 2>&1; then
      printf 'Install and initialize pass with your GPG identity, or select the fnox keychain profile.\n' >&2
      exit 1
    fi
    ;;
  keychain) store='OS keychain' ;;
  *) printf 'Only the default and keychain profiles support demonstration secrets.\n' >&2; exit 1 ;;
esac

if ! command -v fnox >/dev/null 2>&1; then
  printf 'fnox is required; run mise install before running this command.\n' >&2
  exit 1
fi

printf 'Initialize missing local demonstration secrets in %s? [y/N] ' "$store"
read -r confirmation
if [ "$confirmation" != "y" ] && [ "$confirmation" != "Y" ]; then
  printf 'Secret initialization cancelled.\n'
  exit 0
fi

# fnox set rewrites its config even when the secret reference already exists.
# Write through a disposable copy so contributor edits are never overwritten.
project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
cp "$project_dir/fnox.toml" "$tmp_dir/fnox.toml"

while IFS='|' read -r name value; do
  [ -n "$name" ] || continue
  if ! fnox get "$name" >/dev/null 2>&1; then
    printf '%s' "$value" | fnox --config "$tmp_dir/fnox.toml" set "$name" --provider development --key-name "local/$name"
  fi
done <<'SECRETS'
SESSION_SECRET|a-very-strong-secret-with-more-than-32-char
DB_URL|postgresql://admin:admin@localhost:5432/dso-console-db?schema=public
DB_URL_DOCKER|postgresql://admin:admin@postgres:5432/dso-console-db?schema=public
KEYCLOAK_CLIENT_SECRET|client-secret-backend
KEYCLOAK_ADMIN|admin
KEYCLOAK_ADMIN_PASSWORD|admin
OPENCDS_API_TOKEN|token
SECRETS
