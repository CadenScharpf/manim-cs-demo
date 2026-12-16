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

This application is reserved for future onboarding to the shared hosting platform. A successful production Git promotion does not mean the demo is publicly deployed; keep the route and central app automation disabled until the hosting operator verifies it.

1. Wait for the passing GitHub Actions tests (workspace, real rendering, browser/smoke checks and Windows deployment tests). The pinned public reusable promotion workflow at `3f286efa68bff989d0b0a88afb4e6a57b8d4fc45` advances `production` only for a passing current main push and fast-forward update. No hosting secrets are passed.
2. Prepare a dedicated clean deployment clone with read access to `production`, Git for Windows and Docker Desktop in Linux containers mode. Copy `.env.production.example` to ignored `.env.production`. Generate independent URL-safe passwords and a quota digest secret of at least 32 characters; set the intended HTTPS `APP_ORIGIN`. Do not commit the production environment file.
3. Use the standard production base and ingress override with a unique stable Compose project name. Only the gateway joins the shared ingress network as `manimcs-gateway:80`; database, renderer and media services stay private. Do not publish host ports. The hosting platform's initialization and readiness checks must precede publishing the hostname.
4. Register the site using the hosting platform's approved registry and shared tunnel. No dedicated tunnel, direct-origin DNS, router port forward, origin SSL key or separate scheduled app task is required. The shared edge must validate the trusted connector and overwrite `X-Manim-Client` with the validated visitor address. Never trust a visitor-supplied identity header.
5. Once the hosting operator has staged the approved route, run `bash scripts/smoke-production.sh https://manimcs.cadenscharpf.com` and perform a real render and playback; verify anonymous quotas and media controls. Confirm existing sites are unaffected. Enable central deployment only after a verified release is recorded. Publish the portfolio link only after the demo is reachable and verified.
6. Use the central hosting operator commands for normal polling, status, rollback, offboarding and recovery once the shared deployment engine has been adopted. Until then, keep this app unregistered for active deployment; the existing app-local deployment scripts remain as test/compatibility tooling, not instructions to install a competing task.

If initial onboarding fails, withdraw the staged public route and preserve database/media volumes. If a later release fails, use the last verified compatible revision and public smoke checks to recover. Do not delete persistent data or recreate the production environment as part of routine rollback.
