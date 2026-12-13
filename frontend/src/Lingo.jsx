import { useEffect } from 'react'
import HomePage from './home/HomePage.jsx'
import ComingSoon from './layout/ComingSoon.jsx'
import NavBar from './layout/NavBar.jsx'
import { findPage } from './layout/pages.js'
import { useHashRoute } from './layout/useHashRoute.js'
import PronunciationPractice from './pronunciation/PronunciationPractice.jsx'
import SpeechPage from './speech/SpeechPage.jsx'

// Page id -> component. Pages not listed here show <ComingSoon>.
// When a teammate's page reaches main, import it and add it here.
const screens = {
  home: HomePage,
  speak: SpeechPage,
  pronunciation: PronunciationPractice,
}

// The whole site: nav bar + the page named in the URL hash.
export default function Lingo() {
  const page = findPage(useHashRoute())
  const Screen = page.ready ? screens[page.id] : null

  useEffect(() => {
    document.title = page.id === 'home' ? 'Lingo' : `${page.label} · Lingo`
    window.scrollTo(0, 0)
  }, [page])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <NavBar current={page.id} />
      <div className="mx-auto max-w-4xl px-4 py-7 sm:px-6 sm:py-10">
        {Screen ? <Screen /> : <ComingSoon page={page} />}
      </div>
    </div>
  )
}
