import { useEffect } from 'react'
import ComingSoon from './layout/ComingSoon.jsx'
import NavBar from './layout/NavBar.jsx'
import { findPage } from './layout/pages.js'
import { useHashRoute } from './layout/useHashRoute.js'
import Dashboard from './progress/Dashboard.jsx'
import HistoryPage from './pronunciation/HistoryPage.jsx'
import VocabularyPractice from './pronunciation/VocabularyPractice.jsx'
import SentencePracticePage from './pronunciation/SentencePracticePage.jsx'
import { DictionaryPage, TranslationPage } from './ReferencePages.jsx'

export default function Lingo({ user, onLogout }) {
  const { id, params } = useHashRoute()

  const routeId =
    id === 'speak' || id === 'pronunciation'
      ? 'practice'
      : id

  const page = findPage(routeId)
  const reviewId = params.get('review') ?? ''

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
      (page.id === 'home' || page.id === 'dashboard')
        ? 'Lingo'
        : `${page.label} · Lingo`

    window.scrollTo(0, 0)
  }, [page])

  function renderPage() {
    switch (page.ready && page.id) {
      case 'home':
        return <Dashboard user={user} />
      case 'practice':
        return (
          <VocabularyPractice
            key={reviewId}
            reviewId={reviewId}
            userId={user.id}
          />
        )

      case 'dictionary':
        return <DictionaryPage />

      case 'sentence-practice':
        return <SentencePracticePage key={`${reviewId}:${params.get('mode') ?? ''}`} reviewId={reviewId} initialMode={params.get('mode') === 'fill' ? 'fill' : 'speak'} userId={user.id} />

      case 'translate':
        return <TranslationPage />

      case 'history':
        return <HistoryPage />

      case 'dashboard':
        return <Dashboard user={user} />

      default:
        return <ComingSoon page={page} />
    }
  }

  return (
    <div className="app-shell">
      <NavBar current={page.id} user={user} onLogout={onLogout} />

      <main className={`app-content ${['home', 'dashboard', 'translate'].includes(page.id) ? 'app-content-wide' : ''}`}>
        {renderPage()}
      </main>
    </div>
  )
}
