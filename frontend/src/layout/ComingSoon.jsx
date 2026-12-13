// Stand-in for a section whose page is not on main yet.
export default function ComingSoon({ page }) {
  return (
    <section className="mx-auto max-w-xl space-y-4" aria-labelledby="coming-soon-heading">
      <h1 id="coming-soon-heading" className="text-3xl font-bold">
        {page.label}
      </h1>
      <div className="rounded-2xl bg-violet-50 p-8 text-center">
        <p className="text-5xl" aria-hidden="true">{page.icon ?? '🚧'}</p>
        <p className="mt-4 text-sm font-semibold tracking-wide text-gray-500">COMING SOON</p>
        <p className="mt-3 text-gray-700">{page.description}</p>
        {page.owner && (
          <p className="mt-3 text-sm text-gray-500">
            {page.owner} is building this page.
          </p>
        )}
      </div>
      <div className="flex gap-3">
        <a href="#home" className="flex-1 rounded-lg border p-3 text-center">
          Back to Home
        </a>
        <a href="#speak" className="flex-1 rounded-lg bg-violet-600 p-3 text-center text-white">
          Try speaking instead
        </a>
      </div>
    </section>
  )
}
