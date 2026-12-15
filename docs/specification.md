# Manim-CS Demo implementation specification

Approved design · December 15, 2026 · [Project index](../README.md)

Build a public demo that shows what the original Python library can do. A visitor arriving from the portfolio can play an example immediately, change the array, press **Sort**, then watch or download the generated animation. The site requires no account.

The numbered decisions record the design interview. Q36 and Q38 include the latest changes. The [render contract](rendering.md) and [delivery plan](delivery.md) describe the design. The [implementation report](report.md) records the results and measurements.

## Source projects and constraints

| Reference | What carries forward |
| --- | --- |
| [Original React demo](https://github.com/CadenScharpf/manim-cs-web) | The ArraySort page supports Bubble and Selection, 2–4 draggable integers from 0 through 999, duplicates, add and remove controls. Replace the separate loading and download pages with one editor and player. Fold useful tutorial material and sample videos into the demo. |
| [Original Flask server](https://github.com/CadenScharpf/manim-cs-server) | POST /arraysort accepts algorithm and inputValues, waits for generation and returns a filename for GET /getfile. Preserve the render capability. The new client and API ship together. |
| [Python library](https://github.com/CadenScharpf/manim-cs) | ManimCsEngine.generate() drives the animation. The inspected version pins Manim 0.17.3, uses global settings, shared temporary paths and timestamped filenames. Verify the three implemented sorts. Exclude stubs. |
| [Monorepo example](https://github.com/CadenScharpf/monorepo-example-project) | Workspace, Dev Container, Compose, nginx, local tasks and network conventions. |
| [Portfolio 2.0](https://github.com/CadenScharpf/Portfolio-2.0) | TanStack Start, visual system, pnpm and Turbo, production promotion, Windows deployment and ingress conventions. |
| [Windows HomeLab](https://github.com/CadenScharpf/WindowsHomeLab) | Existing TLS reverse proxy, shared ingress and Cloudflare DNS setup. Use nginx/conf.d/portfolio.conf as the routing reference. |

## Product and ownership

- **Q1 — Output.** Use the real library for every uncached input. Return an inline, seekable MP4 with download. Editor motion is independent of the algorithm animation.
- **Q2 — Access.** Anonymous public generation with quotas, validation, storage cleanup and bounded concurrency. No sign-in or initial CAPTCHA.
- **Q3 — Boundaries.** Create a standalone manim-cs-demo monorepo. Keep manim-cs an independent reusable library. Leave both legacy demos intact.
- **Q4 — Scope.** Deliver application, CI and deployment tooling, HomeLab configuration and portfolio link together. Activate production separately.

## Architecture

```mermaid
flowchart LR
  Browser --> Cloudflare --> Edge[HomeLab nginx TLS]
  Edge --> Gateway[manimcs-gateway]
  Gateway --> Web[TanStack Start on Node]
  Web --> DB[(PostgreSQL)]
  Worker[Python worker] --> DB
  Worker --> Child[Isolated Manim-CS process]
  Child --> Storage[(Video volume)]
  Gateway -->|read only| Storage
```

- **Q5 — Web application.** Follow Portfolio with Node 24, React 19, TypeScript, Vite, Tailwind 4, TanStack Start and Router. Use Form for editing, Zod for validation and Query for submission and polling. Start server routes handle the API. Avoid a second Express server.
- **Q6 — Python integration.** Node can spawn Python directly. Choose a private worker consuming queued jobs so that TeX, Manim and FFmpeg stay in their own container with independent limits. Each job gets a fresh process and working directory. No Python HTTP service is required.
- **Q7 — Queue.** PostgreSQL stores durable jobs, cache metadata and request ownership. Drizzle owns migrations. Python uses the same tables and versioned contract. No Redis dependency.

## Visitor experience

- **Q8 — Algorithms.** Launch Bubble, Selection and Insertion after real render tests. A registry maps stable slugs to labels, descriptions, complexity, pseudocode, source links and sample assets. Validate parity against the Python allowlist.
- **Q9 — Input.** Accept 2–8 integers inclusive from 0 to 999, including duplicates. Reject fractions, negatives, empty entries and coercion of invalid values. Test visual fit and runtime before confirming eight.
- **Q10 — Layout.** Preserve the numbered tile interaction with the portfolio's visual identity. Place the editor beside the player on wide screens and above it on mobile. Keep the result and download on this page.
- **Q11 — Teaching.** Show a short explanation, time and auxiliary space complexity and a direct source link. Verify complexity against the implemented variant, including early termination behavior. Distinguish algorithm space from animation overhead.
- **Q12 — First visit.** Prepopulate Bubble Sort with a curated example such as [42, 17, 8, 31, 12] and a matching prerendered video. Prepare examples for all three algorithms. Loading the page consumes no render quota.
- **Q13 — Reuse.** Deduplicate identical ordered inputs, algorithm, quality and renderer version, including jobs already in progress.
- **Q14 — Retention.** Keep curated examples permanently and expire generated results 24 hours after completion. No personal history.

## Resource policy

| Decision | Initial setting | Verification |
| --- | --- | --- |
| Q15 — Encoding | 1280 × 720, 30 fps, H.264 MP4 | Compare 480p at 15 fps, inspect browser playback and label clarity |
| Q16 — Parallelism | One active render globally | Make configurable and check impact on other HomeLab services |
| Q17 — Limits | 2 CPU cores, 2 GB worker memory, 180 seconds per render, 10 pending jobs, 5 GB video budget | Benchmark and exercise saturation, timeout and cleanup |
| Q18 — Abuse prevention | Five new renders per IP in a rolling ten minutes, one outstanding request per IP | Exempt completed cache hits, test proxies and concurrent submits |
| Q19 — Feedback | Poll every two seconds with TanStack Query | Report queue position, rendering, ready, timeout and failure. Never invent a percentage |
| Q20 — Dependency | Pin the original library to an immutable Git commit in uv's lockfile | Include dependency and rendering changes in cache versioning |

## Repository and deployment

**Q21 — Layout.** Use pnpm 11 and Turborepo for TypeScript packages. Manage Python independently with uv and a committed lockfile.

```text
manim-cs-demo/
  .devcontainer/          .vscode/             .github/workflows/
  apps/web/               TanStack Start client and server routes
  apps/renderer/          Python worker, rendering adapter, uv.lock
  packages/database/      Drizzle schema and migrations
  packages/contracts/     versioned schema and cross-language fixtures
  packages/config/        shared TypeScript and tooling settings
  nginx/                  project gateway
  scripts/                checks, deployment and operations
  docs/                   specification, contracts and runbooks
  docker-compose.yml      docker-compose.dev.yml   docker-compose.ingress.yml
  docker.workspace.sh     build.prod.sh
  .env.example            .env.production.example
  package.json            pnpm-workspace.yaml      pnpm-lock.yaml     turbo.json
```

- **Q22 — Local workflow.** Dev Container, VS Code tasks and launch configurations, pnpm dev, HMR, local nginx and PostgreSQL. Use real rendering by default with an optional development-only mock. Propose configurable localhost:18430 after checking availability.
- **Q23 — Automation.** Test changes and promote passing main commits to production. Mirror the portfolio's Windows scheduled task, deployment checks and rollback. See [delivery](delivery.md).
- **Q24 — Networking.** Route manimcs.cadenscharpf.com through HomeLab TLS to manimcs-gateway:80 on homelab-ingress. Only the gateway joins that network. Keep production ports unpublished and use same-origin /api/ and /videos/.
- **Q25 — Portfolio.** Add **Try live demo ↗** to the featured project in apps/portfolio/src/routes/index.tsx. Open a new tab, retain the sorting preview, GitHub and PyPI links, and include **Back to portfolio** in the demo.

## Interaction details

- **Q26 — Editing.** Focus new tiles, allow direct editing, individual removal, add, randomize, clear and drag reorder with dnd-kit. Give tiles stable identities even with equal values. Include keyboard reorder controls, accessible labels, focus recovery and live count. Disable invalid submission with a visible reason.
- **Q27 — Appearance.** Numbered tiles echo the rendered array. Animate insertion, removal and reordering subtly. Honor reduced motion.
- **Q28 — Changes.** Keep the previous result playable and label its original algorithm and values. Flag changed input. Editing during rendering never mutates the submitted snapshot or triggers another job.
- **Q29 — Sharing.** Validate Router search parameters. Copy link restores the selected algorithm and ordered array, for example `/?algorithm=bubble-sort&values=42,17,8,31,12`. Exclude private request identifiers. Invalid links show a recoverable message. Never enqueue on navigation.
- **Q30 — Design.** Open directly into the responsive dark editor. Reuse Portfolio typography, palette, spacing, controls and motion. Keep navigation minimal and the player prominent. Allow eight tiles to wrap without horizontal page scrolling on mobile.
- **Q31 — Details.** Provide collapsible pseudocode and complexity information. Defer synchronized highlighting.
- **Q32 — Cancellation.** A visitor may withdraw their own queued or running request. Terminate work only when the last interested request is cancelled.
- **Q33 — Errors.** Provide actionable messages and retry. Keep stack traces, filesystem paths and internal errors in private logs.
- **Q34 — Operations.** Structured logs, health checks and CLI scripts suffice for launch. No admin dashboard.
- **Q35 — Tests.** Vitest, React Testing Library, PostgreSQL integration, pytest, Playwright, actual Manim and FFmpeg, Pester and shell smoke checks. See [acceptance criteria](delivery.md).
- **Q36 — Library modernization, revised.** Modernize and enhance manim-cs where useful, beyond minimal fixes. Favor backward compatibility, document migrations for breaking changes and keep web concerns out of the library. See [library scope](delivery.md#library-modernization).
- **Q37 — Publication.** Public GitHub target CadenScharpf/manim-cs-demo with README, development, architecture, operational and deployment documentation. Keep secrets, visitor data, temporary renders and local environment files out of Git.
- **Q38 — Execution, revised.** One implementation run after design review, with internal dependency ordering and continuous verification. No approval gates between components. Production activation is a separate operation.
