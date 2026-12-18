import { useEffect, useState } from 'react'
import HomePage from './home/HomePage.jsx'
import ComingSoon from './layout/ComingSoon.jsx'
import NavBar from './layout/NavBar.jsx'
import { findPage } from './layout/pages.js'
import { useHashRoute } from './layout/useHashRoute.js'
import Dashboard from './progress/Dashboard.jsx'
import HistoryPage from './pronunciation/HistoryPage.jsx'
import VocabularyPractice from './pronunciation/VocabularyPractice.jsx'
import { DictionaryPage, TranslationPage } from './ReferencePages.jsx'

export default function Lingo() {
  const { id, params } = useHashRoute()

  const routeId =
    id === 'speak' || id === 'pronunciation'
      ? 'practice'
      : id

  const page = findPage(routeId)
  const reviewId = params.get('review') ?? ''

  const [draft, setDraft] = useState(null)

  function openTranslation(text, direction) {
    setDraft({ text, direction })
    window.location.hash = 'translate'
  }

  useEffect(() => {
    if (id === 'speak' || id === 'pronunciation') {
      const query = params.toString()
      window.location.hash = query
        ? `practice?${query}`
        : 'practice'
    }
  }, [id, params])

  useEffect(() => {
    document.title =
      page.id === 'home'
        ? 'Lingo'
        : `${page.label} · Lingo`

    window.scrollTo(0, 0)
  }, [page])

  function renderPage() {
    switch (page.ready && page.id) {
      case 'home':
        return <HomePage />

      case 'practice':
        return (
          <VocabularyPractice
            key={reviewId}
            reviewId={reviewId}
          />
        )

      case 'dictionary':
        return (
          <DictionaryPage
            openTranslation={openTranslation}
          />
        )

      case 'translate':
        return <TranslationPage draft={draft} />

      case 'history':
        return <HistoryPage />

      case 'dashboard':
        return <Dashboard />

      default:
        return <ComingSoon page={page} />
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <NavBar current={page.id} />

      <div
        className={`mx-auto px-4 py-7 sm:px-6 sm:py-10 ${
          page.id === 'home'
            ? 'max-w-4xl'
            : 'max-w-2xl'
        }`}
      >
        {renderPage()}
      </div>
    </div>
  )
}