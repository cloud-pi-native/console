# Console Cloud Pi Native

Cloud Pi Native Console is a pnpm monorepo with a Vue client, a NestJS backend, and internalized external-system integrations.

- Toolchain: Node.js 26.x and pnpm 11.8.0 (`package.json`).
- Build: `pnpm build` (recursive workspace builds).
- Client typecheck: `pnpm --filter @cpn-console/client type-check`; `pnpm lint:ts` runs ESLint, not the TypeScript compiler.
- `apps/backend` is the only modifiable backend target; legacy `apps/server`, `apps/nginx-strangler` and `plugins/` were removed. Use Git history for legacy comparisons.

## Working notes and durable documentation

Keep intermediate design notes and plans in `tasks/`, which Git ignores. Do not stage them, even if a generic skill suggests a path under `docs/`. Version a durable design document only after explicit approval to add it to the repository.

## Pull request reviews

Use the `cpn-review` skill from [cloud-pi-native/skills](https://github.com/cloud-pi-native/skills) before publishing a verdict. Every review checks the PR against its ticket, parent/Epic and relevant references, then traces material impacts on documentation and downstream Cloud Pi Native repositories. Explicitly report checks that could not be completed; green CI does not replace them.

## Skills agent

Les skills cpn (préfixe `cpn-`) viennent du dépôt [cloud-pi-native/skills](https://github.com/cloud-pi-native/skills), à installer via le harness :

- `npx skills add cloud-pi-native/skills -g` (Claude Code, Codex, Cursor, OpenCode, …)
- `hermes skills tap add cloud-pi-native/skills` (Hermes)
- ou clone du dépôt et copie dans le répertoire skills de l’agent

Ne jamais committer de skills dans ce dépôt (le répertoire local `.agents/` est ignoré, [cloud-pi-native/skills#18](https://github.com/cloud-pi-native/skills/issues/18)). Correspondance avec l’ancien répertoire vendored : `cpn-code-authoring` devient `cpn-edit`, `cpn-wiki` devient `cpn-doc` ; les autres noms sont inchangés.

## Task-specific instructions

Read the relevant guides before working on their topics; unrelated guides need not be loaded.

| When working on… | Read |
| --- | --- |
| Workspace navigation or locating an implementation | [Project structure](docs/agents/project-structure.md) |
| Backend services, API contracts, auth or legacy behavior | [Backend](docs/agents/backend.md) |
| Integration events, shared hooks or NestJS event parity | [Integration events and shared hooks](docs/agents/plugins.md) |
| Prisma queries, schemas or migrations | [Database](docs/agents/database.md) |
| Local setup, environment files or Docker commands | [Development](docs/agents/development.md) |
| TypeScript code or compiler configuration | [TypeScript](docs/agents/typescript.md) |
| Verification of any change, including Markdown-only changes | [Testing and quality gates](docs/agents/testing.md) |
| Commits, branches, pull requests or releases | [Git and release workflow](docs/agents/git-and-release.md) |
