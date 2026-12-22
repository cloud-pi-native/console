#!/usr/bin/env bash

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

workflow=.github/workflows/job-playwright.yml
if grep -n 'docker compose' "$workflow" | grep -v 'name:' | grep -vF 'mise -E ci exec -- fnox exec -- docker compose'; then
  printf 'Every Playwright Compose command must resolve CI configuration and secrets.\n' >&2
  exit 1
fi
test "$(grep -cF 'mise -E ci exec -- fnox exec -- docker compose' "$workflow")" -eq 5
grep -A 2 'name: Clean up docker resources' "$workflow" | grep -Fq "if: \${{ always() }}"
if grep -Rn 'NODE_VERSION' .github/workflows; then
  printf 'Node must be pinned only by mise, not by unused workflow inputs.\n' >&2
  exit 1
fi
node --input-type=module -e '
  import assert from "node:assert/strict"
  import { readFileSync } from "node:fs"
  const {scripts} = JSON.parse(readFileSync("package.json", "utf8"))
  for (const [name, command] of Object.entries(scripts)) {
    assert.doesNotMatch(command, /\bmise\b/, `pnpm script ${name} must not call mise`)
  }
'
if grep -nE '\[tasks\..*-inner' mise*.toml; then
  printf 'Mise tasks should select profiles without hidden inner tasks.\n' >&2
  exit 1
fi
grep -Fq 'run: mise -E ci run lint:ci' .github/workflows/job-lint.yml
# A release PR must not lint commits already present on its target branch.
grep -Fq "COMMITLINT_BASE: \${{ github.event.pull_request.base.sha || github.event.merge_group.base_sha || 'origin/main' }}" .github/workflows/job-lint.yml
grep -Fq 'commitlint --from \"${COMMITLINT_BASE:-origin/main}\" --to HEAD' mise.ci.toml
# Model a fresh terminal: mise can restore the caller's original environment
# for nested invocations, including a previous FNOX_PROFILE from lint:ci.
check_profile() {
  local profile="$1" expected="$2" actual
  actual="$(env -i HOME="$HOME" PATH="$PATH" MISE_TRUSTED_CONFIG_PATHS="$PWD" \
    FNOX_PROFILE=keychain mise -E "$profile" exec -- printenv FNOX_PROFILE)"
  if [ "$actual" != "$expected" ]; then
    printf 'Expected FNOX_PROFILE=%s for mise -E %s, got %s.\n' "$expected" "$profile" "$actual" >&2
    return 1
  fi
}
check_profile integ keychain,integ
check_profile ci ci
printf 'Workflow environment regression tests passed.\n'
