import { useEffect, useState } from 'react'
import Lingo from './Lingo.jsx'
import AccountPage from './home/AccountPage.jsx'
import { accountRequest } from './account.js'
import { clearAccountProgress, ensureAccountProgress, loadAccountProgress } from './pronunciation/progress.js'

export default function App({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    async function restore() {
      try {
        const { user } = await accountRequest('auth/session')
        if (!alive) return
        await ensureAccountProgress(user.id)
        if (alive) setUser(user)
      } catch (error) {
        if (alive && error.status !== 401) setError(error.message)
      } finally { if (alive) setLoading(false) }
    }
    function expired() { clearAccountProgress(); setUser(null) }
    window.addEventListener('lingo-session-expired', expired)
    restore()
    return () => { alive = false; window.removeEventListener('lingo-session-expired', expired) }
  }, [])
  useEffect(() => {
    if (user) ensureAccountProgress(user.id).catch(error => setError(error.message))
  }, [user])
  async function login(user, importLegacy) {
    await loadAccountProgress(importLegacy, user.id)
    setUser(user)
    setError('')
    window.location.hash = 'home'
  }
  async function logout() {
    try {
      await accountRequest('auth/logout')
      clearAccountProgress()
      setUser(null)
    } catch (error) { setError(error.message) }
  }
  if (loading) return <main className="p-8">Loading Lingo…</main>
  return <>{error && <p className="notice" role="alert">{error}</p>}{user ? (children ? <><button className="action m-4" onClick={logout}>Sign out</button>{children}</> : <Lingo user={user} onLogout={logout} />) : <AccountPage onLogin={login} />}</>
}
