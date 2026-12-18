import { useEffect, useState } from 'react'
import { hasAttempt, retryLink, readProgress, watchProgress } from '../pronunciation/progress.js'

// Read the shared history saved on this browser origin.
function loadProgress() {
  try {
    return readProgress()
  } catch {
    return null
  }
}

// Turn the saved history into the numbers the dashboard shows
function summarize(history) {
  const words = Object.entries(history).filter(([, item]) => hasAttempt(item)).map(([hindi, item]) => ({
    hindi,
    link: retryLink(hindi, item),
    firstTry: item.firstTry ?? (item.completed && !item.mistakes),
    correct: item.correctAnswers ?? Number(Boolean(item.completed)),
    romanized: item.romanized ?? '',
    completed: Boolean(item.completed),
    mistakes: item.mistakes ?? 0,
    speechAttempts: item.speechAttempts ?? 0,
    audioMs: item.audioMs ?? 0,
  }))

  const completed = words.filter((w) => w.completed)
  const firstTry = completed.filter((w) => w.firstTry)

  return {
    started: words.length,
    correct: words.reduce((sum, w) => sum + w.correct, 0),
    completed: completed.length,
    firstTry: firstTry.length,
    stillLearning: words.length - completed.length,
    mistakes: words.reduce((sum, w) => sum + w.mistakes, 0),
    recordings: words.reduce((sum, w) => sum + w.speechAttempts, 0),
    seconds: words.reduce((sum, w) => sum + w.audioMs, 0) / 1000,
    hardest: words
      .filter((w) => w.mistakes > 0)
      .sort((a, b) => b.mistakes - a.mistakes || a.hindi.localeCompare(b.hindi, 'hi'))
      .slice(0, 5),
  }
}

function percent(part, whole) {
  return whole ? Math.round((part / whole) * 100) : 0
}

function Stat({ label, value }) {
  return (
    <div className="panel text-center">
      <p className="text-3xl font-bold text-violet-800">{value}</p>
      <p className="text-sm text-gray-600">{label}</p>
    </div>
  )
}

export default function Dashboard() {
  const [progress, setProgress] = useState(loadProgress)
  useEffect(() => watchProgress(setProgress), [])

  if (!progress) {
    return <p className="notice" role="alert">Could not read practice progress from this browser.</p>
  }

  const stats = summarize(progress.history ?? {})
  const completedPct = percent(stats.completed, stats.started)
  const firstTryPct = percent(stats.firstTry, stats.started)
  const maxMistakes = stats.hardest[0]?.mistakes ?? 1

  return (
    <section className="space-y-6" aria-labelledby="dashboard-heading">
      <h1 id="dashboard-heading" className="page-heading">Your progress</h1>
      <p className="notice">Word practice, fill-in-the-blank answers and optional sentence recordings share progress in this browser.
        Listening alone doesn’t count. A correct retry adds a correct answer without erasing past mistakes.
        {' '}<a href="#history" className="underline">Review mistakes</a>
      </p>

      {!stats.started && (
        <p className="notice">
          Practice a word and your progress will show up here. <a href="#practice" className="underline">Start practicing</a>
        </p>
      )}

      {!!stats.started && (
        <>
          {/* Headline numbers */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label="Words started" value={stats.started} />
            <Stat label="Correct answers" value={stats.correct} />
            <Stat label="Right on first try" value={`${firstTryPct}%`} />
            <Stat label="Mistakes" value={stats.mistakes} />
            <Stat label="Recordings" value={stats.recordings} />
            <Stat label="Seconds spoken" value={stats.seconds.toFixed(1)} />
          </div>

          {/* Completion bar */}
          <div className="panel space-y-2">
            <div className="flex justify-between text-sm font-semibold">
              <span>Words answered correctly at least once</span>
              <span>{stats.completed} of {stats.started} ({completedPct}%)</span>
            </div>
            <div className="h-3 rounded-full bg-violet-100" role="progressbar"
              aria-valuenow={completedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Words answered correctly at least once">
              <div className="h-3 rounded-full bg-violet-600" style={{ width: `${completedPct}%` }} />
            </div>
            <p className="text-sm text-gray-600">
              {stats.firstTry} right on the first try · {stats.completed - stats.firstTry} completed after mistakes · {stats.stillLearning} still learning
            </p>
          </div>

          {/* Hardest words */}
          <div className="panel space-y-3">
            <h2 className="text-lg font-bold">Hardest words</h2>
            {!stats.hardest.length && <p className="text-sm text-gray-600">No mistakes yet. Nice work!</p>}
            <ul className="space-y-3">
              {stats.hardest.map((w) => (
                <li key={w.hindi} className="space-y-1">
                  <div className="flex items-center justify-between gap-3">
                    <span>
                      <span className="font-bold" lang="hi">{w.hindi}</span>
                      {w.romanized && <span className="ml-2 text-sm text-gray-600" lang="hi-Latn">{w.romanized}</span>}
                    </span>
                    <a href={w.link} className="text-sm font-semibold text-violet-700 hover:underline">
                      Practice again
                    </a>
                  </div>
                  <div className="flex items-center gap-2" title={`${w.mistakes} mistakes · ${w.speechAttempts} recordings`}>
                    <div className="h-2 flex-1 rounded-full bg-violet-100">
                      <div className="h-2 rounded-full bg-violet-600" style={{ width: `${(w.mistakes / maxMistakes) * 100}%` }} />
                    </div>
                    <span className="w-24 text-right text-sm text-gray-700">{w.mistakes} {w.mistakes === 1 ? 'mistake' : 'mistakes'}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
