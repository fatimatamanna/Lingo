export const pages = [
  {
    id: 'home',
    label: 'Home',
    description: 'Start here.',
    ready: true,
  },
  {
    id: 'practice',
    label: 'Practice',
    description: 'Learn Hindi words, listen to pronunciations, practice speaking, receive feedback, and use words in sentences.',
    icon: '🎙',
    owner: 'Diya & Meghana',
    ready: true,
  },
  {
    id: 'sentence-practice',
    label: 'Sentence Practice',
    description: 'Listen to and speak sentences from your completed fill-in-the-blank exercises.',
    icon: '🗣',
    owner: 'Meghana',
    ready: true,
  },
  {
    id: 'dictionary',
    label: 'Dictionary',
    description: 'Look up words in Devanagari, Roman Hindi, or English.',
    icon: '📖',
    owner: 'Ria',
    ready: true,
  },
  {
    id: 'translate',
    label: 'Translate',
    description: 'Translate between Hindi and English.',
    icon: '🔁',
    owner: 'Ria',
    ready: true,
  },
  {
    id: 'history',
    label: 'History',
    description: 'See the words you missed and practice them again.',
    icon: '🕘',
    owner: 'Meghana',
    ready: true,
  },
  {
    id: 'dashboard',
    label: 'Dashboard',
    description: 'Track your progress and find your hardest words.',
    icon: '📊',
    owner: 'Nithya',
    ready: true,
  },
]

export function findPage(id) {
  const routeId =
    id === 'speak' || id === 'pronunciation'
      ? 'practice'
      : id

  return pages.find((page) => page.id === routeId) ?? pages[0]
}
