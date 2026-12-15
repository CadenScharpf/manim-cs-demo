CREATE TYPE job_state AS ENUM ('queued', 'running', 'ready', 'failed', 'timed_out', 'cancelled', 'expired');
--> statement-breakpoint
CREATE TABLE render_jobs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cache_key text NOT NULL,
    input jsonb NOT NULL,
    profile text NOT NULL,
    revision text NOT NULL,
    state job_state NOT NULL DEFAULT 'queued',
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    started_at timestamptz,
    finished_at timestamptz,
    claim_token uuid,
    lease_until timestamptz,
    attempts integer NOT NULL DEFAULT 0 CONSTRAINT render_jobs_attempts CHECK (attempts >= 0),
    cancel_requested boolean NOT NULL DEFAULT false,
    failure_code text
);
CREATE UNIQUE INDEX render_jobs_reusable ON render_jobs (cache_key)
    WHERE state IN ('queued', 'running', 'ready') AND NOT cancel_requested;
CREATE INDEX render_jobs_queue ON render_jobs (state, created_at, id);
--> statement-breakpoint
CREATE TABLE render_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid NOT NULL REFERENCES render_jobs (id) ON DELETE CASCADE,
    session_key text NOT NULL,
    address_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    cancelled_at timestamptz
);
CREATE INDEX render_requests_job ON render_requests (job_id);
CREATE INDEX render_requests_address ON render_requests (address_key) WHERE cancelled_at IS NULL;
CREATE UNIQUE INDEX render_requests_interest ON render_requests (job_id, session_key) WHERE cancelled_at IS NULL;
--> statement-breakpoint
CREATE TABLE render_assets (
    id uuid PRIMARY KEY,
    job_id uuid NOT NULL UNIQUE REFERENCES render_jobs (id) ON DELETE CASCADE,
    byte_count bigint NOT NULL CONSTRAINT positive_asset_bytes CHECK (byte_count > 0),
    published_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz NOT NULL
);
CREATE INDEX render_assets_expiry ON render_assets (expires_at);
--> statement-breakpoint
CREATE TABLE quota_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    address_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX quota_events_address_time ON quota_events (address_key, created_at);
--> statement-breakpoint
CREATE TABLE worker_heartbeats (
    id uuid PRIMARY KEY,
    revision text NOT NULL,
    last_seen timestamptz NOT NULL DEFAULT now()
);
