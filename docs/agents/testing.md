# Testing and quality gates

Read before verifying any change. Select checks by the changed surface.

## Markdown-only changes

Use targeted Markdown, local-link and source-assertion checks, plus
`git diff --check`. Do not run pnpm commands, application tests, E2E stacks
or test hooks unless the user explicitly requests them.

## Application changes

Before reporting completion, run these in order:

1. `pnpm format`
2. `pnpm lint`
3. Targeted Vitest specs for the affected behavior; `pnpm test` runs all unit tests.

Vitest tests are colocated `*.spec.ts` files across `apps/backend`,
`apps/client` and shared packages; backend E2E specs also live in `apps/backend/test/`.

Tooling conventions:

- ESLint flat configuration based on `@antfu/eslint-config`; the version is defined in `pnpm-workspace.yaml`.
- No Prettier except in `backend`.
- Stylelint for client CSS/Vue.

## Playwright E2E

The suite lives in `playwright/`, runs Chromium and Firefox in parallel,
and requires the CI stack and its fixtures. `docker:dev` does not provide
E2E fixtures.

Install the pinned tools with `mise install`. The Compose runner selects the `ci` configuration and fixture secrets automatically.
Stop any active development stack with `mise run docker:dev:clean` before E2E.

Use `mise run docker:e2e-ci`, the only Docker E2E runner, to start the CI stack
and run the full suite. Clean up with `mise run docker:e2e-ci:delete` after the
suite, including failed runs.

For one-spec manual debugging only:

1. Start the CI stack: `mise run docker:ci`.
2. Run `mise -E ci run playwright:test -- e2e-tests/dashboard.spec.ts`.
3. Stop the stack: `mise run docker:ci:clean`.
