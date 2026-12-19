import { useEffect, useState } from 'react'
import { retryLink, readProgress, watchProgress } from './progress.js'

function loadHistory() {
  try {
    return { history: readProgress().history }
  } catch {
    return { error: 'Could not read practice history from your account.' }
  }
}

export default function HistoryPage() {
  const [data, setData] = useState(loadHistory)
  const [sort, setSort] = useState('mistakes')
  const [limit, setLimit] = useState(25)
  useEffect(() => watchProgress(({ history }) => setData({ history })), [])

  const words = Object.entries(data.history ?? {}).filter(([, item]) => item.mistakes > 0)
  words.sort(([left, a], [right, b]) =>
    (b[sort] ?? 0) - (a[sort] ?? 0) || b.mistakes - a.mistakes || left.localeCompare(right, 'hi'))

  return (
    <section className="practice w-full space-y-4" aria-labelledby="history-heading">
      <div className="history-heading"><h1 id="history-heading" className="page-heading">Mistake history</h1>
        {!!words.length && <label className="flex items-center gap-2 text-sm font-semibold">Sort by
          <select className="field" value={sort} onChange={(event) => { setSort(event.target.value); setLimit(25) }}>
            <option value="mistakes">Most mistakes</option>
            <option value="speechAttempts">Most recordings</option>
            <option value="audioMs">Speaking time</option>
          </select>
        </label>}
      </div>
      {data.error && <p className="notice" role="alert">{data.error}</p>}
      {!data.error && !words.length && <p className="panel">No mistakes to review yet.</p>}
      {!!words.length && (
        <>
          <ul className="space-y-3">
            {words.slice(0, limit).map(([id, item]) => (
              <li key={id} className="panel flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 break-words">
                  <h2 className="text-xl font-bold text-rose-950" lang="hi">{id}</h2>
                  {item.romanized && <p className="text-rose-800" lang="hi-Latn">{item.romanized}</p>}
                  <div className="history-metrics"><span>{item.correctAnswers ?? Number(Boolean(item.completed))} correct</span><span>{item.mistakes} mistakes</span><span>{item.speechAttempts ?? 0} recordings</span><span>{((item.audioMs ?? 0) / 1000).toFixed(1)}s spoken</span></div>
                  {item.lastSource && <p className="text-sm">
                    Latest · {item.lastSource} · {item.lastCorrect ? 'Correct' : 'Mistake'}
                    {item.lastScore != null && ' · ' + item.lastScore + '%'}
                  </p>}
                  {item.lastMistake && <p className="text-sm text-slate-600">
                    Last mistake in {item.lastMistake.source} · Expected “{item.lastMistake.target}”,
                    {' '}{item.lastMistake.score != null ? 'recognized transcript' : 'selected'} “{item.lastMistake.answer || 'No speech'}”
                    {item.lastMistake.score != null && ' (' + item.lastMistake.score + '%)'}
                  </p>}
                </div>
                <a href={retryLink(id, item)} className="action">
                  Practice again <span className="sr-only">{id}</span>
                </a>
              </li>
            ))}
          </ul>
          {words.length > limit && <button type="button" onClick={() => setLimit(limit + 25)}>Show more</button>}
        </>
      )}
    </section>
  )
}
