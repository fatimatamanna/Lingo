import { useEffect, useState } from 'react'
import { pages } from '../layout/pages.js'

// The backend status check that used to be the whole App.jsx lives here now.
function useBackendStatus() {
  const [status, setStatus] = useState('checking')
  useEffect(() => {
    let active = true
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data) => active && setStatus(data.ok ? 'connected' : 'offline'))
      .catch(() => active && setStatus('offline'))
    return () => {
      active = false
    }
  }, [])
  return status
}

const statusText = {
  checking: ['bg-gray-400', 'Checking backend…'],
  connected: ['bg-green-500', 'Backend connected'],
  offline: ['bg-red-500', 'Backend not running. Start it with ./run.sh'],
}

export default function HomePage() {
  const status = useBackendStatus()
  const [dot, text] = statusText[status]
  const sections = pages.filter((page) => page.id !== 'home')

  return (
    <section className="space-y-8" aria-labelledby="home-heading">
      <div className="rounded-2xl bg-violet-50 px-6 py-10 text-center sm:px-10">
        <p className="text-sm font-semibold tracking-wide text-gray-500">WELCOME TO</p>
        <h1 id="home-heading" className="mt-2 text-5xl font-black tracking-tight text-violet-800">
          Lingo
        </h1>
        <p className="mx-auto mt-4 max-w-md text-lg text-gray-600">
          Learn Hindi by listening, speaking and practicing, all on your own computer.
        </p>

        <div className="mx-auto mt-6 inline-block rounded-xl bg-white px-6 py-4 shadow-sm">
          <p className="text-4xl font-bold text-violet-950" lang="hi">नमस्ते</p>
          <p className="mt-1 text-violet-800" lang="hi-Latn">Namaste</p>
          <p className="text-sm text-gray-500">Hello</p>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a href="#speak" className="rounded-xl bg-violet-600 px-6 py-3 font-semibold text-white hover:bg-violet-700">
            🎙 Start speaking
          </a>
          <a href="#pronunciation" className="rounded-xl border border-violet-200 bg-white px-6 py-3 font-semibold text-violet-800 hover:bg-violet-50">
            Practice pronunciation
          </a>
        </div>

        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-500" role="status">
          <span className={`inline-block h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
          {text}
        </p>
      </div>

      <div>
        <h2 className="mb-3 text-xl font-bold">Explore Lingo</h2>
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
