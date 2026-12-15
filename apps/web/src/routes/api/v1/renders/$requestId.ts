import { createFileRoute } from '@tanstack/react-router'
import { cancelRender, getRender } from '../../../../server/render-api'

export const Route = createFileRoute('/api/v1/renders/$requestId')({
  server: {
    handlers: {
      GET: ({ request, params }) => getRender(request, params.requestId),
      DELETE: ({ request, params }) => cancelRender(request, params.requestId),
    },
  },
})
