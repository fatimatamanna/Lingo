import { useSyncExternalStore } from 'react'

// Lingo has no router: the page id lives in the URL hash, e.g. #speak or
// #practice?review=पानी (anything after "?" is left for the page to read).

function subscribe(onChange) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function currentPageId() {
  return window.location.hash.slice(1).split('?')[0] || 'home'
}

export function useHashRoute() {
  return useSyncExternalStore(subscribe, currentPageId)
}
