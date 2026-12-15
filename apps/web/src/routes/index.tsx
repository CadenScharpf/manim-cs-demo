import { createFileRoute } from '@tanstack/react-router'
import { parseEditorSearch } from '../editor/algorithms'
import { SortingEditor } from '../editor/SortingEditor'

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) => {
    const parsed = parseEditorSearch(search)
    if (parsed.invalid) return { invalid: true as const }
    return {
      ...(search.algorithm !== undefined && { algorithm: parsed.algorithm }),
      ...(search.values !== undefined && { values: parsed.values }),
      ...(search.invalid === true && { invalid: true as const }),
    }
  },
  head: () => ({ links: [{ rel: 'canonical', href: 'https://manimcs.cadenscharpf.com/' }] }),
  component: Demo,
})

function Demo() {
  const search = Route.useSearch()
  const { algorithm, values } = parseEditorSearch(search)
  return <SortingEditor key={algorithm + ':' + values} initial={{ algorithm, values }} sharedLinkInvalid={search.invalid === true} />
}
