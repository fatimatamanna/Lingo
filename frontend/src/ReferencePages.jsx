import { useState } from 'react'
import { request } from './pronunciation/progress.js'

const hindi = /[\u0900-\u097f]/

export function DictionaryPage({ openTranslation }) {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function search(event) {
    event.preventDefault()
    setBusy(true)
    setResult(null)
    setError('')
    setSubmitted(query.trim())
    try {
      setResult(await request('dictionary', { query: query.trim().normalize('NFC') }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="practice w-full space-y-4" aria-labelledby="dictionary-heading">
      <h2 id="dictionary-heading" className="text-2xl font-semibold">Dictionary</h2>
      <form className="space-y-2" onSubmit={search}>
        <label htmlFor="lookup" className="block">Hindi word, Roman Hindi, or English meaning</label>
        <div className="flex flex-wrap gap-2">
          <input id="lookup" className="min-w-0 flex-1 rounded-lg border border-gray-400 p-2" type="search"
            value={query} maxLength={128} required onChange={(event) => setQuery(event.target.value)} />
          <button disabled={busy || !query.trim()}>Search</button>
        </div>
      </form>
      {busy && <p role="status">Searching the dictionary…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <>
          {result.suggested && <h3 className="font-semibold">Did you mean…</h3>}
          {!result.words.length && <p role="status">No dictionary match for “{submitted}”.</p>}
          {(result.suggested || !result.words.length) && (
            <button type="button" onClick={() => openTranslation(submitted, hindi.test(submitted) ? 'hi-en' : 'en-hi')}>
              Translate “{submitted}”
            </button>
          )}
          <ul className="space-y-3">
            {result.words.map((word) => (
              <li key={word.id} className="rounded-xl border border-gray-300 bg-white p-4">
                <h3 className="text-xl font-semibold" lang="hi">{word.hindi}</h3>
                <p lang="hi-Latn">{word.romanized}</p>
                {word.english ? <p className="mt-2">{word.english}</p> : (
                  <button className="mt-2" type="button" onClick={() => openTranslation(word.hindi, 'hi-en')}>
                    Translate word
                  </button>
                )}
                {word.example && (
                  <div className="mt-3 border-t border-gray-200 pt-3">
                    <p lang="hi">{word.example}</p>
                    {word.meaning ? (
                      <p className="mt-1 text-gray-700">{word.meaning}</p>
                    ) : (
                      <button className="mt-2" type="button" onClick={() => openTranslation(word.example, 'hi-en')}>
                        Translate example
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

export function TranslationPage({ draft }) {
  const [text, setText] = useState(draft?.text ?? '')
  const [direction, setDirection] = useState(draft?.direction ?? 'hi-en')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function translate(event) {
    event.preventDefault()
    setBusy(true)
    setResult(null)
    setError('')
    try {
      setResult(await request('translate', { text: text.trim().normalize('NFC'), direction }))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="practice w-full space-y-4" aria-labelledby="translate-heading">
      <h2 id="translate-heading" className="text-2xl font-semibold">Translate</h2>
      <form onSubmit={translate} className="space-y-3">
        <label className="flex flex-wrap items-center gap-2">
          Direction
          <select className="rounded-lg border border-gray-400 p-2" value={direction}
            onChange={(event) => { setDirection(event.target.value); setResult(null) }} disabled={busy}>
            <option value="hi-en">Hindi to English</option>
            <option value="en-hi">English to Hindi</option>
          </select>
        </label>
        <label htmlFor="translation-text" className="block">Text to translate</label>
        <textarea id="translation-text" className="w-full rounded-lg border border-gray-400 p-3"
          value={text} onChange={(event) => setText(event.target.value)} maxLength={1300} rows={4} required lang={direction === 'hi-en' ? 'hi' : 'en'} />
        <button disabled={busy || !text.trim()}>Translate</button>
      </form>
      {busy && <p role="status">Translating…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="rounded-xl border border-gray-300 bg-white p-4" role="status">
          <h3 className="font-semibold">{result.source === 'dictionary' ? 'Dictionary translation' : 'Machine translation'}</h3>
          <p className="mt-2 whitespace-pre-wrap break-words" lang={direction === 'hi-en' ? 'en' : 'hi'}>{result.translation}</p>
        </div>
      )}
    </section>
  )
}
