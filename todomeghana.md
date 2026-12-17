# Hindi lesson checklist

## Four-page expansion

- [x] Prioritize input validation, bounded requests, plain-text rendering, and local-only translation connections across all four pages.
- [x] Practice with a Roman Hindi learning card and a Hindi-only speaking side. Keep the score private and unlock context practice above 90%.
- [x] Practice sentence placement, meaning, and spoken context using the existing lesson and recording flow.
- [x] Show mistake history with hardest words, retries, or time first. Support targeted replay without replacing the random lesson.
- [x] Search the dictionary by Hindi, Roman Hindi, or English meaning. Show closest matches, spelling suggestions, and example sentence meanings when available.
- [x] Translate between Hindi and English and hand off dictionary misses to the translator.
- [x] Reuse the C++ practice model and speech adapter. Record new implementation and provider references in `changes.md`.

All 11 backend tests passed, including repeated runs of the input validation tests. The live API
checks passed for dictionary search, spelling suggestions, example meanings, and both translation
directions with a local fixture. Headless Chrome passed the four-page flow, including a Hindi-only
card back, microphone capture, lesson retries, sentence practice, history replay, and the dictionary
handoff to Translate. Browser tests used simulated recognition results. Audible Hindi playback,
speech accuracy for real learners, and translation using the actual LibreTranslate models remain
unverified on this machine.

## Original lesson flow

- [x] Randomly select one unfinished Hindi word and resume any active lesson.
- [x] Show Devanagari, Roman Hindi, and the English definition. Play the word through a Hindi text-to-speech voice when available.
- [x] Capture the learner's speech and require Whisper to recognize the target word before sentence practice. Allow retries.
- [x] Require correct word choices in example sentences for the current word and up to two previously completed words with the most mistakes.
- [x] Save the current step, wrong spoken and sentence attempts, and lesson completion in browser storage. Exclude completed words and words shown by the old app from new draws.
- [x] Keep C++ lesson rules in `PracticeDeck`, separate from HTTP and Whisper inference. Manage the Whisper model with RAII and serialize access to its inference state.
- [x] Verify ranking across 100 completed words, nonrepeating draws, deck exhaustion, and rejection of silence or unrelated audio.
- [x] Verify browser microphone capture, pronunciation retries, sentence retries, and reload recovery in headless Chrome with simulated speech results.

## Verification

The C++ build, all six C++ tests, frontend lint, and the frontend production build passed. The live API returned 101 distinct words and chose the expected review words after 100 completions. Audible playback and recognition of a learner's actual spoken Hindi need a device test with a Hindi voice and microphone.
