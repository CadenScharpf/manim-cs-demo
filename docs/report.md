# Implementation report

[Design decisions](specification.md) · [Render contract](rendering.md) · [Operations](operations.md)

## Delivered

- TanStack Start, Router, Form and Query power the editor. Visitors can reorder by pointer or keyboard, share an array, play a matching Manim example and download generated videos. Wide screens place the editor beside the video, with the editor first on mobile.
- PostgreSQL and Drizzle store render jobs and anonymous request ownership. The worker claims durable jobs, runs the original Python library in an isolated child, verifies H.264 MP4s and removes expired media. nginx serves seekable videos. Quotas, cancellation and reuse operate on the shared queue.
- Manim-CS gained reusable sorting traces, consistent scenes, scoped render settings and modern Python packaging. The original `ManimCsEngine.generate()` entry point remains available. Sorting tiles use Pango text. The tested demo pins library commit `686183b697088d8e1cfc88dab1b63eef975773ec`.
- Compose includes a Dev Container workflow, a loopback production build and HomeLab ingress. CI tests each release before advancing the `production` branch. The Windows deploy task uses Git, Docker Compose, an exclusive lock, saved release state and health-checked rollback.
- WindowsHomeLab branch `manimcs-demo-ingress` stages the HTTPS vhost. Portfolio 2.0 branch `manimcs-demo-link` adds the **Try live demo** link to the featured project. Activate both during rollout.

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

Process memory is the maximum resident set recorded for the render process or its subprocesses. Scratch space was sampled every 100 ms. The [full 36-run record](benchmarks.json) includes versions and inputs. The results support the eight-element maximum and 720p30 default. Production times depend on the deployment host and its load.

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
