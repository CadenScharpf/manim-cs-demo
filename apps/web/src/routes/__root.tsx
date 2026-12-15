import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from '@tanstack/react-router'
import { ArrowUpRight, CodeXml } from 'lucide-react'
import css from '../styles.css?url'

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Sorting Visualizer · Manim-CS' },
      { name: 'description', content: 'Edit an array and render Bubble Sort, Selection Sort or Insertion Sort with Manim-CS.' },
    ],
    links: [{ rel: 'stylesheet', href: css }, { rel: 'icon', href: '/mark.svg', type: 'image/svg+xml' }],
  }),
  component: Root,
})

function Root() {
  const { queryClient } = Route.useRouteContext()
  return <html lang="en">
    <head><HeadContent /></head>
    <body>
      <QueryClientProvider client={queryClient}>
        <a className="skip-link" href="#content">Skip to editor</a>
        <header className="site-header">
          <nav className="shell navigation" aria-label="Main navigation">
            <a className="brand" href="/"><span aria-hidden="true">[ ]</span> Manim-CS</a>
            <div className="nav-links">
              <a href="https://github.com/CadenScharpf/manim-cs-demo"><CodeXml size={16} /> GitHub</a>
              <a href="https://cadenscharpf.com/#work">Back to portfolio <ArrowUpRight size={16} /></a>
            </div>
          </nav>
        </header>
        <main className="shell main" id="content"><Outlet /></main>
        <footer className="site-footer">
          <div className="shell footer-content">
            <span>Rendered with Manim-CS</span>
            <div>
              <a href="https://github.com/CadenScharpf/manim-cs">Python library <ArrowUpRight size={14} /></a>
              <a href="https://pypi.org/project/manimcs/">PyPI <ArrowUpRight size={14} /></a>
            </div>
          </div>
        </footer>
      </QueryClientProvider>
      <Scripts />
    </body>
  </html>
}
