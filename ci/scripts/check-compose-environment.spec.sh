#!/usr/bin/env bash

set -euo pipefail

cd "$(git rev-parse --show-toplevel)"

# Use demonstration CI secrets even for dev/integ to avoid reading local pass entries.
for profile in docker ci integ; do
  compose_profile="$profile"
  [ "$profile" != docker ] || compose_profile=dev
  KUBECONFIG_HOST_PATH=/tmp/console-test-kubeconfig \
    ARGOCD_INTERNAL_URL=https://unscoped.example.com GITLAB_TOKEN=unscoped \
    HARBOR_ROBOT_EXPIRATION_RO_DAYS=999 NESTJS_HARBOR_ROBOT_EXPIRATION_RO_DAYS=180 \
    NESTJS_HARBOR_ROBOT_EXPIRATION_RW_DAYS=120 NESTJS_HARBOR_ROBOT_EXPIRATION_PROJECT_DAYS=-1 \
    NESTJS_HARBOR_ROBOT_ROTATION_THRESHOLD_DAYS=90 NESTJS_GITLAB_TOKEN=scoped-fake \
    mise -E "$profile" exec -- fnox -P ci exec -- \
    docker compose -f "docker/docker-compose.$compose_profile.yml" config --format json |
    node --input-type=module -e '
      import assert from "node:assert/strict"
      let input = ""
      for await (const chunk of process.stdin) input += chunk
      const { backend, client, fixtures } = JSON.parse(input).services
      const { environment } = backend
      for (const plugin of ["ARGOCD", "GITLAB", "HARBOR", "NEXUS", "OBSERVABILITY", "SONARQUBE", "VAULT"]) {
        assert.equal(environment["USE_" + plugin], "false", "USE_" + plugin + " must be explicitly disabled")
      }
      assert.equal(environment.USE_SERVICE_CHAIN, process.argv[1] === "integ" ? "false" : "true")
      assert.equal(new URL(environment.DB_URL).hostname, "postgres")
      if (process.argv[1] === "ci") {
        assert.equal(environment.NODE_ENV, "production")
        assert.equal(environment.KEYCLOAK_DOMAIN, "keycloak:8080")
        assert.equal(environment.DB_URL, fixtures.environment.DB_URL)
        assert.equal(client.environment.SERVER_HOST, "backend")
      }
      if (process.argv[1] === "integ") {
        assert.equal(environment.NESTJS_HARBOR_ROBOT_EXPIRATION_RO_DAYS, "180")
        assert.equal(environment.NESTJS_HARBOR_ROBOT_EXPIRATION_RW_DAYS, "120")
        assert.equal(environment.NESTJS_HARBOR_ROBOT_EXPIRATION_PROJECT_DAYS, "-1")
        assert.equal(environment.NESTJS_HARBOR_ROBOT_ROTATION_THRESHOLD_DAYS, "90")
        assert.equal(environment.NESTJS_GITLAB_TOKEN, "scoped-fake")
        assert.equal(environment.NESTJS_ARGOCD_INTERNAL_URL ?? undefined, undefined)
        assert.deepEqual(backend.entrypoint, ["bash", "/usr/local/bin/exec-with-nestjs-aliases.sh", "pnpm", "--filter", "backend", "run"])
        assert.ok(backend.volumes.some(({ source, target, read_only }) => source.endsWith("/scripts/exec-with-nestjs-aliases.sh") && target === backend.entrypoint[1] && read_only))
        for (const key of ["HARBOR_ROBOT_EXPIRATION_RO_DAYS", "ARGOCD_INTERNAL_URL", "GITLAB_TOKEN", "KUBECONFIG_CTX", "KEYCLOAK_URL"]) {
          assert.equal(environment[key], undefined, `must not inherit ${key} from the host`)
        }
      }
    ' "$profile"
done
printf 'Compose plugin environment regression tests passed.\n'
