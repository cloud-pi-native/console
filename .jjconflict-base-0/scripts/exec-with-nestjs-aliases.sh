#!/usr/bin/env bash

set -euo pipefail

# The application and Helm keep the existing, unprefixed environment contract.
for name in "${!NESTJS_@}"; do
  export "${name#NESTJS_}=${!name}"
done

exec "$@"
