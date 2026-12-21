#!/usr/bin/env bash
set -euo pipefail

script=$(cd -- "$(dirname -- "$0")/.." && pwd)/release-notes.sh
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
cd "$work"
git init -q
git config user.name 'Release test'
git config user.email release@example.invalid
mkdir -p .github CHANGELOGS
stable=.github/release-please-manifest.json
pre=.github/prerelease-please-manifest.json
note=CHANGELOGS/10.0.0.md
audit=CHANGELOGS/10.0.0.anomalies.md
commit() { git add -A && git commit -qm "$1"; }
versions() {
  printf '{".":"%s"}\n' "$1" > "$stable"
  printf '{".":"%s"}\n' "$2" > "$pre"
  printf '{"version":"%s"}\n' "$2" > package.json
}
reject() {
  local message=$1 output
  shift
  if output=$(bash "$script" "$@" 2>&1) || [[ $output != *"$message"* ]]; then
    printf 'Expected failure containing %s, got: %s\n' "$message" "$output" >&2
    exit 1
  fi
}
versions 9.29.0 9.29.0
commit base
base=$(git rev-parse HEAD)
echo backport > product
commit backport
[[ -z $(bash "$script" check "$base" HEAD) ]]

for version in 10.0.0-rc 10.0.0-rc.2 10.0.0; do
  git reset -q --hard "$base"
  status=draft
  if [[ $version == *-rc* ]]; then
    versions 9.29.0 "$version"
  else
    versions "$version" "$version"
    status=published
  fi
  commit candidate
  reject 'missing note' check "$base" HEAD
  mkdir -p CHANGELOGS
  printf 'Private audit\n' > "$audit"
  checksum=$(sha256sum "$audit")
  fingerprint=$(bash "$script" fingerprint HEAD "v$version")
  printf '%s\n' '---' 'consoleVersion: 10.0.0' "candidateTag: v$version" "status: $status" \
    "candidateTree: $fingerprint" "auditSha256: ${checksum%% *}" '---' '' '# Public note' > "$note"
  commit notes
  tagged=$(git rev-parse HEAD)
  [[ $(bash "$script" check "$base" HEAD) == "v$version" ]]
  git tag "v$version"
  echo changed > product
  commit 'late candidate change'
  reject candidateTree check "$base" HEAD
  git reset -q --hard "$tagged"
  echo changed >> "$audit"
  commit 'late audit change'
  reject auditSha256 check "$base" HEAD
  git reset -q --hard "$tagged"
  echo 'Later note, not public' > "$note"
  commit 'follow-up after the tag'
  [[ $(bash "$script" render "v$version") == '# Public note' ]]
done
reject 'Invalid Console tag' render v10.0.0/rc
reject 'missing note' render v11.0.0
printf 'Release notes: backport, RC, numbered RC, stable, drift and exact-tag rendering passed.\n'
