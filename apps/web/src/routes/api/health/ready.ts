import { createFileRoute } from '@tanstack/react-router'
import { ready } from '../../../server/render-api'

export const Route = createFileRoute('/api/health/ready')({
  server: { handlers: { GET: () => ready() } },
})
