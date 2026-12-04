
import { useState } from "react";
import { mockWords } from "./mockWords";

export default function PronunciationPractice({
    words = mockWords,
    onAttempt = () => {}
}) {
    const [index, setIndex] = useState(0);
    const [recognized, setRecognized] = useState("");
    const [result, setResult] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [completed, setCompleted] = useState(false);

    const word = words[index];

    // Play the correct Hindi pronunciation
    function playPronunciation() {
        setError("");

        if (!("speechSynthesis" in window)) {
            setError("Audio playback is unavailable.");
            return;
        }

        const speech = new SpeechSynthesisUtterance(
            word.hindi
        );

        speech.lang = "hi-IN";
        speech.rate = 0.8;

        const voice = window.speechSynthesis
            .getVoices()
            .find(v => v.lang.startsWith("hi"));

        if (!voice) {
            setError("No Hindi voice is available.");
            return;
        }

        speech.voice = voice;

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(speech);
    }

    // Send the recognized word to the C++ backend
    async function checkPronunciation() {
        setLoading(true);
        setError("");
        setResult(null);

        try {
            const response = await fetch("/api/evaluate", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    expected: word.hindi,
                    recognized: recognized
                })
            });

            if (!response.ok) {
                throw new Error("Unable to evaluate the word.");
            }

            const data = await response.json();
setResult(data);

onAttempt({
    wordId: word.id,
    hindi: word.hindi,
    romanized: word.romanized,
    english: word.english,
    score: data.score,
    matched: data.matched,
    timestamp: new Date().toISOString()
});

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }

    // Move to the next practice word
    function nextWord() {
        if (index === words.length - 1) {
            setCompleted(true);
            return;
        }

        setIndex(index + 1);
        setRecognized("");
        setResult(null);
        setError("");
    }

    function tryAgain() {
        setRecognized("");
        setResult(null);
        setError("");
    }

    function restart() {
        setIndex(0);
        setRecognized("");
        setResult(null);
        setError("");
        setCompleted(false);
    }

    if (completed) {
        return (
            <main className="max-w-xl mx-auto p-8 text-center">
                <h1 className="text-3xl font-bold mb-4">
                    Practice Complete!
                </h1>

                <p className="text-gray-600 mb-6">
                    You've reached the end of the practice session.
                </p>

                <button
                    onClick={restart}
                    className="bg-violet-600 text-white
                               rounded-xl px-6 py-3"
                >
                    Practice Again
                </button>
            </main>
        );
    }

    return (
        <main className="max-w-xl mx-auto p-6">

            <h1 className="text-3xl font-bold mb-2">
                Pronunciation Practice
            </h1>

            <p className="text-gray-500 mb-6">
                Learn to speak Hindi with confidence.
            </p>

            <div className="flex justify-between
                            text-sm text-gray-500 mb-2">
                <span>{word.category}</span>
                <span>
                    {index + 1} / {mockWords.length}
                </span>
            </div>

            <div className="h-2 bg-gray-200 rounded-full mb-6">
                <div
                    className="h-2 bg-violet-500 rounded-full"
                    style={{
                        width: `${
                            (index + 1) /
                            mockWords.length * 100
                        }%`
                    }}
                />
            </div>

            <div className="bg-violet-50 rounded-2xl
                            p-8 text-center">

                <p className="text-sm text-gray-500">
                    PRONOUNCE THIS WORD
                </p>

 <h2 className="text-5xl mt-4 font-bold">
    {word.romanized}
</h2>

<p className="text-xl text-gray-600 mt-3">
    {word.english}
</p>

<p className="text-lg text-gray-400 mt-3">
    {word.hindi}
</p>

                <button
                    onClick={playPronunciation}
                    className="mt-5 text-violet-700
                               font-medium"
                >
                    🔊 Listen to pronunciation
                </button>

            </div>

            <div className="mt-6 text-center">

                <div className="bg-violet-600 text-white
                                rounded-full w-16 h-16
                                flex items-center justify-center
                                mx-auto text-2xl">
                    🎙
                </div>

                <p className="font-medium mt-3">
    Practice speaking
</p>

<p className="text-sm text-gray-500 mt-1">
    Listen to the word, then say it out loud.
</p>

<p className="text-xs text-gray-400 mt-2">
    Live recording is not connected yet.
</p>

            </div>

           <details className="mt-6 border border-gray-200
                    rounded-xl p-4">

    <summary className="cursor-pointer text-sm
                        text-gray-500">
        Developer Testing Mode
    </summary>

    <label className="block mt-4 mb-2 text-sm">
        Simulated Hindi transcription
    </label>

                <input
                    value={recognized}
                    disabled={loading}
                    onChange={e => {
                        setRecognized(e.target.value);
                        setResult(null);
                    }}
                    placeholder="Enter recognized Hindi word"
                    className="border rounded-lg p-3 w-full"
                />

                <button
                    onClick={checkPronunciation}
                    disabled={loading}
                    className="bg-violet-600 text-white
                               rounded-lg p-3 mt-4 w-full
                               disabled:opacity-50"
                >
                    {loading
                        ? "Checking..."
                        : "Check Pronunciation"}
                </button>

            </details>

            {error && (
                <p className="text-red-600 mt-4">
                    {error}
                </p>
            )}

            {result && (
                <div className="border rounded-xl p-5 mt-6">

                    <h3 className="font-bold text-xl">
                        {result.matched
                            ? "Great job!"
                            : "Keep practicing!"}
                    </h3>

                    <p className="text-4xl font-bold
                                  text-violet-600 my-4">
                        {result.score}%
                    </p>

                    <p className="text-gray-500">
                        Text-match score
                    </p>

                    <div className="h-2 bg-gray-200
                                    rounded-full mt-3">
                        <div
                            className="h-2 bg-violet-500
                                       rounded-full"
                            style={{
                                width: `${result.score}%`
                            }}
                        />
                    </div>

                    <p className="mt-4">
                        Expected: {result.expected}
                    </p>

                    <p>
                        Recognized: {result.recognized || "None"}
                    </p>

                    <p className="mt-3">
                        {result.feedback}
                    </p>

                </div>
            )}

            <div className="flex gap-3 mt-6">

                <button
                    onClick={tryAgain}
                    disabled={loading}
                    className="border rounded-lg p-3 flex-1"
                >
                    Try Again
                </button>

                <button
                    onClick={nextWord}
                    disabled={loading}
                    className="bg-violet-600 text-white
                               rounded-lg p-3 flex-1"
                >
                    {result ? "Next Word" : "Skip Word"}
                </button>

            </div>

        </main>
    );
}
