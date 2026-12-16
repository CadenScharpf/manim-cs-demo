# Manim-CS Demo

Choose a sorting algorithm, edit an array and render a Manim-CS video. The demo supports Bubble Sort, Selection Sort and Insertion Sort with 2–8 integers from 0 to 999. Matching examples play immediately, and generated videos can be watched or downloaded.

## Run locally

Install Docker with Compose v2. Start the production build on loopback with the example settings.

```sh
docker compose --env-file .env.example up --build -d --wait
bash scripts/smoke-production.sh http://localhost:18430
```

Open [localhost:18430](http://localhost:18430). Use `docker compose --env-file .env.example down` to stop the project and keep its volumes.

For development, copy `.env.example` to `.env` and reopen in the VS Code Dev Container. Run **Dev:Run** or `pnpm dev`. The nginx gateway serves the editor and video files from the same address. From the host, use `bash docker.workspace.sh pnpm install --frozen-lockfile` followed by `bash docker.workspace.sh pnpm dev`.

## Documentation

- [Specification and decisions Q1–Q38](docs/specification.md)
- [Render API, job lifecycle and data model](docs/rendering.md)
- [Delivery and test criteria](docs/delivery.md)
- [Implementation report and benchmark results](docs/report.md)
- [Development, operations and HomeLab rollout](docs/operations.md)

TanStack Start serves the editor and API. PostgreSQL holds the queue. A private Python worker uses the pinned [Manim-CS library](https://github.com/CadenScharpf/manim-cs/tree/demo-renderer) and publishes verified MP4s for nginx to serve. The live demo is [manimcs.cadenscharpf.com](https://manimcs.cadenscharpf.com/). Production hosting uses the shared HomeLab tunnel, registry and single central deployment task; see [operations](docs/operations.md#homelab-production-operations). Do not install a separate Manim task or tunnel on that host.
