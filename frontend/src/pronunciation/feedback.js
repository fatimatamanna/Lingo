function clean(text) {
  return text.trim().normalize('NFC').toLowerCase().replace(/[।.!?,]+$/u, '')
}

// Use spelling variants for coaching only. They don't establish a pronunciation score.
function romanKey(text) {
  return text.replace(/q/g, 'k').replace(/ain(?=ch)/g, 'en').replace(/ee$/, 'i')
}

export function wordFeedback(word, transcript) {
  const heard = clean(transcript)
  const target = clean(word.hindi)
  if (!heard) {
    return { title: 'No speech detected', tip: 'Record the word again.' }
  }
  if (heard === target) {
    return { title: 'Try again', tip: 'Speak once at a natural pace.' }
  }
  const roman = clean(word.romanized)
  const isRoman = /^[a-z]+$/.test(heard)
  const similar = isRoman ? romanKey(heard) === romanKey(roman)
    : heard.replaceAll('़', '') === target.replaceAll('़', '')
  if (similar) {
    return {
      title: 'Close match',
      tip: 'Listen and try again.',
    }
  }
  if (!/^[\u0900-\u097f ]+$/u.test(heard)) {
    return { title: 'Try again', tip: 'Listen and repeat the word.' }
  }
  const split = new Intl.Segmenter('hi', { granularity: 'grapheme' })
  const parts = text => Array.from(split.segment(text), item => item.segment)
  const actual = parts(heard)
  const focus = parts(target).find((part, i) => part !== actual[i])
  return {
    title: 'Try again',
    mistake: true,
    tip: focus ? `Listen for “${focus}”.` : 'Repeat the word.',
  }
}
