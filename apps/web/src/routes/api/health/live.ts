import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/health/live')({
  server: { handlers: { GET: () => Response.json({ status: 'live' }, { headers: { 'Cache-Control': 'no-store' } }) } },
})
