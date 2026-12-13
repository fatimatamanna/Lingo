import { pages } from './pages.js'

// Same header the team uses on feat/data-ria: white bar, violet wordmark, pill links.
export default function NavBar({ current }) {
  return (
    <header className="border-b border-violet-100 bg-white">
      <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <a href="#home" className="text-2xl font-black tracking-tight text-violet-800">
          Lingo <span className="text-lg font-bold text-violet-400" lang="hi">लिंगो</span>
        </a>
        <nav className="flex flex-wrap gap-1" aria-label="Main navigation">
          {pages.map((page) => {
            const active = page.id === current
            return (
              <a
                key={page.id}
                href={`#${page.id}`}
                aria-current={active ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-violet-600 ${
                  active ? 'bg-violet-100 text-violet-950' : 'text-slate-600 hover:bg-violet-50'
                }`}
              >
                {page.label}
                {!page.ready && <span className="sr-only"> (coming soon)</span>}
              </a>
            )
          })}
        </nav>
      </div>
    </header>
  )
}
