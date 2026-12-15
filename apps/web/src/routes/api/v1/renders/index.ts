import { createFileRoute } from '@tanstack/react-router'
import { createRender } from '../../../../server/render-api'

export const Route = createFileRoute('/api/v1/renders/')({
  server: { handlers: { POST: ({ request }) => createRender(request) } },
})
