#!/usr/bin/env bash

set -euo pipefail

# Browser-facing Keycloak endpoints differ from the backend's Docker endpoints.
export KEYCLOAK_PROTOCOL="$CLIENT_KEYCLOAK_PROTOCOL" KEYCLOAK_DOMAIN="$CLIENT_KEYCLOAK_DOMAIN"
export KEYCLOAK_REALM="$CLIENT_KEYCLOAK_REALM" KEYCLOAK_REDIRECT_URI="$CLIENT_KEYCLOAK_REDIRECT_URI"

exec fnox -P ci exec -- "$@"
