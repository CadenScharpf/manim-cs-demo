# Implementation report

> Historical implementation-time evidence. The standalone hosting/task proposal and rollout status below describe the original plan, not current instructions. The live app now uses the shared HomeLab central deployment and tunnel; see [current operations](operations.md#homelab-production-operations).

[Design decisions](specification.md) · [Render contract](rendering.md) · [Operations](operations.md)

## Delivered

- TanStack Start, Router, Form and Query power the editor. Visitors can reorder by pointer or keyboard, share an array, play a matching Manim example and download generated videos. Wide screens place the editor beside the video, with the editor first on mobile.
- PostgreSQL and Drizzle store render jobs and anonymous request ownership. The worker claims durable jobs, runs the original Python library in an isolated child, verifies H.264 MP4s and removes expired media. nginx serves seekable videos. Quotas, cancellation and reuse operate on the shared queue.
- Manim-CS gained reusable sorting traces, consistent scenes, scoped render settings and modern Python packaging. The original `ManimCsEngine.generate()` entry point remains available. Sorting tiles use Pango text. The demo pins library commit `be32596f2b1a1c5e47ed8ca134e639d335fc2c11`.
- Compose includes a Dev Container workflow, a loopback production build and HomeLab ingress. CI tests each release before advancing the `production` branch. The Windows deploy task uses Git, Docker Compose, an exclusive lock, saved release state and health-checked rollback.
- The HomeLab HTTPS vhost and Portfolio **Try live demo** link are staged for rollout. [HomeLab branch](https://github.com/CadenScharpf/WindowsHomeLab/tree/manimcs-demo-ingress) · [Portfolio branch](https://github.com/CadenScharpf/Portfolio-2.0/tree/manimcs-demo-link)

## Verification

| Check | Result |
| --- | --- |
| TypeScript | Build, lint and type checks passed. Vitest passed 17 cases, including PostgreSQL integration and React component tests. |
| Python | Eight Manim-CS library tests and 23 worker tests passed, including all three MP4s and claims, expiry, cancellation and storage tests. |
| Browser | All four Chromium scenarios passed. The drag and share scenario also passed twice in isolation. |
| Compose and nginx | Real render and range smoke checks passed on loopback and through a separate TLS proxy using the staged HomeLab vhost. Gateway tests rejected untrusted address headers. Cache hits survived a web and worker restart. |
| Development | Vite and nginx both reported readiness in the Docker workspace. The development-only renderer accepted a job. |
| Companion repositories | Portfolio type checks and production smoke tests passed. The staged HomeLab vhost passed `nginx -t` with a local fixture certificate. |
| Windows deploy scripts | Pester passed clean checkout, locking, promotion, health-check failure and rollback tests with disposable fixtures. |

## Benchmark

Tested on an Intel Core i9-12900K in Linux Docker Desktop containers on Windows with one render at a time, a two-CPU limit and a 2 GB memory limit. The benchmarks bypassed the queue and cache and used the same render entry point as the worker. Each run used a new Python process. The reverse-order case ran twice per algorithm and quality. Other cases ran once per quality and algorithm. Inputs covered two elements, the five-element default, eight descending three-digit values, eight equal values and repeated zeros and maxima.

| Algorithm | Profile | Runs | Longest elapsed | Peak process memory | Largest file | Peak sampled scratch |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Bubble | 720p30 | 6 | 8.24 s | 328 MiB | 1.13 MiB | 2.42 MiB |
| Selection | 720p30 | 6 | 5.73 s | 351 MiB | 0.64 MiB | 1.41 MiB |
| Insertion | 720p30 | 6 | 8.13 s | 335 MiB | 1.14 MiB | 2.32 MiB |
| Bubble | 480p15 | 6 | 4.72 s | 215 MiB | 0.70 MiB | 1.37 MiB |
| Selection | 480p15 | 6 | 6.23 s | 224 MiB | 0.41 MiB | 0.82 MiB |
| Insertion | 480p15 | 6 | 4.82 s | 218 MiB | 0.71 MiB | 1.45 MiB |

Process memory is the maximum resident set recorded for the render process or its subprocesses. Scratch space was sampled every 100 ms. The [full 36-run record](benchmarks.json) includes versions and inputs. Benchmark renders used library revision `686183b6`. The pinned successor changes only package discovery. The results support the eight-element maximum and 720p30 default. Production times depend on the deployment host and its load.

## Reproduce examples and benchmarks

Run from Bash in the repository root.

```sh
docker build --target runtime -t manimcs-renderer -f apps/renderer/Dockerfile .
mkdir -p benchmarks-local
docker run --rm --network none --cpus 2 --memory 2g \
  --mount "type=bind,source=$PWD/benchmarks-local,target=/out" \
  manimcs-renderer python -m renderer.benchmark benchmark /out
docker run --rm --network none --cpus 2 --memory 2g \
  --mount "type=bind,source=$PWD/apps/web/public/examples,target=/out" \
  manimcs-renderer python -m renderer.benchmark examples /out
```

Make sure UID 10001 can write to the host output directory when generating artifacts.

## Rollout status

Production deployment is separate. Public DNS, origin certificate coverage, the live Cloudflare peer path and Windows task installation are pending checks on the deployment host.
