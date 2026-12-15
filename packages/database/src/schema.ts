import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { RenderInput } from '@demo/contracts'

const utc = (name: string) => timestamp(name, { withTimezone: true })
export const jobState = pgEnum('job_state', ['queued', 'running', 'ready', 'failed', 'timed_out', 'cancelled', 'expired'])

export const jobs = pgTable('render_jobs', {
  id: uuid().primaryKey().defaultRandom(),
  cacheKey: text('cache_key').notNull(),
  input: jsonb().$type<RenderInput>().notNull(),
  profile: text().notNull(),
  revision: text().notNull(),
  state: jobState().notNull().default('queued'),
  createdAt: utc('created_at').notNull().default(sql`clock_timestamp()`),
  startedAt: utc('started_at'),
  finishedAt: utc('finished_at'),
  claimToken: uuid('claim_token'),
  leaseUntil: utc('lease_until'),
  attempts: integer().notNull().default(0),
  cancelRequested: boolean('cancel_requested').notNull().default(false),
  failureCode: text('failure_code'),
}, t => [
  uniqueIndex('render_jobs_reusable').on(t.cacheKey).where(sql`${t.state} in ('queued','running','ready') and not ${t.cancelRequested}`),
  index('render_jobs_queue').on(t.state, t.createdAt, t.id),
  check('render_jobs_attempts', sql`${t.attempts} >= 0`),
])

export const requests = pgTable('render_requests', {
  id: uuid().primaryKey().defaultRandom(),
  jobId: uuid('job_id').notNull().references(() => jobs.id, { onDelete: 'cascade' }),
  sessionKey: text('session_key').notNull(),
  addressKey: text('address_key').notNull(),
  createdAt: utc('created_at').notNull().defaultNow(),
  cancelledAt: utc('cancelled_at'),
}, t => [
  index('render_requests_job').on(t.jobId),
  index('render_requests_address').on(t.addressKey).where(sql`${t.cancelledAt} is null`),
  uniqueIndex('render_requests_interest').on(t.jobId, t.sessionKey).where(sql`${t.cancelledAt} is null`),
])

export const assets = pgTable('render_assets', {
  id: uuid().primaryKey(),
  jobId: uuid('job_id').notNull().unique().references(() => jobs.id, { onDelete: 'cascade' }),
  byteCount: bigint('byte_count', { mode: 'number' }).notNull(),
  publishedAt: utc('published_at').notNull().defaultNow(),
  expiresAt: utc('expires_at').notNull(),
}, t => [
  check('positive_asset_bytes', sql`${t.byteCount} > 0`),
  index('render_assets_expiry').on(t.expiresAt),
])

export const quotas = pgTable('quota_events', {
  id: uuid().primaryKey().defaultRandom(),
  addressKey: text('address_key').notNull(),
  createdAt: utc('created_at').notNull().defaultNow(),
}, t => [index('quota_events_address_time').on(t.addressKey, t.createdAt)])

export const workers = pgTable('worker_heartbeats', {
  id: uuid().primaryKey(),
  revision: text().notNull(),
  lastSeen: utc('last_seen').notNull().defaultNow(),
})
