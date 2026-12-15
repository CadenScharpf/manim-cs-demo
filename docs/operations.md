# Development and operations

## Development

Copy `.env.example` to `.env` using `Copy-Item` on Windows or `cp` in Bash. The gateway binds to `127.0.0.1:18430`. For concurrent checkouts, set a unique `COMPOSE_PROJECT_NAME`, a free `PORT` and the matching `APP_ORIGIN`. Use the host and port from `APP_ORIGIN` in the browser. The API checks this origin on write requests.

Reopen in the VS Code Dev Container or use the Docker workspace commands in the README. **Dev:Check apps** checks Vite and render readiness. **Dev:Check nginx** checks readiness through the gateway. The browser launch configuration uses port 18430. Adjust its URL for a custom port.

The development stack runs real Manim by default. To use a placeholder renderer, set `MOCK_RENDERER=1` with the development override and a separate Compose project name and port. The project name gives the mock its own media volume. The mock adds a delay so the editor can exercise polling and cancellation. The production Compose file uses real rendering.

The Dockerfiles accept an optional BuildKit secret called `build_ca` for the local trust chain. Attach it to the web, migrate and renderer builds in a local Compose override when a trusted TLS inspection certificate is needed. For network requests in a running workspace container, mount the trusted certificate read-only and set `NODE_EXTRA_CA_CERTS` there.

## Tests and common tasks

| Command | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Install from the Node lockfile on Node 24 with pnpm 11 |
| `pnpm lint && pnpm build && pnpm typecheck && pnpm test` | Lint, build, generate the route tree, typecheck and run Vitest |
| `node scripts/renderer-revision.mjs --check` | Verify the cache revision against the renderer lockfile, profile data and render entry point |
| `docker build --target test -t manimcs-renderer-test -f apps/renderer/Dockerfile .` | Build the Python test image with locked dependencies |
| `docker run --rm --cpus 2 --memory 2g manimcs-renderer-test` | Run pytest, including three real Manim renders |
| `bash scripts/smoke-production.sh http://localhost:18430` | Verify editor, readiness, examples and byte ranges through nginx |
| `node scripts/check-renders.mjs http://localhost:18430` | Submit each sort, verify real media, validation, ownership and cache reuse |
| `pnpm exec playwright install chromium && pnpm test:e2e` | Exercise the running local stack with Chromium |
| `Invoke-Pester -Path ./scripts/tests/deploy.Tests.ps1 -EnableExit` | Test Windows deployment and recovery with a disposable Git clone |

For database integration tests, set `TEST_DATABASE_URL` to a disposable PostgreSQL database whose name ends in `_test`. Run Vitest before pytest. Vitest applies Drizzle migrations and both suites reset the test tables. The workflow provides the full test environment.

After a renderer change, regenerate the revision using `node scripts/renderer-revision.mjs`. Build the renderer image and refresh examples using the commands in the [implementation report](report.md). The Python source is pinned to a specific commit by `apps/renderer/pyproject.toml` and `uv.lock`.

## Queue and storage operations

Starting the stack runs the migration service to prepare the schema and roles. The Node app and Python worker have separate database roles. Keep the same project name and credentials across releases. Back up PostgreSQL before schema changes and use backward-compatible migrations so a previous image can still run after a rollback.

```sh
docker compose --env-file .env.example exec renderer python -m renderer.worker status
docker compose --env-file .env.example exec renderer python -m renderer.worker cleanup --dry-run
docker compose --env-file .env.example logs --tail 100 renderer web
```

Use the environment file and Compose overrides for the stack you are inspecting. The cleanup command drops expired assets and abandoned work when called without `--dry-run`. The worker also performs this cleanup on a schedule. Health endpoints expose availability, and container logs carry operational details.

Set `RENDER_PROFILE=sd` for 480p at 15 fps. The default worker is limited to two CPUs and 2 GB of memory. To increase concurrency, set `RENDER_CONCURRENCY` to the global slot limit and scale the renderer service to the same number of replicas. Each container launches one child at a time. For example, use `build.prod.sh --scale renderer=2` with `RENDER_CONCURRENCY=2`. Size memory and disk for all replicas.

## HomeLab production rollout

1. Wait for the passing GitHub Actions run to advance the demo's `production` branch. The Windows task deploys once it has been installed on the host.
2. Prepare a dedicated clean Windows deployment clone with read access to that branch, Git for Windows and Docker Desktop in Linux containers mode. Copy `.env.production.example` to `.env.production`. Generate independent URL-safe passwords and a quota digest secret of at least 32 characters. Preserve `APP_ORIGIN=https://manimcs.cadenscharpf.com`.
3. Confirm the shared `homelab-ingress` network exists on the same Docker engine. Start the stack from Git Bash using `MANIMCS_ENV_FILE=.env.production bash build.prod.sh --ingress`. The demo's gateway joins as `manimcs-gateway:80` with no published port.
4. Verify the Cloudflare DNS entry, its relationship to DDNS and Full (strict) TLS. Install an origin certificate and key covering the subdomain in the `homelab-nginx-tls` volume using the paths in the staged vhost.
5. Verify the edge has a reliable visitor address. HomeLab overwrites `X-Manim-Client` with nginx's resolved peer and honors `CF-Connecting-IP` only from Cloudflare's networks. If Docker Desktop rewrites the peer, establish a verified origin path that preserves visitor identity before exposing anonymous generation. Treat other containers on the shared ingress network as trusted proxies. [Cloudflare IP networks](https://www.cloudflare.com/ips/)
6. Activate HomeLab's `nginx/sites-available/manimcs.conf` after those checks. Validate nginx before reloading. Run the shell smoke checks against public HTTPS, verify a real render and confirm that the portfolio's routes still work. Merge the portfolio link after the demo is reachable.
7. Run `./scripts/deploy.ps1 -Force` in the deployment clone for the first recorded deployment. Then run `./scripts/install-deploy-task.ps1`. **Manim-CS Demo Auto Deploy** polls at logon and once per minute while the host user is signed in. Use `./scripts/deploy.ps1 -Status` and `.deploy/deploy.log` to inspect releases.

On a failed release the task blocks that commit and restores the last verified version. Use `./scripts/deploy.ps1 -Rollback` for a manual rollback or `./scripts/uninstall-deploy-task.ps1` to disable polling. For a first-launch failure with no verified fallback, stop the new stack while preserving its volumes and withdraw the vhost and portfolio link.
