#!/usr/bin/env bash

set -euo pipefail

project_dir="$(git rev-parse --show-toplevel)"
cd "$project_dir"
tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
mkdir -p "$tmp_dir/bin"

cat > "$tmp_dir/bin/fnox" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[ "$1" != -P ] || shift 2
[ "$1" = exec ]
shift
[ "$1" = -- ] && shift
exec "$@"
EOF

cat > "$tmp_dir/bin/mise" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
[ "$1" = -E ] && [ "$2" = ci ] && [ "$3" = exec ] && [ "$4" = -- ]
shift 4
exec "$@"
EOF

cat > "$tmp_dir/bin/pnpm" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
printf '%s\n' "$*" > "$PNPM_CALL"
env > "$PNPM_ENV"
exit "${PNPM_EXIT:-0}"
EOF
chmod +x "$tmp_dir/bin/"*

for task in backend:dev backend:test test:unit client:dev playwright:test; do
  command="$(mise tasks info "$task" --json | node --input-type=module -e '
    let input = ""
    for await (const chunk of process.stdin) input += chunk
    process.stdout.write(JSON.parse(input).run.join("\n"))
  ')"
  env -i PATH="$tmp_dir/bin:$PATH" HOME="$HOME" PNPM_CALL="$tmp_dir/call" PNPM_ENV="$tmp_dir/env" \
    NESTJS_SERVER_HOST=localhost NESTJS_SERVER_PORT=3001 \
    NESTJS_KEYCLOAK_PROTOCOL=http NESTJS_KEYCLOAK_DOMAIN=localhost:8090 \
    NESTJS_KEYCLOAK_REALM=dso NESTJS_KEYCLOAK_CLIENT_ID=backend \
    NESTJS_KEYCLOAK_REDIRECT_URI=http://localhost:8080 NESTJS_CONTACT_EMAIL=demo@example.com \
    NESTJS_USE_VAULT=false NESTJS_USE_GITLAB=false NESTJS_PROJECTS_ROOT_DIR='' \
    NESTJS_FUTURE_PUBLIC_VALUE='value with spaces' \
    CLIENT_KEYCLOAK_PROTOCOL=https CLIENT_KEYCLOAK_DOMAIN=browser.example.com \
    CLIENT_KEYCLOAK_REALM=browser-realm CLIENT_KEYCLOAK_REDIRECT_URI=https://console.example.com \
    CLIENT_SERVER_HOST=localhost CLIENT_SERVER_PORT=3001 CLIENT_PORT=8080 CLIENT_KEYCLOAK_CLIENT_ID=frontend \
    CLIENT_OPENCDS_ENABLED=false CLIENT_CONTACT_EMAIL=browser@example.com \
    bash -c "$command"
  if [ "$task" = playwright:test ] || [ "$task" = client:dev ]; then
    grep -Fqx 'KEYCLOAK_PROTOCOL=https' "$tmp_dir/env"
    grep -Fqx 'KEYCLOAK_DOMAIN=browser.example.com' "$tmp_dir/env"
    grep -Fqx 'KEYCLOAK_REALM=browser-realm' "$tmp_dir/env"
    grep -Fqx 'KEYCLOAK_REDIRECT_URI=https://console.example.com' "$tmp_dir/env"
  else
    grep -Fqx 'USE_VAULT=false' "$tmp_dir/env"
    grep -Fqx 'USE_GITLAB=false' "$tmp_dir/env"
    grep -Fqx 'PROJECTS_ROOT_DIR=' "$tmp_dir/env"
    grep -Fqx 'FUTURE_PUBLIC_VALUE=value with spaces' "$tmp_dir/env"
  fi
  case "$task" in
    backend:dev) grep -Fqx -- '--filter @cpn-console/backend run start:dev' "$tmp_dir/call" ;;
    backend:test)
      grep -Fqx -- '--filter @cpn-console/backend test' "$tmp_dir/call"
      grep -Fqx 'NODE_ENV=test' "$tmp_dir/env"
      ;;
    test:unit) grep -Fqx 'test:cov' "$tmp_dir/call" ;;
    client:dev)
      grep -Fqx -- '--filter @cpn-console/client run dev' "$tmp_dir/call"
      grep -Fqx 'KEYCLOAK_CLIENT_ID=frontend' "$tmp_dir/env"
      grep -Fqx 'CLIENT_PORT=8080' "$tmp_dir/env"
      grep -Fqx 'CONTACT_EMAIL=browser@example.com' "$tmp_dir/env"
      ;;
    playwright:test) grep -Fqx -- '--dir playwright exec playwright test --grep @e2e' "$tmp_dir/call" ;;
  esac
  if env PATH="$tmp_dir/bin:$PATH" PNPM_CALL="$tmp_dir/call" PNPM_ENV="$tmp_dir/env" PNPM_EXIT=42 bash -c "$command"; then
    printf 'Task %s swallowed the child failure\n' "$task" >&2
    exit 1
  else
    test "$?" -eq 42
  fi
done
# Use real mise for the profile/task integration check below.
rm "$tmp_dir/bin/mise"
# The hybrid infrastructure task should never resolve application secrets.
cat > "$tmp_dir/bin/fnox" <<'EOF'
#!/usr/bin/env bash
printf 'The hybrid infrastructure task must not invoke fnox.\n' >&2
exit 1
EOF
cat > "$tmp_dir/bin/docker" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" > "$DOCKER_CALL"
EOF
chmod +x "$tmp_dir/bin/docker"
mkdir -p "$tmp_dir/pass"
DOCKER_CALL="$tmp_dir/docker-call" PASSWORD_STORE_DIR="$tmp_dir/pass" PATH="$tmp_dir/bin:$PATH" \
  mise run integ
grep -Fqx 'compose -f docker/docker-compose.local.yml up -d --remove-orphans postgres pgadmin' "$tmp_dir/docker-call"

printf 'Application task environment regression tests passed.\n'
