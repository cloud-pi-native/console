# Development and environment

Read when setting up the workspace, configuring environments or starting Docker stacks.

## Environment configuration

- `mise` pins tools and supplies public configuration. Use `mise.local.toml` or `mise.<profile>.local.toml` for local overrides.
- `fnox` supplies secrets to the child process. Run `mise run setup` after initializing `pass` for local demonstration secrets; CI uses the `ci` profile instead.
- Client, backend and Prisma do not load `.env` files. Docker Compose maps public settings and injects only the secrets used by each service. See [ENVIRONMENTS.md](../../ENVIRONMENTS.md).

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start local Docker infrastructure. Start the applications separately with `mise run backend:dev` and `mise run client:dev`. |
| `pnpm docker:dev` | Start the fully containerized development stack, configured with Compose Watch. |
| `pnpm docker:integ` / `pnpm integ` | Integration mode using a remote environment. |
| `pnpm fullsetup` | Install dependencies, generate Prisma client, build packages and Docker images. |
| `pnpm fullclean` | Clean builds, node_modules and Docker images. |

For E2E stack setup and cleanup, read [Testing and quality gates](testing.md).
