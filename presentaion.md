# Lingo | Final presentation brief

**CSE 3150 · UConn · Five speakers · Five minutes**  
Based on the Lingo repository and the 12-page *Lingo Final Presentation (1)* PDF. Slide numbers refer to that PDF before any insertions.

## The project in one minute

The team wanted to feel more comfortable speaking Hindi with family. For a learner who recognizes a word by ear but struggles to read Devanagari, even starting a speaking exercise can be difficult. Lingo puts Hindi, Romanized Hindi and English together so learners can connect the sound, spelling and meaning.

The central experience is a short lesson. A learner listens to a word, says it, sees what the app heard and uses the word in a sentence. The app saves attempts in the browser. A difficult word can then return in a later exercise or be reopened directly from History.

**The strongest result to show** is one word traveling through the app. A recording produces feedback, the lesson records a mistake when appropriate, and that history influences what the learner practices next. This demonstrates working features without claiming measured improvement in fluency.

## How the app fits together

| Area | What the learner can do | Where to look |
|---|---|---|
| Home and navigation | Move between features using page links such as `#practice` | `frontend/src/Lingo.jsx`, `home/`, `layout/` |
| Speak | Record Hindi and inspect the transcript | `frontend/src/speech/`, `backend/endpoints/SpeechRoutes.cpp`, `SpeechRecognizer.cpp`, `AudioConverter.cpp` |
| Pronunciation | Listen to a target, record an attempt and compare it with the target | `PronunciationPractice.jsx`, `pronunciation.cpp`, `PronunciationEvaluator.cpp` |
| Practice | Learn a word, pronounce it, fill a sentence blank and say the sentence | `VocabularyPractice.jsx`, `microphone.js`, `feedback.js`, `backend/src/practice.cpp` |
| Dictionary and Translate | Search in three writing forms and send a lookup into Hindi–English translation | `frontend/src/ReferencePages.jsx`, `backend/src/dictionary.cpp` |
| History | Sort missed words and reopen a specific word for practice | `HistoryPage.jsx`, `progress.js` |
| Dashboard | See completion, attempts and difficult words across lessons | `frontend/src/progress/Dashboard.jsx` |

The practice components and helpers above live in `frontend/src/pronunciation/`. The other C++ implementations live in `backend/src/`.

### Architecture diagram for slide 4

Draw three boxes across the slide. Put browser storage below React and connect it directly to React. Label the arrows with what travels between the boxes.

```text
React pages  ── audio or JSON ──▶  C++17 HTTP server  ──▶  Local resources
             ◀── JSON results ──   routes + logic          Whisper · dictionary
     ↕                                                     LibreTranslate
Browser storage
lesson state + word history
```

- **Browser.** React components render pages, capture audio and display results. Vite runs the frontend and Tailwind handles styling. Practice, History and Dashboard share saved progress on that browser.
- **C++ server.** The server uses cpp-httplib and nlohmann/json. Routes validate requests and call C++ classes for recognition, evaluation, word selection and lookup. The browser sends relevant lesson history when requesting review.
- **Local resources.** whisper.cpp turns speech into text. The dictionary reads a local JSON file. Translation can use an exact dictionary match or call a separately running local LibreTranslate service.
- **Build and verification.** Root launch scripts run the app. CMake builds the C++ code, `backend/include/` holds interfaces, and `backend/tests/` contains GoogleTest cases. Model setup scripts, `test-audio/`, `whisper-results.md` and the CI workflow support setup and evaluation.

### Design patterns worth explaining

| Design choice | Concrete example | Why it matters |
|---|---|---|
| Client–server architecture | React sends a recording to C++ and receives a transcript and result. | The interface can change independently of the speech engine. |
| Separation of concerns | The HTTP handler reads a review request. `PracticeDeck::review` decides which words belong in it. | The team can test the selection rule without a microphone or browser. |
| Adapter | `SpeechRecognizer` wraps whisper.cpp. `translate_text` handles the LibreTranslate request and response. | Callers can work with text without handling library or service details. |
| State-driven lesson flow | `VocabularyPractice.jsx` uses stages such as learn, pronounce, prepare, sentences and complete. | The current stage determines which controls and instructions appear. |
| Shared state and event listeners | `progress.js` reads and writes localStorage. History listens for storage events from other tabs. | Several screens can use the same record of a learner's attempts. |
| RAII in C++ | Recognizer objects manage native model resources over their lifetime. | Model initialization and cleanup stay with the object that owns the resource. |

For a short talk, use the diagram and one example of separation of concerns. The remaining patterns are useful for questions.

### Technical details for questions

**How do speech and scoring connect?** Speak uses `/api/transcribe`. Guided practice sends audio and a target to `/api/practice/pronunciation`. The latter returns what Whisper heard, recognition confidence, a correctness decision and a similarity score. These are separate values. Levenshtein distance counts edits between normalized text strings. The guided word check also considers recognition confidence. The score measures transcript similarity and cannot identify exactly how a learner produced a consonant or vowel.

**What counts as a mistake?** In vocabulary word practice, an empty transcript prompts another recording. A close Romanized spelling can also trigger a retry without adding a mistake. A different Hindi transcript can count as a mistake and prompt the learner to listen for a particular part of the word. A wrong sentence choice also counts. This distinction matters because the history affects later review.

**How does review work?** For a regular lesson, C++ keeps the current word and considers other completed words with at least one mistake. It uses `std::partial_sort` to pick up to two with the most mistakes. Hindi text breaks ties. With no eligible history, the current word stands alone. Opening a specific word from History launches focused review.

**What evidence can we show?** In `backend/tests/test_practice.cpp`, one test sets up 100 completed words and checks that review returns the current word and the two hardest. Other tests cover exhausted decks, sentence blanks, punctuation and the word confidence threshold. These are examples of test coverage. No fresh test run or learner study is claimed here.

## What to add to the presentation

### Meghana Karri | Replace slide 7 with two slides

The speech slides already explain recognition and scoring. Use the next 45 seconds to show what happens **after** recognition. The page ownership in `frontend/src/layout/pages.js` assigns Practice and History to Meghana. Repository authorship also supports contributions to practice logic, microphone handling and feedback. Describe shared integration as collaborative work.

**Contribution line for the team slide**

> Meghana Karri — Built the vocabulary lesson and mistake history, connected recording feedback to practice, and helped implement the C++ review rules.

#### Slide 7A · From one word to a full sentence

**Put on screen**

- Listen to a word and see its meaning.
- Say it aloud and get a retry tip if needed.
- Fill the sentence blank, then say the sentence.

**Visual** — Use two cropped screenshots of the same word in Practice. Show the learning card on the left and the sentence blank on the right. Highlight the word and the matching blank in one color.

**Speaker notes · about 20 seconds**

> Once Lingo hears a word, what should the learner do next? I built the Practice flow so learners can hear the word, repeat it and use it in a sentence. If the recording is unclear, we ask them to try again without counting it as a mistake.

#### Slide 7B · How Lingo chooses what to review

**Put on screen**

- Practice saves mistakes by word in the browser.
- C++ adds up to two difficult words to the current lesson.
- History lets learners retry a missed word directly.

**Visual** — Use this illustrative example as a small diagram. Label the numbers as sample data. Show the current word separately so it is clear why there are three exercises.

| Previously completed word | Mistakes | Selected for review |
|---|---:|---|
| पानी · paani · water | 4 | Yes |
| घर · ghar · home | 2 | Yes |
| किताब · kitaab · book | 1 | No |

**Result on screen** — Current word + पानी + घर

**Speaker notes · about 25 seconds**

> I also built History and helped connect it to our C++ review logic. Here, the learner missed water four times and home twice. Those two words come back alongside today's word. React shows the exercise, while C++ chooses the words. We can test that rule separately from speech recognition.

**Handoff to Ria** — “Ria will show how learners can look up an unfamiliar word before trying it again.”

**Optional third slide for questions · When should a retry count?** Show two feedback screenshots side by side. Label them “Unclear audio → record again” and “Different Hindi word → listen, retry and log the mistake.” Keep this in reserve unless another slide is shortened.

### Other gaps in the supplied deck

| PDF slide | Recommended edit |
|---|---|
| 2 · Project Overview | Keep the personal connection to family. Replace the broad claim about most apps with the specific challenge of practicing spoken Hindi while still learning the script. |
| 3–4 · C++ Design / Framework | Use slide 4 for the architecture diagram above. If time is tight, merge it with slide 3 and show the speech pipeline as one highlighted path. |
| 5–6 · Evaluation / Recognition | Correct “Pronounciation” to “Pronunciation.” Present recognition before evaluation so the transcript exists before the score is explained. Use one target/transcript pair to illustrate the result. |
| 8 · Ria | Replace filler with “From lookup to translation.” Show a dictionary result passed into Translate. Explain exact lookup and the local translation fallback. |
| 9 · Dashboard | Show one screenshot with the hardest words and Practice Again highlighted. Leave the detailed list of statistics in notes. |
| 10 · Demo | Embed a 35-second recording. Show a card, an attempt, a sentence and the same word in History or Dashboard. Use a previously missed word so the history is visible. Trim waiting time and keep backup screenshots. |
| 11 · Tasks + Timeline | Show all five responsibilities and three dated milestones together. Confirm team credit before presenting. |
| 12 · Close | End with “Lingo turns a spoken attempt into a lesson the learner can revisit.” |

### Suggested slide 11 content

| Team member | Main responsibility to present |
|---|---|
| Fatima Tamanna | Speech recognition, microphone integration and site navigation |
| Diya Panwala | Pronunciation evaluation, scoring and pronunciation interface |
| Meghana Karri | Vocabulary lessons, feedback integration, mistake history and review |
| Ria Verma | Dictionary, language data and translation |
| Nithya Rajeshkanna | Progress dashboard, statistics and links back to practice |

**Timeline inferred from repository history** — Nov 18–21, 2026 · project setup, C++ server and health tests → Dec 1–8 · speech experiments, evaluation and feature development → Dec 12–17 · page integration, recording checks and dashboard. These are development milestones, not official deadlines.

### Five-minute rehearsal plan

| Time | Speaker | Focus |
|---|---|---|
| 0:00–0:30 | Ria | Introduce the team goal and script barrier |
| 0:30–1:15 | Fatima | Architecture and recognition |
| 1:15–1:50 | Diya | Evaluation and one feedback example |
| 1:50–2:35 | Meghana | Practice and review, including handoff |
| 2:35–3:00 | Ria | Dictionary and translation |
| 3:00–3:30 | Nithya | Dashboard and retry link |
| 3:30–4:05 | Meghana | Narrate the prerecorded demo |
| 4:05–4:40 | Nithya | Responsibilities, timeline and closing result |
| 4:40–5:00 | Team | Buffer for transitions and playback |

**Rubric check** — The opening covers background (5). The architecture, lesson example, test and demo cover approach and results (10). Named roles and dates cover management (5). Timed handoffs cover delivery (5). Cropped screenshots, accurate headings and short captions support writing and visuals (3). The listed categories total 28, although the assignment states 30. Check whether the instructor has a separate two-point item.

### Prompt to paste into another chat

> Use this Markdown brief and the attached Lingo deck to write two polished slides for Meghana Karri in place of PDF slide 7. Match the deck's visual style. Give each slide a takeaway title, up to three short lines of on-screen text, a concrete screenshot or diagram layout, and natural first-person speaker notes. Keep both slides and the handoff to Ria within 45 seconds total. Focus on the vocabulary lesson, fair handling of unclear recordings, mistake history and the C++ rule that selects up to two previously missed words. Use the sample review table as an illustration. Credit shared work accurately. Avoid repeating the speech pipeline or dashboard. Then draft concise content for Framework, Ria's placeholder, Demo and Tasks + Timeline. Keep the entire team presentation under five minutes with all five speakers. Use only supported results and flag any facts that need team confirmation.
