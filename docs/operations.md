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

## HomeLab production operations

The demo is live at [manimcs.cadenscharpf.com](https://manimcs.cadenscharpf.com/). The verified initial release completed public smoke and a new real render with seekable/downloadable MP4. Production Git promotion alone is not evidence of a running deployment: inspect the central host's verified app state.

The pinned public reusable promotion workflow at `3f286efa68bff989d0b0a88afb4e6a57b8d4fc45` advances `production` only for a passing current main push using a fast-forward update. Workspace, real-render, browser/smoke and Windows deployment tests execute first. No hosting secrets are passed. Review and test workflow changes before updating the pin.

The production contract:
- A dedicated clean clone and ignored `.env.production` with independent URL-safe database passwords and quota digest secret, and `APP_ORIGIN=https://manimcs.cadenscharpf.com`. Preserve existing credentials and volumes; never regenerate them for ordinary upgrades.
- Base and ingress Compose files use the registered `manimcs-demo` project. Only the gateway joins the application ingress network as `manimcs-gateway:80`; database, renderer and media remain private. No host ports.
- The existing shared Cloudflare Tunnel's exact published hostname routes to HTTP service `homelab-edge:8082` with the original Host header. The private edge accepts identity only from the trusted connector and overwrites `X-Manim-Client` with the validated visitor address. Never trust a visitor-supplied identity header. Do not create a dedicated tunnel, direct-origin DNS, router port forward or origin certificate.
- The single HomeLab deployment task runs at logon and every minute while its account is signed in. It uses the shared central engine. The app-local deploy and installer scripts are compatibility/test tooling, not live operational instructions on this host.

From the HomeLab platform production clone, the hosting operator uses:

```powershell
cd "$env:USERPROFILE\HomeLab\WindowsHomeLab"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Deploy-HomeLab.ps1 -Status -App manimcs
Get-ScheduledTaskInfo -TaskName 'HomeLab Auto Deploy'
Get-Content "$env:USERPROFILE\HomeLab\manim-cs-demo\.deploy\central-deploy.log" -Tail 30
```

Use central `-App manimcs -Force` only for a reviewed production tip, `-App manimcs -Verify` for a matching privately ready/current revision, or `-App manimcs -Rollback` for a compatible verified fallback. Inspect pending state before explicit recovery; preserve media and PostgreSQL volumes, ignored environment and deployment history. Rollback of code cannot undo incompatible database migrations.

For a new host or re-onboarding, use the platform operator's registration, private preparation, route-only publication and first public verification gates; do not enable automatic deployment or publish the Portfolio link before real-render and public health checks pass. Withdraw an unsuccessful first-launch route and preserve data. Never install a competing task. See the platform's central deployment runbook for recovery and offboarding.

For ongoing public checks, run `bash scripts/smoke-production.sh https://manimcs.cadenscharpf.com` and, when necessary, perform a small controlled real render to verify polling, playback and downloads. Use disposable/local automated tests for repeated quota, ownership, cancellation and cache checks to avoid unnecessary production rendering. Confirm neighboring sites still serve.
