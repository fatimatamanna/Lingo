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
    const term = query.trim().normalize('NFC')
    setSubmitted(term)
    try {
      const matches = await request('dictionary', { query: term })
      // Some entries use q for क़ even when learners type k.
      const exact = matches.words.some(word =>
        [word.romanized, word.english].some(value => value?.toLowerCase() === term.toLowerCase()))
      if (/^k/i.test(term) && !exact) {
        const alternate = term.toLowerCase().replace(/^k/, 'q').replace(/^qench/, 'qainch')
        const extra = await request('dictionary', { query: alternate }).catch(() => null)
        const variant = extra?.words.find(word => word.romanized?.toLowerCase() === alternate)
        if (variant && !matches.words.some(word => word.hindi === variant.hindi)) {
          matches.words.unshift(variant)
          matches.suggested = true
        }
      }
      setResult(matches)
    } catch (failure) {
      setError(failure.message === 'The local dictionary is unavailable.'
        ? 'The dictionary couldn’t load. Your spelling hasn’t been checked. Try Search again once the local dictionary is available.'
        : failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="practice w-full space-y-4" aria-labelledby="dictionary-heading">
      <h1 id="dictionary-heading" className="page-heading">Dictionary</h1>
      <form className="panel space-y-3" onSubmit={search}>
        <label htmlFor="lookup" className="block text-sm font-semibold">Hindi word, Roman Hindi, or English meaning</label>
        <div className="flex flex-wrap gap-2">
          <input id="lookup" className="field flex-1" type="search"
            value={query} maxLength={128} required onChange={(event) => setQuery(event.target.value)} />
          <button className="primary" disabled={busy || !query.trim()}>Search</button>
        </div>
      </form>
      {busy && <p role="status">Searching the dictionary…</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      {result && (
        <>
          {result.suggested && <h2 className="notice font-semibold">Did you mean…</h2>}
          {!result.words.length && <p role="status">No dictionary match for “{submitted}”.</p>}
          {(result.suggested || !result.words.length) && (
            <button type="button" onClick={() => openTranslation(submitted, hindi.test(submitted) ? 'hi-en' : 'en-hi')}>
              Translate “{submitted}”
            </button>
          )}
          <ul className="space-y-3">
            {result.words.map((word) => (
              <li key={word.id} className="panel">
                <h2 className="text-2xl font-bold text-violet-950" lang="hi">{word.hindi}</h2>
                <p className="text-sm font-medium text-violet-800" lang="hi-Latn">{word.romanized}</p>
                {word.english ? <p className="mt-2">{word.english}</p> : (
                  <button className="mt-2" type="button" onClick={() => openTranslation(word.hindi, 'hi-en')}>
                    Translate word
                  </button>
                )}
                {word.example && (
                  <div className="notice mt-4">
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
      <h1 id="translate-heading" className="page-heading">Translate</h1>
      <form onSubmit={translate} className="panel space-y-3">
        <label className="flex flex-wrap items-center gap-3 text-sm font-semibold">
          Direction
          <select className="field" value={direction}
            onChange={(event) => { setDirection(event.target.value); setResult(null) }} disabled={busy}>
            <option value="hi-en">Hindi to English</option>
            <option value="en-hi">English to Hindi</option>
          </select>
        </label>
        <label htmlFor="translation-text" className="block text-sm font-semibold">Text to translate</label>
        <textarea id="translation-text" className="field block w-full resize-y"
          value={text} onChange={(event) => setText(event.target.value)} maxLength={1300} rows={4} required lang={direction === 'hi-en' ? 'hi' : 'en'} />
        <button className="primary" disabled={busy || !text.trim()}>Translate</button>
      </form>
      {busy && <p role="status">Translating…</p>}
      {error && <p className="notice" role="alert">{error}</p>}
      {result && (
        <div className="notice" role="status">
          <h2 className="font-semibold">{result.source === 'dictionary' ? 'Dictionary translation' : 'Machine translation'}</h2>
          <p className="mt-2 text-lg whitespace-pre-wrap break-words" lang={direction === 'hi-en' ? 'en' : 'hi'}>{result.translation}</p>
        </div>
      )}
    </section>
  )
}
