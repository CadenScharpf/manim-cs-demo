import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const folder = fileURLToPath(new URL('../migrations/', import.meta.url))

export async function migrateDatabase(pool: pg.Pool) {
  await migrate(drizzle(pool), { migrationsFolder: folder })
}

async function configureRoles(pool: pg.Pool) {
  const roles = {
    manimcs_web: process.env.WEB_DB_PASSWORD,
    manimcs_worker: process.env.WORKER_DB_PASSWORD,
  } as const
  const conn = await pool.connect()
  try {
    await conn.query('BEGIN')
    for (const [role, password] of Object.entries(roles)) {
      if (!password) throw new Error('Set WEB_DB_PASSWORD and WORKER_DB_PASSWORD')
      const identifier = pg.escapeIdentifier(role)
      const literal = pg.escapeLiteral(password)
      const { rowCount } = await conn.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role])
      if (!rowCount) await conn.query('CREATE ROLE ' + identifier + ' LOGIN')
      await conn.query('ALTER ROLE ' + identifier + ' PASSWORD ' + literal)
    }
    const db = drizzle(conn)
    await db.execute(sql`
      GRANT SELECT ON render_jobs, render_requests, render_assets, quota_events, worker_heartbeats TO manimcs_web;
      GRANT INSERT ON render_jobs, render_requests, quota_events TO manimcs_web;
      GRANT UPDATE (state, cancel_requested, finished_at) ON render_jobs TO manimcs_web;
      GRANT UPDATE (cancelled_at) ON render_requests TO manimcs_web;

      GRANT SELECT ON render_jobs, render_assets, render_requests, worker_heartbeats TO manimcs_worker;
      GRANT UPDATE, DELETE ON render_jobs TO manimcs_worker;
      GRANT INSERT, DELETE ON render_assets TO manimcs_worker;
      GRANT INSERT, UPDATE, DELETE ON worker_heartbeats TO manimcs_worker;
      GRANT SELECT (created_at), DELETE ON quota_events TO manimcs_worker;
    `)
    await conn.query('COMMIT')
  } catch (error) {
    await conn.query('ROLLBACK')
    throw error
  } finally {
    conn.release()
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
  try {
    await migrateDatabase(pool)
    await configureRoles(pool)
    console.log('Database schema and roles ready')
  } catch (error) {
    console.error('Database setup failed', error instanceof Error ? error.name : 'UnknownError')
    process.exitCode = 1
  } finally {
    await pool.end()
  }
}
