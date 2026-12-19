import { useEffect, useState } from 'react'
import { hasAttempt, retryLink, readProgress, watchProgress } from '../pronunciation/progress.js'

// Read the shared history saved on your account origin.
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

function Stat({ label, value, tone }) {
  return (
    <article className={`dashboard-stat ${tone}`}>
      <h2>{label}</h2>
      <p>{value}</p>
    </article>
  )
}

export default function Dashboard({ user }) {
  const [progress, setProgress] = useState(loadProgress)
  useEffect(() => watchProgress(setProgress), [])

  if (!progress) return <p className="notice" role="alert">Could not load your progress.</p>

  const stats = summarize(progress.history ?? {})
  const completedPct = percent(stats.completed, stats.started)
  const firstTryPct = percent(stats.firstTry, stats.started)
  const maxMistakes = stats.hardest[0]?.mistakes ?? 1

  return (
    <section className="dashboard" aria-labelledby="dashboard-heading">
      <div className="dashboard-heading">
        <div><h1 id="dashboard-heading" className="page-heading">Dashboard</h1><p>Welcome back, {user?.name?.split(' ')[0] || 'learner'}</p></div>
        <a className="action primary" href="#practice">Continue practice</a>
      </div>
      <div className="dashboard-stats">
        <Stat label="Words started" value={stats.started} tone="stat-berry" />
        <Stat label="Words completed" value={stats.completed} tone="stat-pink" />
        <Stat label="Correct answers" value={stats.correct} tone="stat-blush" />
        <Stat label="First-try success" value={`${firstTryPct}%`} tone="stat-blue" />
      </div>
      <div className="dashboard-panels">
        <article className="panel dashboard-completion">
          <h2>Vocabulary progress</h2>
          <div className="completion-layout">
            <div className={`completion-ring${stats.started ? '' : ' completion-empty'}`} role="img" aria-label={`${completedPct}% of started words completed`} style={{ '--completion': `${completedPct}%` }}>
              <div><strong>{completedPct}%</strong><span>Completed</span></div>
            </div>
            <dl className="completion-legend">
              <div><dt><i className="legend-dot completed" />Completed</dt><dd>{stats.completed}</dd></div>
              <div><dt><i className="legend-dot learning" />Still learning</dt><dd>{stats.stillLearning}</dd></div>
              <div><dt>Correct on first try</dt><dd>{stats.firstTry}</dd></div>
            </dl>
          </div>
        </article>
        <article className="panel dashboard-activity">
          <h2>Practice activity</h2>
          <dl>
            <div><dt>Incorrect answers</dt><dd>{stats.mistakes}</dd></div>
            <div><dt>Recordings</dt><dd>{stats.recordings}</dd></div>
            <div><dt>Time speaking</dt><dd>{stats.seconds.toFixed(1)}s</dd></div>
          </dl>
        </article>
        <article className="panel dashboard-review">
          <div className="panel-heading"><h2>Words to review</h2><a href="#history">View history</a></div>
          {!stats.hardest.length && <p className="empty-state">No words to review yet.</p>}
          {!!stats.hardest.length && <ul className="review-list">
            {stats.hardest.map(word => (
              <li key={word.hindi}>
                <div className="review-word"><strong lang="hi">{word.hindi}</strong><span>{word.romanized}</span></div>
                <div className="review-meter"><div style={{ width: `${word.mistakes / maxMistakes * 100}%` }} /></div>
                <span className="review-count">{word.mistakes} {word.mistakes === 1 ? 'mistake' : 'mistakes'}</span>
                <a className="action" href={word.link}>Practice</a>
              </li>
            ))}
          </ul>}
        </article>
      </div>
    </section>
  )
}
