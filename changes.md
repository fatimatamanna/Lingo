# Four-page Hindi practice update

## Practice and history

The Practice page reuses the pronunciation recorder, Whisper adapter, practice deck, and browser progress. The learning side shows Roman Hindi and the meaning. The speaking side shows Devanagari and plays the same Hindi audio. The word advances only when the recognized text matches and the mean Whisper text-token confidence exceeds 90%. Confidence stays on the server and measures recognition confidence.

After each fill-in-the-blank answer, the learner can hear and record the completed sentence and read its English meaning. The app uses a dictionary-supplied meaning where one exists. Other examples can be translated through the local provider. Sentence recording is optional.

History sorts missed words by mistakes, speaking attempts, or total recorded time. Older entries keep their existing counts. Recording statistics accumulate from the first run of this update. A replay has its own saved slot and preserves the random lesson.

## Dictionary and translation

The shared C++ `Dictionary` loads the existing HinglishKosh file and supplies the existing `PracticeDeck`. Lookup ranks exact, prefix, and substring matches across Devanagari, Roman Hindi, and English definitions. Bounded Unicode edit distance supplies spelling suggestions when direct matches are absent. Learners can open the Translate page from a dictionary miss or an example without an English meaning.

The translator looks for exact word and example mappings locally before asking LibreTranslate. The C++ HTTP adapter accepts Hindi and English only and connects to a fixed local endpoint. Requests use plain text. Sources include the [LibreTranslate API](https://docs.libretranslate.com/api/operations/translate/) and its [Hindi and English language models](https://docs.libretranslate.com/guides/supported_languages/).

Machine translation of new text requires a LibreTranslate instance with both language models listening at `127.0.0.1:5000`. Follow the [LibreTranslate installation guide](https://docs.libretranslate.com/guides/installation/) and start it with these options:

```sh
libretranslate --host 127.0.0.1 --port 5000 --load-only en,hi
```

## Input handling

The browser and C++ API keep search, history, and translation values as structured data or plain text. Local storage and the JSON dictionary cover persistence and lookup, so there are no SQL statements. The API checks loopback hosts, request origins, content types, payload sizes, JSON nesting, and field lengths. CPU-heavy lookups, speech checks, and provider calls limit concurrent work. The translator has a fixed loopback destination, refuses redirects, and limits response size. The frontend applies browser policies for scripts, framing, and microphone access through Vite. C++ integration tests cover rejected origins, content types, unsupported directions, and malformed or oversized input.
