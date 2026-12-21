#!/usr/bin/env bash
set -euo pipefail

version='(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)'
rc='-rc(\.(0|[1-9][0-9]*))?'

die() { printf '%s\n' "$*" >&2; exit 1; }

paths() {
  [[ $1 =~ ^v${version}(${rc})?$ ]] || die "Invalid Console tag: $1"
  stable=${1#v}
  stable=${stable%%-rc*}
  note_path=CHANGELOGS/$stable.md
  audit_path=CHANGELOGS/$stable.anomalies.md
}

fingerprint() {
  local entry
  git ls-tree -r -z "$1" | while IFS= read -r -d '' entry; do
    case ${entry#*$'\t'} in
      "$note_path"|"$audit_path") ;;
      *) printf '%s\0' "$entry" ;;
    esac
  done | sha256sum | cut -d ' ' -f1
}

metadata() {
  local field=$1 expected=$2 actual
  actual=$(awk -v key="$field" 'NR == 1 { next } /^---$/ { exit } index($0, key ": ") == 1 { print substr($0, length(key) + 3) }' <<< "$note")
  [[ $actual == "$expected" ]] || die "$field: expected $expected; review the candidate again"
}

verify_note() {
  local ref=$1 tag=$2 audit checksum status=published
  paths "$tag"
  note=$(git show "$ref:$note_path" 2>/dev/null) || die "missing note $note_path in $ref"
  audit=$(git show "$ref:$audit_path" 2>/dev/null) || die "missing audit $audit_path in $ref"
  [[ $audit =~ [^[:space:]] ]] || die 'Release audit must not be empty'
  body=$(awk 'NR == 1 { if ($0 != "---") exit 1; next } !public && /^---$/ { public = 1; next } public && (started || NF) { started = 1; print } END { if (!started) exit 1 }' <<< "$note") || die 'Release note needs frontmatter and a non-empty body'
  [[ $tag != *-rc* ]] || status=draft
  metadata consoleVersion "$stable"
  metadata candidateTag "$tag"
  metadata status "$status"
  checksum=$(git show "$ref:$audit_path" | sha256sum)
  metadata candidateTree "$(fingerprint "$ref")"
  metadata auditSha256 "${checksum%% *}"
}

json_field() { git show "$1:$2" | jq -er --arg key "$3" '.[$key] | strings | select(length > 0)'; }

check() {
  local base=$1 candidate=$2 next_stable next_pre base_stable base_pre target
  local stable_manifest=.github/release-please-manifest.json pre_manifest=.github/prerelease-please-manifest.json
  next_stable=$(json_field "$candidate" "$stable_manifest" .)
  next_pre=$(json_field "$candidate" "$pre_manifest" .)
  base_stable=$(json_field "$base" "$stable_manifest" .)
  base_pre=$(json_field "$base" "$pre_manifest" .)
  if [[ $next_stable != "$base_stable" ]]; then
    [[ $next_stable == "$next_pre" && $next_stable =~ ^${version}$ ]] || die 'Inconsistent stable Release Please manifests'
    target=$next_stable
  elif [[ $next_pre != "$base_pre" ]]; then
    [[ $next_pre =~ ^${version}${rc}$ ]] || die 'Expected an RC Release Please manifest'
    target=$next_pre
  else
    return 0
  fi
  [[ $(json_field "$candidate" package.json version) == "$target" ]] || die 'Root package version does not match the Release Please tag'
  verify_note "$candidate" "v$target"
  printf 'v%s\n' "$target"
}

case ${1:-} in
  check) [[ $# == 3 ]] || die 'Usage: release-notes.sh check BASE CANDIDATE'; check "$2" "$3" ;;
  fingerprint) [[ $# == 3 ]] || die 'Usage: release-notes.sh fingerprint REF TAG'; paths "$3"; fingerprint "$2" ;;
  render) [[ $# == 2 ]] || die 'Usage: release-notes.sh render TAG'; verify_note "refs/tags/$2" "$2"; printf '%s\n' "$body" ;;
  *) die 'Usage: release-notes.sh {check|fingerprint|render} …' ;;
esac
