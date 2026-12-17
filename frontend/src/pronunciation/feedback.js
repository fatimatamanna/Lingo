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
    return { title: 'No clear speech detected', tip: 'Wait for Recording, then say the whole word before stopping.' }
  }
  if (heard === target) {
    return { title: 'The words match, but the recording was unclear', tip: 'Try once more in a quieter spot, with a short pause before and after the word.' }
  }
  const roman = clean(word.romanized)
  const isRoman = /^[a-z]+$/.test(heard)
  const similar = isRoman ? romanKey(heard) === romanKey(roman)
    : heard.replaceAll('़', '') === target.replaceAll('़', '')
  if (similar) {
    return {
      title: 'Close match · try once more',
      tip: isRoman
        ? 'The recognizer used Roman letters, so this won’t count as a mistake. Flip back to listen, then repeat the word once at a natural pace.'
        : 'The spelling differs only by a dot under a letter. Flip back to hear the word, then try again.',
    }
  }
  if (!/^[\u0900-\u097f ]+$/u.test(heard)) {
    return { title: 'Couldn’t confirm the Hindi word', tip: 'Flip back to hear the example. Then record just the word once, at a natural pace.' }
  }
  const split = new Intl.Segmenter('hi', { granularity: 'grapheme' })
  const parts = text => Array.from(split.segment(text), item => item.segment)
  const actual = parts(heard)
  const focus = parts(target).find((part, i) => part !== actual[i])
  return {
    title: 'The transcript differs',
    heard,
    mistake: true,
    tip: focus ? `Flip back and listen for “${focus}”, then say the whole word again.`
      : 'Try just the word on the card, without any extra sounds at the end.',
  }
}
