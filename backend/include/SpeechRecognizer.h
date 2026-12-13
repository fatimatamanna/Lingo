#ifndef LINGO_SPEECH_RECOGNIZER_H
#define LINGO_SPEECH_RECOGNIZER_H

#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

// Defined by whisper.h; only SpeechRecognizer.cpp needs the full type.
struct whisper_context;

namespace lingo {

// No model file at the given path.
class ModelNotFoundError : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

// The file exists but whisper.cpp could not load it.
class ModelLoadError : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

// whisper.cpp failed while transcribing.
class TranscriptionError : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

struct Transcript {
    std::string text;           // Devanagari, trimmed; empty if no speech was heard
    double audioSeconds = 0.0;  // length of the 16 kHz input
};

// Owns one whisper.cpp model for the lifetime of the object (RAII).
// The model is loaded once in the constructor and freed in the destructor.
// Non-copyable and non-movable: the context is large and must have one owner.
// transcribe() is safe to call from several threads; calls run one at a time.
class SpeechRecognizer {
public:
    explicit SpeechRecognizer(const std::string& modelPath, std::string language = "hi");
    ~SpeechRecognizer();

    SpeechRecognizer(const SpeechRecognizer&) = delete;
    SpeechRecognizer& operator=(const SpeechRecognizer&) = delete;
    SpeechRecognizer(SpeechRecognizer&&) = delete;
    SpeechRecognizer& operator=(SpeechRecognizer&&) = delete;

    // `samples` must already be 16 kHz mono (see AudioConverter.h).
    // Throws EmptyAudioError for no samples, TranscriptionError if whisper fails.
    Transcript transcribe(const std::vector<float>& samples);

    // Converts any supported WAV to 16 kHz mono first, then transcribes.
    Transcript transcribe_wav(std::string_view wavBytes);

    const std::string& model_path() const { return modelPath_; }
    const std::string& language() const { return language_; }

private:
    struct ContextDeleter {
        void operator()(whisper_context* context) const noexcept;
    };

    std::string modelPath_;
    std::string language_;
    std::unique_ptr<whisper_context, ContextDeleter> context_;
    std::mutex mutex_;
};

// Where to look for the model when none is configured, in order:
//   $LINGO_WHISPER_MODEL, then models/ggml-small.bin, then models/ggml-base.bin,
//   each relative to ".", "backend" and "..". Prefers small: base writes Hindi
//   in Latin letters (see whisper-results.md). Returns the first that exists,
//   or the preferred small path if none do, so the error names a useful file.
std::string find_default_model();

}  // namespace lingo

#endif
