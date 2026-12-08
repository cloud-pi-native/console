#!/usr/bin/env bash

set -euo pipefail

exec fnox exec -- bash "$(dirname "${BASH_SOURCE[0]}")/exec-with-nestjs-aliases.sh" "$@"
