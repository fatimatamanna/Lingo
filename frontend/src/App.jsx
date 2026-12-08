import { useEffect, useState } from 'react'
import { DictionaryPage, TranslationPage } from './ReferencePages.jsx'
import HistoryPage from './pronunciation/HistoryPage.jsx'
import VocabularyPractice from './pronunciation/VocabularyPractice.jsx'
import Dashboard from './progress/Dashboard.jsx'

const pages = [
  ['practice', 'Practice'],
  ['dictionary', 'Dictionary'],
  ['translate', 'Translate'],
  ['history', 'History'],
  ['dashboard', 'Dashboard'],
]

function readRoute() {
  const [page, search] = window.location.hash.slice(1).split('?', 2)
  const reviewId = new URLSearchParams(search).get('review') ?? ''
  return { page: pages.some(([id]) => id === page) ? page : 'practice', reviewId }
}

export default function App() {
  const [{ page, reviewId }, setRoute] = useState(readRoute)
  const [draft, setDraft] = useState(null)
  useEffect(() => {
    const update = () => setRoute(readRoute())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])

  function openTranslation(text, direction) {
    setDraft({ text, direction })
    window.location.hash = 'translate'
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-violet-100 bg-white">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a className="text-2xl font-black tracking-tight text-violet-800" href="#practice">Lingo</a>
          <nav className="flex flex-wrap gap-1" aria-label="Main navigation">
            {pages.map(([id, name]) => (
              <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-violet-600 ${page === id ? 'bg-violet-100 text-violet-950' : 'text-slate-600 hover:bg-violet-50'}`}>
                {name}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-7 sm:px-6 sm:py-10">
        {page === 'practice' && <VocabularyPractice key={reviewId} reviewId={reviewId} />}
        {page === 'dictionary' && <DictionaryPage openTranslation={openTranslation} />}
        {page === 'translate' && <TranslationPage draft={draft} />}
        {page === 'history' && <HistoryPage />}
        {page === 'dashboard' && <Dashboard />}
      </main>
    </div>
  )
}
