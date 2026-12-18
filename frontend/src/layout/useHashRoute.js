import { useSyncExternalStore } from 'react'

// Lingo has no router: the page lives in the URL hash, e.g. #speak or
// #practice?review=पानी. Returns { id, params } with params as URLSearchParams.

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

// The snapshot must be a string so React can compare it between renders.
function currentHash() {
  return window.location.hash.slice(1)
}

export function useHashRoute() {
  const [id, query] = useSyncExternalStore(subscribe, currentHash).split('?', 2)
  return { id: id || 'home', params: new URLSearchParams(query) }
}
