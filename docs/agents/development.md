# Development and environment

Read when setting up the workspace, configuring environments or starting Docker stacks.

## Environment configuration

- `mise` pins tools and supplies public configuration. Use `mise.local.toml` or `mise.<profile>.local.toml` for local overrides.
- `fnox` supplies secrets to the child process. Run `mise run setup` for demonstration secrets; macOS uses the native keychain and Linux defaults to initialized `pass`, with Secret Service as an option. CI uses the separate `ci` profile.
- Client, backend and Prisma do not load `.env` files. Docker Compose maps public settings and injects only the secrets used by each service. See [ENVIRONMENTS.md](../../ENVIRONMENTS.md).

## Commands

| Command | Purpose |
| --- | --- |
| `mise run dev` | Start local Docker infrastructure. Start the applications separately with `mise run backend:dev` and `mise run client:dev`. |
| `mise run docker:dev` | Start the fully containerized development stack, configured with Compose Watch. |
| `mise run docker:integ` / `mise run integ` | Integration mode using a remote environment. |
| `mise run fullsetup` | Install dependencies, generate Prisma client, build packages and Docker images. |
| `mise run fullclean` | Clean builds, node_modules and Docker images. |

For E2E stack setup and cleanup, read [Testing and quality gates](testing.md).
