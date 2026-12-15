import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { isPending, type RenderInput, type RenderStatus } from '@demo/contracts'
import { readRender, stopRender, submitRender } from './api'

export interface Video {
  input: RenderInput
  url: string
  poster?: string
  expiresAt: string | null
  example: boolean
}

export const exampleVideo = (input: RenderInput): Video => ({
  input,
  url: '/examples/' + input.algorithm + '.mp4',
  poster: '/examples/' + input.algorithm + '.webp',
  expiresAt: null,
  example: true,
})

export function useRender(initial: Video) {
  const client = useQueryClient()
  const [video, setVideo] = useState(initial)
  const [submission, setSubmission] = useState<{ input: RenderInput; initial: RenderStatus }>()
  const id = submission?.initial.requestId
  const key = ['render', id] as const
  const status = useQuery({
    queryKey: key,
    initialData: submission?.initial,
    enabled: Boolean(id && submission && isPending(submission.initial.state)),
    queryFn: ({ signal }) => readRender(id!, signal),
    refetchInterval: query => query.state.data && !isPending(query.state.data.state) ? false : 2000,
    staleTime: 1500,
    refetchOnMount: false,
    retry: 1,
    refetchOnWindowFocus: query => !!query.state.data && isPending(query.state.data.state),
    refetchOnReconnect: query => !!query.state.data && isPending(query.state.data.state),
  })
  const generate = useMutation({
    mutationFn: submitRender,
    onSuccess: (snapshot, input) => {
      client.setQueryData(['render', snapshot.requestId], snapshot)
      setSubmission({ input, initial: snapshot })
    },
  })
  const cancel = useMutation({
    mutationFn: stopRender,
    onSuccess: async (_, requestId) => {
      const queryKey = ['render', requestId]
      await client.cancelQueries({ queryKey })
      await client.invalidateQueries({ queryKey })
    },
  })
  const data = status.data
  const input = submission?.input
  useEffect(() => {
    if (input && data?.state === 'ready') {
      setVideo({ input, url: data.videoUrl, expiresAt: data.expiresAt, example: false })
    }
  }, [data, input])

  function loadExample(example: Video) {
    if (!generate.isPending && (!data || !isPending(data.state))) {
      setSubmission(undefined)
      generate.reset()
      cancel.reset()
    }
    setVideo(example)
  }

  return {
    video, loadExample, status, generate, cancel, id,
    busy: generate.isPending || (data !== undefined && isPending(data.state)),
  }
}
