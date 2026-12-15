import { z } from 'zod'
import { profileSchema } from '@demo/contracts'
import type { QueueConfig } from '@demo/database'
import revision from '../renderer-revision.json'

const integer = (fallback: number) => z.coerce.number().int().positive().default(fallback)
const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  APP_ORIGIN: z.url({ protocol: /^https?$/ }),
  IP_HASH_SECRET: z.string().min(32),
  MEDIA_ROOT: z.string().default('/media'),
  RENDER_PROFILE: profileSchema.default('hd'),
  RENDERER_REVISION: z.string().min(1).default(revision.revision),
  PENDING_LIMIT: integer(10),
  RENDERS_PER_IP: integer(5),
  OUTSTANDING_PER_IP: integer(1),
  WORKER_HEARTBEAT_SECONDS: integer(15),
  VIDEO_STORAGE_BYTES: integer(5_000_000_000),
  JOB_RESERVE_BYTES: integer(256_000_000),
  TRUST_GATEWAY: z.enum(['0', '1']).default('0'),
  MOCK_RENDERER: z.enum(['0', '1']).default('0'),
  APP_ENV: z.enum(['production', 'development']).default('production'),
})

export function serverSettings() {
  const env = schema.parse(process.env)
  const origin = new URL(env.APP_ORIGIN).origin
  if (env.APP_ORIGIN !== origin) throw new Error('APP_ORIGIN must be an origin without a trailing slash')
  if (env.MOCK_RENDERER === '1' && env.APP_ENV !== 'development') {
    throw new Error('Mock renderer requires APP_ENV=development')
  }
  const queue: QueueConfig = {
    mediaRoot: env.MEDIA_ROOT,
    profile: env.RENDER_PROFILE,
    revision: env.RENDERER_REVISION + (env.MOCK_RENDERER === '1' ? '-mock' : ''),
    pendingLimit: env.PENDING_LIMIT,
    rendersPerIp: env.RENDERS_PER_IP,
    outstandingPerIp: env.OUTSTANDING_PER_IP,
    heartbeatSeconds: env.WORKER_HEARTBEAT_SECONDS,
    storageBytes: env.VIDEO_STORAGE_BYTES,
    reserveBytes: env.JOB_RESERVE_BYTES,
  }
  return { env, origin, queue }
}
