import { pages } from '../layout/pages.js'

export default function HomePage() {
  const sections = pages.filter((page) => page.id !== 'home')

  return (
    <section className="space-y-8" aria-labelledby="home-heading">
      <div>
        <h1 id="home-heading" className="mb-3 text-xl font-bold">Explore Lingo</h1>
        <ul className="grid gap-3 sm:grid-cols-2">
          {sections.map((page) => (
            <li key={page.id}>
              <a
                href={`#${page.id}`}
                className="flex h-full gap-4 rounded-2xl border border-slate-200 bg-white p-5 hover:border-violet-300 hover:bg-violet-50 focus-visible:outline-2 focus-visible:outline-violet-600"
              >
                <span className="text-3xl" aria-hidden="true">{page.icon}</span>
                <span>
                  <span className="flex items-center gap-2 font-bold text-violet-950">
                    {page.label}
                    {!page.ready && (
                      <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
                        coming soon
                      </span>
                    )}
                  </span>
                  <span className="mt-1 block text-sm text-gray-600">{page.description}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
