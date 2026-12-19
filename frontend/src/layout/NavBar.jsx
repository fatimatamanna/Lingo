import { pages } from './pages.js'

export default function NavBar({ current, user, onLogout }) {
  return (
    <aside className="app-sidebar">
      <a href="#home" className="brand">Lingo <span lang="hi">लिंगो</span></a>
      <nav aria-label="Main navigation">
        {pages.filter(page => page.id !== 'dashboard').map(page => {
          const active = page.id === current || (current === 'dashboard' && page.id === 'home')
          return <a key={page.id} href={`#${page.id}`} aria-current={active ? 'page' : undefined}>{page.id === 'home' ? 'Dashboard' : page.label}</a>
        })}
      </nav>
      <div className="sidebar-account"><div className="account-avatar" aria-hidden="true">{user.name.trim().slice(0, 1).toUpperCase()}</div><strong>{user.name}</strong><small>{user.email}</small><button type="button" onClick={onLogout}>Sign out</button></div>
    </aside>
  )
}
