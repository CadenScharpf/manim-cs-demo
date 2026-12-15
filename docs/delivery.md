# Implementation, verification and rollout

[Specification](specification.md) · [Rendering contract](rendering.md)

## Single implementation run

After specification review, complete the library improvements, demo, tests, workflows, documentation and companion repository changes together. Start the real renderer checks early because their results determine supported inputs and profiles. Build and test the editor against shared fixtures while working on the worker. Finish by exercising the integrated production-like stack. Record exact tested revisions, commands, results and unresolved failures in the repository. Publication and production activation must be distinguishable in the release record.

## Library modernization

The original library can be substantially improved where justified. Preserve its value to Python users outside this website.

- Establish a baseline from the existing package and examples. Exercise ManimCsEngine.generate() with each implemented sort. Inspect Selection Sort's final iteration for a possible FadeOut(None) and reproduce before claiming a fix.
- Evaluate supported Python and Manim versions in an isolated build. Modernize packaging with pyproject.toml, explicit runtime dependencies, development tooling and reproducible CI. Document external dependencies including fonts, TeX, FFmpeg and native libraries actually required.
- Separate pure algorithm steps from scene rendering when it makes correctness and reuse easier to test. Compare outputs with Python's sorted(), preserve duplicate identities and check already sorted inputs. Verify swaps, highlights and final order visually.
- Make output location, quality and temporary storage explicit. Avoid global state leaking between renders, filename collisions and nondeterministic output paths. Provide a typed render result and useful exceptions. Check compatibility for current callers and document deprecations.
- Improve array layout for eight three-digit values and narrow player widths. Keep examples, public API documentation, tests and release notes in the library repo. Smoke-test existing non-sort features affected by shared refactors. Additional algorithm implementations are outside the three-sort launch commitment.
- Pin the tested library commit in the demo and verify a clean install without a sibling checkout. Keep private web quotas, queue logic and session handling in the demo. A package registry release is a separate action.

## Benchmark protocol

Run actual jobs in the constrained worker with one slot, 2 CPU cores, 2 GB RAM and a 180-second deadline. Bypass the result cache. Compare 720p30 and 480p15 for each algorithm. Measure cold start and repeated runs separately. Exercise minimum, typical and worst-case inputs including reverse order, equal values, zeros, repeated maxima and eight distinct three-digit numbers.

Record hardware, Docker settings, commit, Python, Manim and FFmpeg versions, profile, input, elapsed time, peak memory, scratch space, output bytes, duration, playback and clipping. Report sample counts and maximums. Do not extrapolate production capacity solely from a developer machine.

| Algorithm | Input | Profile | Runs | Time | Peak memory | File size | Visual check |
| --- | --- | --- | --- | --- | --- | --- | --- |
| All three | Matrix above | Both | 0 | Pending | Pending | Pending | Pending |

Prefer 720p30 if representative cases meet the deadline and resource budget. If they fail, optimize and rerun, then document the measured tradeoff before changing the default quality or advertised maximum. Never silently drop an algorithm.

## Local development contract

These are planned entry points. Verify commands in a fresh checkout before presenting them as working setup instructions.

1. Copy .env.example to .env. Choose a unique COMPOSE_PROJECT_NAME and free PORT, initially 18430. Keep secrets out of examples.
2. Reopen in the VS Code Dev Container. Install frozen pnpm and uv dependencies. Start nginx, PostgreSQL and worker through Compose. Apply Drizzle migrations.
3. Run Dev:Run or pnpm dev. Reach the same-origin app at http://localhost:18430/. Verify hot reload, browser debugging, Dev:Check apps and Dev:Check nginx. Support Docker workspace commands from the host.
4. Provide a development-only mock worker for fast UI iteration. Keep its assets and keys isolated. Reject mock mode in production.
5. Exercise build.prod.sh with test settings and a local gateway. Smoke-test a real video. Confirm that stopping the stack preserves persistent volumes.

## Acceptance checks

| Suite | Required evidence |
| --- | --- |
| Vitest and React Testing Library | Input boundaries, duplicates, focus, keyboard controls, drag reordering, invalid links, stale result labels, retry and cancellation. |
| Vitest with PostgreSQL | Clean migrations, concurrent admission, single shared job, independent cancellation, quotas, FIFO claims, lease recovery, storage pressure, expiry and cache version changes. |
| pytest | Shared schema fixtures, sort correctness, isolation, duplicate handling, output paths, cleanup, timeout and compatibility. |
| Manim and FFmpeg | Real render per algorithm, decoded video metadata, frame review, playback, range requests and download. Record benchmark results. |
| Playwright | Desktop and mobile example playback, keyboard and pointer editing, copied URL restoration without a render, explicit submission, status updates, editing during work, cancellation, error recovery and successful playback. |
| Production-like Compose | Readiness, private services, read-only media, proxy headers, direct-request spoof resistance, persistence across restart and worker interruption. |
| Pester and shell | Clean and dirty deployment clones, task locking, failed checks, recovery, deployment status and gateway smoke tests. |
| Companion repositories | Portfolio link, new tab, source and PyPI links, existing preview, return navigation and nginx configuration validation. Regression-check the existing portfolio host. |

## CI and publication

Create the public CadenScharpf/manim-cs-demo repository. Verify all included dependencies and examples are publishable. Publish no credentials, generated visitor videos or private environment files. Keep the two original demo repositories intact.

Run formatting, lint, type checks, tests, clean image builds, migrations, real animation smoke tests and production-like route checks on pull requests and main. Run Windows deployment tests separately. Promote only the exact passing main commit after all checks succeed. Use fast-forward updates to production, reject stale runs and never promote from a pull request. Limit write access to the promotion job. Do not install a live deployment task as part of CI.

## Separate live rollout

These steps describe future operator actions. No live changes are part of design review.

1. Confirm the origin certificate covers manimcs.cadenscharpf.com, verify Cloudflare DNS and proxy settings, and confirm Full (strict) TLS where applicable. Check the HomeLab DDNS configuration covers the new hostname. Do not assume the apex certificate covers subdomains.
2. Confirm the external homelab-ingress network exists on the deployment Docker engine. Mirror the portfolio ingress override. Join only the gateway with alias manimcs-gateway and remove the loopback binding. Keep web, database, worker and media private.
3. Prepare a dedicated clean deployment clone on the Windows Docker Desktop host. Configure read-only Git access, Git Bash, production environment file, independent credentials, storage and backups. Verify migration compatibility with rollback.
4. Start the tested revision using the ingress override. Verify gateway health within Docker. Add the HomeLab nginx vhost with HTTP-to-HTTPS redirect, Docker DNS resolution, preserved Host and forwarded HTTPS scheme, sanitized client identity and upstream http://manimcs-gateway:80. Validate nginx before reloading.
5. Smoke-test the public hostname, existing portfolio, example, real submission, status, playback, seek and download. Activate the portfolio link only after the demo is healthy. Coordinate merges with existing automatic deployments.
6. Mirror Portfolio's Windows task with its own name and lock. Run at logon and every minute while signed in. Verify clean checkout, exact production revision, health checks, rollback and status reporting. Document what happens after reboot and how to disable the task.
7. On failure, pause automatic retries, restore the previous known-good revision and recheck public health. Preserve volumes. Restore data only from a verified backup if required. For first-launch failures withdraw the demo link and isolate the new vhost without disrupting other sites.

## Review status

No renderer benchmarks, package upgrades, browser tests, live DNS checks, certificate verification or deployments have taken place as part of this specification. Replace pending entries with evidence during implementation and rollout.
