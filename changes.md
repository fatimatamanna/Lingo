# Four-page Hindi practice update

## Practice and history

The Practice page reuses the pronunciation recorder, Whisper adapter, practice deck, and account progress. The learning side shows Roman Hindi and the meaning. The speaking side shows Devanagari and plays the same Hindi audio. Each word has a passing threshold based on its normalized Hindi character count: up to 4 characters require 75%, 5–6 require 70%, 7–9 require 65%, and 10 or more require 60%. Whisper transcribes Hindi without translation. Roman Hindi spellings are compared with allowance for common transcription variants. The score measures text similarity; Whisper confidence is a separate recognition measurement.

Every completed vocabulary word is available in Sentence Practice. The Fill in the blank link on Practice opens that word in the Sentence Practice tab. Learners can switch between fill-in-the-blank and spoken-sentence exercises, search completed words in English, Hindi or Roman Hindi, and practice them independently. Older completed words load their examples from the dictionary. Both activity types save attempts in the same account history.

History sorts missed words by mistakes, speaking attempts, or total recorded time. Older entries keep their existing counts. Recording statistics accumulate from the first run of this update. A replay has its own saved slot and preserves the random lesson.

## Dictionary and translation

The shared C++ `Dictionary` loads the existing HinglishKosh file and supplies the existing `PracticeDeck`. Lookup ranks exact, prefix, and substring matches across Devanagari, Roman Hindi, and English definitions. Bounded Unicode edit distance supplies spelling suggestions when direct matches are absent. Dictionary results display dataset definitions and examples only. Missing English definitions show available Hindi and Roman Hindi definitions.

Translate calls the anonymous [MyMemory API](https://mymemory.translated.net/doc/spec.php) over verified HTTPS. The C++ Adapter pattern separates the TranslationProvider interface from MyMemoryAdapter, which handles requests, response parsing and UTF-8 segment limits. Successful translations are cached in memory. No paid provider is configured. The [anonymous quota](https://mymemory.translated.net/doc/usagelimits.php) is 5,000 characters per day. User text is sent to MyMemory when translation is requested.

On Ubuntu, install OpenSSL development headers and CA certificates before configuring the backend:

```sh
sudo apt-get install libssl-dev ca-certificates
cmake -S backend -B backend/build-linux -DCMAKE_BUILD_TYPE=Release
cmake --build backend/build-linux --target lingo_server -j 4
```

On other platforms install OpenSSL through the platform's package manager. CMake enables HTTPS when it finds OpenSSL. Without it, online translation reports an unavailable service.

## Input handling

The browser and C++ API keep search, history, and translation values as structured data or plain text. Local storage and the JSON dictionary cover persistence and lookup, so there are no SQL statements. The API checks loopback hosts, request origins, content types, payload sizes, JSON nesting, and field lengths. CPU-heavy lookups, speech checks, and provider calls limit concurrent work. The translator has a fixed HTTPS destination, refuses redirects, and limits response size. The frontend applies browser policies for scripts, framing, and microphone access through Vite. C++ integration tests cover rejected origins, content types, unsupported directions, and malformed or oversized input.
