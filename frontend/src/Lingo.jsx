import { useEffect, useState } from 'react'
import HomePage from './home/HomePage.jsx'
import ComingSoon from './layout/ComingSoon.jsx'
import NavBar from './layout/NavBar.jsx'
import { findPage } from './layout/pages.js'
import { useHashRoute } from './layout/useHashRoute.js'
import Dashboard from './progress/Dashboard.jsx'
import HistoryPage from './pronunciation/HistoryPage.jsx'
import PronunciationPractice from './pronunciation/PronunciationPractice.jsx'
import VocabularyPractice from './pronunciation/VocabularyPractice.jsx'
import { DictionaryPage, TranslationPage } from './ReferencePages.jsx'
import SpeechPage from './speech/SpeechPage.jsx'

// The whole site: nav bar + the page named in the URL hash.
// To add a page: list it in layout/pages.js and add a case below.
export default function Lingo() {
  const { id, params } = useHashRoute()
  const page = findPage(id)
  const reviewId = params.get('review') ?? ''

  // Dictionary -> Translate hand-off (kept from the team's App.jsx).
  const [draft, setDraft] = useState(null)
  function openTranslation(text, direction) {
    setDraft({ text, direction })
    window.location.hash = 'translate'
  }

  useEffect(() => {
    document.title = page.id === 'home' ? 'Lingo' : `${page.label} · Lingo`
    window.scrollTo(0, 0)
  }, [page])

  function renderPage() {
    switch (page.ready && page.id) {
      case 'home':
        return <HomePage />
      case 'speak':
        return <SpeechPage />
      case 'pronunciation':
        return <PronunciationPractice />
      case 'practice':
        return <VocabularyPractice key={reviewId} reviewId={reviewId} />
      case 'dictionary':
        return <DictionaryPage openTranslation={openTranslation} />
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
      <div className={`mx-auto px-4 py-7 sm:px-6 sm:py-10 ${page.id === 'home' ? 'max-w-4xl' : 'max-w-2xl'}`}>
        {renderPage()}
      </div>
    </div>
  )
}
