# Rendering contract and data model

[Specification](specification.md) · Technical details for the agreed behavior

## HTTP contract

Use same-origin JSON under /api/v1. An opaque request identifies one visitor's interest in a render. A job represents the shared computation. Keep requests private to a random, anonymous HttpOnly, SameSite session cookie, Secure in production. Check origin on mutations. No account is required.

| Method and route | Behavior |
| --- | --- |
| POST /api/v1/renders | Validate the payload. Return 200 for a ready hit or 202 for new or joined work. Repeat submissions from the same session for the same outstanding job return the same request. |
| GET /api/v1/renders/{requestId} | Return a snapshot for the owning session. Poll while queued or rendering. |
| DELETE /api/v1/renders/{requestId} | Idempotently withdraw this session's interest. Return 204. Do not delete completed assets. |
| GET /videos/{assetId}.mp4 | Serve only published files through nginx, with video/mp4, byte ranges and a lifetime bounded by expiry. Support native download. |
| GET /api/health/live | Report process liveness without dependency details. |
| GET /api/health/ready | Check database, schema readiness, storage and worker heartbeat. Return 503 when unavailable. |

Example submission

```json
{"algorithm":"bubble-sort","values":[42,17,8,31,12]}
```

Example accepted response

```json
{"requestId":"35af003a-048d-4458-9bfd-546715120660","state":"queued","jobsAhead":2,"cached":false}
```

A ready response includes videoUrl, expiresAt and cached. Curated examples have null expiry. Failed responses include a stable error code, a safe message and retryability. Stop polling on ready, failed, timed_out, cancelled or expired. A retry is a new explicit submission. Indicate when previously loaded video has expired.

Return 400 for malformed JSON, 422 for invalid input, 404 for unknown or unowned requests, 410 for known expired results, 429 with Retry-After for quotas and 503 for temporary capacity or readiness failures. Distinguish a disconnected client from a failed render. Refreshing status after network recovery must not submit another job.

## Shared schema

Version 1 accepts exactly algorithm and values. Allow bubble-sort, selection-sort and insertion-sort. Require a JSON array of 2–8 integers, each 0–999. Preserve order and duplicates. Reject booleans, strings, unknown keys and arbitrary rendering options. Match validation across Zod and Python using common valid and invalid fixtures. Use stricter parsing for comma-separated URL input before constructing JSON.

Derive a SHA-256 cache key from a stable serialization of contract version, algorithm, values, render profile and renderer revision. Include the library commit and rendering environment revision. Clients cannot supply paths, process arguments, quality flags or executable code.

## PostgreSQL ownership

Drizzle migrations are the sole schema authority. Give worker and web processes only the access they need. Store timestamps in UTC.

| Relation | Key fields and invariants |
| --- | --- |
| render_jobs | UUID, cache key, versioned payload, profile, renderer revision, state, creation/start/finish timestamps, claim token, lease deadline, cancellation flag, safe failure code. Index by state and enqueue time. |
| render_requests | UUID, job ID, hashed session identifier, quota identifier, created and cancelled timestamps. Each active request counts as one interested party. |
| render_assets | UUID, job ID, byte count, published time and expiry. The UUID is the storage filename. Curated examples ship as static files outside the cache. |
| quota_events | Keyed digest of trusted client address and event time. Index for rolling-window counts and prune after the required window. |
| worker_heartbeats | Worker ID, last heartbeat and renderer revision. Use for readiness. Claim tokens and deadlines live on jobs. |

## Job lifecycle

1. Validate before queueing. Derive client identity from a verified proxy chain. HomeLab must sanitize inbound forwarding headers. Trust Cloudflare's client address only on verified Cloudflare traffic. Test direct and proxied requests. Avoid raw IPs in application logs.
2. Serialize admission with a short database transaction. Reuse a present, unexpired asset before enforcing new-render limits. For an identical live job, attach a new request subject to the outstanding-request cap. Joining does not consume a new-render credit. Bound new admissions by per-IP and global limits atomically.
3. Enforce one reusable job per cache key with a partial unique index and transactional invalidation of stale entries. Never serve missing files. Preserve terminal records for diagnostics only as long as needed.
4. Workers claim the oldest available job with row locking and SKIP LOCKED. Enforce a global slot limit, renew a claim lease and release database locks before rendering. A stale worker cannot publish after losing its claim.
5. Run the fixed Python entry point as a non-root child using validated data and a job-specific temporary directory. Isolate Manim settings and all partial media. Bound runtime, memory and CPU. Stop the process group, including FFmpeg, on cancellation or timeout.
6. Inspect final video with ffprobe. Require playable H.264, expected dimensions, positive duration and browser-compatible pixel format. Publish by atomic rename on the same volume after checking ownership and capacity. Mark ready only after the file exists. nginx mounts the published directory read-only. Disable listing and access to temporary paths.
7. Lock the job when withdrawing a request. If no interest remains, cancel queued work or signal the running worker to terminate. Prevent new attachments to a stopping job. Resolve races with completion transactionally. Closing a tab alone does not cancel a job.
8. On crashes, reconcile expired leases, orphaned files and abandoned work. Apply bounded recovery and surface persistent failures. Remove scratch files on every exit path. Expire generated media after 24 hours, reserve space for active work and refuse new jobs when the 5 GB budget cannot be respected. Keep curated examples separate.

## Operational signals

Log job and request IDs, queue wait, duration, profile, cache outcome, output size and stable failure category. nginx limits bursts to the render API while cached results stay exempt from render quotas. The worker's status and cleanup commands report queue depth, worker heartbeat age and disk usage. Use cleanup in dry-run mode to preview reconciliation.
