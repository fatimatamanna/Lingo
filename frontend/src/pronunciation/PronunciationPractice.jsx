import { useEffect, useRef, useState } from "react";
import microphoneUrl from "./microphone.js?url";
import { mockWords } from "./mockWords";

export default function PronunciationPractice({
    word = mockWords[0],
    busy = false,
    onRecording,
    learning = false,
    onFlip,
    feedback,
    sentence = false
}) {
    const [recording, setRecording] = useState(false);
    const [starting, setStarting] = useState(false);
    const [error, setError] = useState("");

    const session = useRef(null);

    function releaseMicrophone(current) {
        if (!current) return;

        clearTimeout(current.timer);

        current.stream?.getTracks().forEach(
            track => track.stop()
        );

        current.source?.disconnect();
        current.node?.disconnect();

        if (current.context &&
            current.context.state !== "closed") {
            current.context.close().catch(() => {});
        }
    }

    useEffect(() => {
        return () => {
            const current = session.current;
            session.current = null;
            releaseMicrophone(current);
        };
    }, []);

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

        speech.onerror = () => {
            setError("Could not play Hindi audio.");
        };

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(speech);
    }

    async function startRecording() {
        if (busy || starting || session.current) return;

        setError("");
        setStarting(true);

        const current = {
            chunks: [],
            context: null,
            stream: null,
            source: null,
            node: null,
            timer: null
        };

        session.current = current;

        try {
            window.speechSynthesis?.cancel();

            current.stream =
                await navigator.mediaDevices.getUserMedia({
                    audio: {
                        channelCount: 1,
                        echoCancellation: true,
                        noiseSuppression: true
                    }
                });

            if (session.current !== current) {
                releaseMicrophone(current);
                return;
            }

            current.context = new AudioContext({
                sampleRate: 16000
            });

            if (current.context.sampleRate !== 16000) {
                throw new Error(
                    "This browser could not initialize 16 kHz audio."
                );
            }

            await current.context.audioWorklet.addModule(
                microphoneUrl
            );

            if (session.current !== current) {
                releaseMicrophone(current);
                return;
            }

            current.source =
                current.context.createMediaStreamSource(
                    current.stream
                );

            current.node = new AudioWorkletNode(
                current.context,
                "microphone"
            );

            current.node.port.onmessage = event => {
                if (session.current === current) {
                    current.chunks.push(
                        new Float32Array(event.data)
                    );
                }
            };

            current.source.connect(current.node);
            current.node.connect(current.context.destination);

            await current.context.resume();

            if (session.current !== current) {
                releaseMicrophone(current);
                return;
            }

            setRecording(true);

            current.timer = setTimeout(
                stopRecording,
                7900
            );

        } catch (err) {
            releaseMicrophone(current);

            if (session.current === current) {
                session.current = null;
            }

            setError(
                err.message || "Could not access microphone."
            );

            setRecording(false);
        } finally {
            setStarting(false);
        }
    }

    async function stopRecording() {
        const current = session.current;

        if (!current) return;

        session.current = null;
        setRecording(false);

        releaseMicrophone(current);

        const totalSamples = Math.min(
            128000,
            current.chunks.reduce(
                (total, chunk) => total + chunk.length,
                0
            )
        );

        if (totalSamples < 4000) {
            setError(
                "Recording is too short. Please try again."
            );
            return;
        }

        const pcm = new ArrayBuffer(totalSamples * 2);
        const view = new DataView(pcm);

        let index = 0;

        for (const chunk of current.chunks) {
            for (const sample of chunk) {
                if (index >= totalSamples) break;

                const value = Math.max(
                    -1,
                    Math.min(1, sample)
                );

                view.setInt16(
                    index * 2,
                    value < 0
                        ? value * 32768
                        : value * 32767,
                    true
                );

                index++;
            }
        }

        try {
            if (onRecording) {
                await onRecording(pcm);
            } else {
                setError(
                    "Open the main Lingo practice page to evaluate recordings."
                );
            }
        } catch (err) {
            setError(err.message);
        }
    }

    return (
        <div className="max-w-xl mx-auto space-y-6">

            <div className="bg-violet-50 rounded-2xl p-8 text-center">

                <p className="text-sm text-gray-500">
                    {sentence
                        ? "PRONOUNCE THIS SENTENCE"
                        : learning
                            ? "LEARN THIS WORD"
                            : "PRONOUNCE THIS WORD"}
                </p>

                <h2 className="text-4xl mt-4 font-bold break-words">
                    {word.romanized || word.hindi}
                </h2>

                {word.english && (
                    <p className="text-xl text-gray-600 mt-3">
                        {word.english}
                    </p>
                )}

                {word.romanized && (
                    <p lang="hi" className="text-lg text-gray-500 mt-3">
                        {word.hindi}
                    </p>
                )}

                <button
                    type="button"
                    disabled={recording || starting || busy}
                    onClick={playPronunciation}
                    className="mt-5"
                >
                    🔊 Listen to pronunciation
                </button>

            </div>

            <div className="text-center space-y-3">

                {learning && onFlip ? (
                    <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={onFlip}
                    >
                        Ready to speak
                    </button>
                ) : (
                    <>
                        <button
                            type="button"
                            className="primary"
                            disabled={busy || starting}
                            onClick={
                                recording
                                    ? stopRecording
                                    : startRecording
                            }
                        >
                            {starting
                                ? "Opening microphone..."
                                : busy
                                    ? "Checking..."
                                    : recording
                                        ? "■ Stop recording"
                                        : "🎙 Start recording"}
                        </button>

                        <p className="text-sm text-gray-500">
                            {recording
                                ? "Recording... say the word clearly."
                                : "Listen, then repeat out loud."}
                        </p>

                        {!sentence && onFlip && (
                            <button
                                type="button"
                                disabled={
                                    busy || recording || starting
                                }
                                onClick={onFlip}
                            >
                                Review word
                            </button>
                        )}
                    </>
                )}

            </div>

            {error && (
                <p className="notice" role="alert">
                    {error}
                </p>
            )}

            {feedback && !sentence && (
                <div className="notice" role="status">
                    {typeof feedback === "string" ? (
                        <p>{feedback}</p>
                    ) : (
                        <>
                            <h3 className="font-bold">
                                {feedback.title}
                            </h3>

                            {feedback.heard && (
                                <p className="mt-2">
                                    Recognized: {feedback.heard}
                                </p>
                            )}

                            <p className="mt-2">
                                {feedback.tip}
                            </p>
                        </>
                    )}
                </div>
            )}

        </div>
    );
}