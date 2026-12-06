import { useEffect, useState } from 'react'
import { DictionaryPage, TranslationPage } from './ReferencePages.jsx'
import HistoryPage from './pronunciation/HistoryPage.jsx'
import VocabularyPractice from './pronunciation/VocabularyPractice.jsx'

const pages = [
  ['practice', 'Practice'],
  ['dictionary', 'Dictionary'],
  ['translate', 'Translate'],
  ['history', 'History'],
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
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col items-center gap-6 px-4 py-8">
      <h1 className="text-4xl font-bold text-teal-950">Lingo</h1>
      <nav className="flex flex-wrap justify-center gap-2" aria-label="Main navigation">
        {pages.map(([id, name]) => (
          <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}
            className={`rounded-lg px-3 py-2 font-medium ${page === id ? 'bg-teal-800 text-white' : 'hover:bg-teal-50'}`}>
            {name}
          </a>
        ))}
      </nav>
      {page === 'practice' && <VocabularyPractice key={reviewId} reviewId={reviewId} />}
      {page === 'dictionary' && <DictionaryPage openTranslation={openTranslation} />}
      {page === 'translate' && <TranslationPage draft={draft} />}
      {page === 'history' && <HistoryPage />}
    </main>
  )
}
