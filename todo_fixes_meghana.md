# Meghana’s bug fixes

- [x] Listen reports unavailable audio. Use a Hindi system voice when available and provide a local fallback.
- [x] Translate fails outside exact dictionary matches. Support common translations and local machine translation in both directions.
- [x] Dictionary mixes languages. Filter results and spelling suggestions by English, Hindi or Roman Hindi before ranking.
- [x] History misses failures and accepts zero scores. Save graded attempts immediately and require a successful retry to advance.
- [x] Dashboard omits results. Share browser history across Speak, Pronunciation and Practice, distinguish correct answers from mistakes, and explain storage and retries.

## How to check the fixes

1. On Pronunciation, select Listen. A missing system voice triggers a local eSpeak NG download from the app on first use.
2. On Translate, try “water” and “पानी”. Auto uses Devanagari for Hindi and assumes English for Latin text. Select Hindi to English for Roman Hindi words. For sentences outside the dictionary, enable an on-device browser model or run LibreTranslate with Hindi and English on localhost port 5000.
3. Search for “water”, “पानी” and “paani” in their respective modes. The selected field controls matching. Each result still displays its other translations.
4. In a scored activity, try an incorrect word and then a correct retry. A zero cannot advance. Check History for the missed answer and its source, then reload Dashboard. Expect one mistake and one correct answer. A retry keeps the earlier mistake.
5. Open Practice without answering. Totals should stay unchanged. Say anything in Speak is ungraded.

## Storage

Progress stays in this browser under `lingo.hindiLesson.v1` on the current site and port. The app stores totals per Hindi word, the latest answer and latest mistake, including recognized text. It does not store recordings. Existing completed words count as one correct answer when older data lacks an answer count. Earlier unrecorded results cannot be reconstructed.
