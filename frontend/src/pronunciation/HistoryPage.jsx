import { useEffect, useState } from 'react'
import { readProgress, watchProgress } from './progress.js'

function loadHistory() {
  try {
    return { history: readProgress().history }
  } catch {
    return { error: 'Could not read practice history from this browser.' }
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
      <h2 id="history-heading" className="text-2xl font-semibold">Mistake history</h2>
      {data.error && <p role="alert">{data.error}</p>}
      {!data.error && !words.length && <p>Words you miss in practice will appear here.</p>}
      {!!words.length && (
        <>
          <label className="flex flex-wrap items-center gap-2">
            Sort by
            <select className="rounded-lg border border-gray-400 p-2" value={sort}
              onChange={(event) => { setSort(event.target.value); setLimit(25) }}>
              <option value="mistakes">Most incorrect answers</option>
              <option value="speechAttempts">Most speaking attempts</option>
              <option value="audioMs">Most recording time</option>
            </select>
          </label>
          <ul className="space-y-3">
            {words.slice(0, limit).map(([id, item]) => (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-300 bg-white p-4">
                <div>
                  <h3 className="text-xl font-semibold" lang="hi">{id}</h3>
                  {item.romanized && <p lang="hi-Latn">{item.romanized}</p>}
                  <p className="text-sm text-gray-700">
                    {item.mistakes} incorrect · {item.speechAttempts ?? 0} recordings · {((item.audioMs ?? 0) / 1000).toFixed(1)}s recorded
                  </p>
                </div>
                <a href={`#practice?review=${encodeURIComponent(id)}`} className="rounded-lg border border-gray-400 px-3 py-2 hover:bg-gray-100">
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
