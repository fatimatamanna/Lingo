# Meghana’s bug fixes

- [x] Listen reports unavailable audio. Use a Hindi system voice when available and provide a local fallback.
- [x] Translate fails outside exact dictionary matches. Support common translations and local machine translation in both directions.
- [x] Dictionary mixes languages. Filter results and spelling suggestions by English, Hindi or Roman Hindi before ranking.
- [x] History misses failures and accepts zero scores. Save graded attempts immediately and require a successful retry to advance.
- [x] Dashboard omits results. Share browser history across Speak, Pronunciation and Practice, distinguish correct answers from mistakes, and explain storage and retries.

- [x] Replace exact-match translation with the anonymous MyMemory HTTPS API using a C++ Adapter pattern, caching and free quota error handling.

- [x] Accept pronunciation scores of 85% or higher and save them as correct attempts. Lower scores require another attempt.
- [x] Simplify Home to Explore Lingo navigation cards. Remove the duplicate welcome card and obsolete speaking shortcuts.
- [x] Confirm English-to-Hindi and Hindi-to-English translation use the same free adapter from Translate and practice sentence translation.

- [x] Keep Dictionary results dataset-only. Display available English, Hindi or Roman Hindi definitions and examples, and remove online translation buttons.

- [x] Prefer shorter practice examples, reduce saved paragraphs to the sentence containing the blank, and display an English clue with the missing answer hidden. Use a masked dataset translation where available and the free translation API for other clues.

- [x] Make sentence pronunciation optional. Provide listening audio with a pause at the blank, save completed fill-in-the-blank exercises in a Sentence Practice tab, let learners return to word practice after any score, and count incorrect choices and optional pronunciation attempts in the same history and dashboard.

## How to check the fixes

1. On Pronunciation, select Listen. A missing system voice triggers a local eSpeak NG download from the app on first use.
2. On Translate, try “water” and “पानी”. Auto uses Devanagari for Hindi and assumes English for Latin text. Select Hindi to English for Roman Hindi words. Translate uses the anonymous MyMemory API for words and sentences. It requires internet and OpenSSL support. The browser translator remains available as a fallback on service errors. Roman Hindi translation quality may vary.
3. Search for “water”, “पानी” and “paani” in their respective modes. The selected field controls matching. Each result still displays its other translations.
4. In a scored activity, try an incorrect word and then a correct retry. A zero cannot advance. Check History for the missed answer and its source, then reload Dashboard. Expect one mistake and one correct answer. A retry keeps the earlier mistake.
5. Open Practice without answering. Totals should stay unchanged. Say anything in Speak is ungraded.

## Storage

Progress stays in this browser under `lingo.hindiLesson.v1` on the current site and port. The app stores totals per Hindi word, the latest answer and latest mistake, including recognized text. It does not store recordings. Existing completed words count as one correct answer when older data lacks an answer count. Earlier unrecorded results cannot be reconstructed.

## Online translation verification

The C++ MyMemoryAdapter implements TranslationProvider, wraps the HTTPS API, and caches successful requests. It checks response status, retries dubious translations using ordinary punctuation, and considers equivalent translation-memory matches in the expected script. The anonymous API uses no key, billing account or paid fallback.

Live tests through Lingo returned Hindi translations for “hi”, “I like apples” and “How are you?”, and English for “पानी”. Repeating “hi” returned the cached result. Machine translation quality can still vary.
