// Every page in Lingo, in nav order. The ids are the URL hashes (#speak, #practice, ...)
// and match the ones already used on feat/data-ria and nithya-dashboard, so their
// links keep working once their pages are merged.
//
// `ready: false` pages show a placeholder until the owner's page is on main.
// To plug one in: import it in src/Lingo.jsx, add it to `screens`, set ready: true.
export const pages = [
  {
    id: 'home',
    label: 'Home',
    description: 'Start here.',
    ready: true,
  },
  {
    id: 'speak',
    label: 'Speak',
    description: 'Record yourself saying Hindi and see what Lingo heard, with a score.',
    icon: '🎙',
    ready: true,
  },
  {
    id: 'pronunciation',
    label: 'Pronunciation',
    description: 'Listen to a word, say it back, and get feedback on your pronunciation.',
    icon: '🔊',
    owner: 'Diya',
    ready: true,
  },
  {
    id: 'practice',
    label: 'Lessons',
    description: 'Learn new words step by step and practice them in sentences.',
    icon: '📘',
    owner: 'Meghana',
    ready: false,
  },
  {
    id: 'dictionary',
    label: 'Dictionary',
    description: 'Look up words in Devanagari, Roman Hindi, or English.',
    icon: '📖',
    owner: 'Ria',
    branch: 'feat/data-ria',
    ready: false,
  },
  {
    id: 'translate',
    label: 'Translate',
    description: 'Translate between Hindi and English.',
    icon: '🔁',
    owner: 'Ria',
    branch: 'feat/data-ria',
    ready: false,
  },
  {
    id: 'history',
    label: 'History',
    description: 'See the words you missed and practice them again.',
    icon: '🕘',
    owner: 'Meghana',
    branch: 'feat/data-ria',
    ready: false,
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Track your progress and find your hardest words.',
    icon: '📊',
    owner: 'Nithya',
    branch: 'nithya-dashboard',
    ready: false,
  },
]

export function findPage(id) {
  return pages.find((page) => page.id === id) ?? pages[0]
}
