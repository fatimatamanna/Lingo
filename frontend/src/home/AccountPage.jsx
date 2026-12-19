import { useState } from 'react'
import { accountRequest } from '../account.js'

export default function AccountPage({ onLogin }) {
  const [signup, setSignup] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const password = String(form.get('password') ?? '')
    if (signup && password.length < 12) {
      setError('Your password must contain at least 12 characters.')
      return
    }
    if (new TextEncoder().encode(password).length > 256) {
      setError('Your password is too long. Choose a shorter password.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { user } = await accountRequest(signup ? 'auth/register' : 'auth/login', {
        email: form.get('email'), password, name: form.get('name'),
      })
      await onLogin(user, signup && form.has('importLegacy'))
    } catch (error) { setError(error.message) }
    finally { setBusy(false) }
  }
  return (
    <main className="account-landing">
      <section className="landing-hero">
        <a className="brand" href="#home">Lingo <span lang="hi">लिंगो</span></a>
        <div className="hero-content">
          <h1>Find your voice in Hindi.</h1>
          <p>Practice everyday words, build confidence speaking, and see how far you have come.</p>
          <div className="hero-illustration" aria-hidden="true">
            <div className="word-card word-card-main"><strong lang="hi">नमस्ते</strong><span>Namaste · Hello</span></div>
            <div className="word-card word-card-small"><strong lang="hi">धन्यवाद</strong><span>Thank you</span></div>
          </div>
        </div>
      </section>
      <section className="login-side">
        <form className="login-form" onSubmit={submit}>
          <h2>{signup ? 'Create your account' : 'Welcome back'}</h2>
          <p>{signup ? 'Start your personal Hindi learning journey.' : 'Sign in to continue your practice.'}</p>
          {signup && <label>Name<input name="name" autoComplete="name" required maxLength={100} /></label>}
          <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
          <label>Password<input name="password" type="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={signup ? 12 : 1} maxLength={256} /></label>
          {signup && <><p className="text-sm text-slate-500">Use at least 12 characters.</p><label className="import-option"><input type="checkbox" name="importLegacy" /> Import previous practice from this browser</label></>}
          {error && <p role="alert" className="notice">{error}</p>}
          <button className="login-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}</button>
          <button type="button" className="switch-account" disabled={busy} onClick={() => { setSignup(!signup); setError('') }}>{signup ? 'Already have an account? Sign in' : 'New to Lingo? Create an account'}</button>
        </form>
      </section>
    </main>
  )
}
