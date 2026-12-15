import { createFileRoute } from '@tanstack/react-router'
import { mediaAccess } from '../../../server/render-api'

export const Route = createFileRoute('/api/internal/media')({
  server: { handlers: { GET: ({ request }) => mediaAccess(request) } },
})
