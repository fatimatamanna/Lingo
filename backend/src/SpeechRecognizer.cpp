#include "SpeechRecognizer.h"

#include "AudioConverter.h"

#include <whisper.h>

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <filesystem>
#include <thread>
#include <utility>

namespace lingo {
namespace {

constexpr float kSilencePeak = 0.02f;

std::string trim(const std::string& text) {
    const auto first = text.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return {};
    const auto last = text.find_last_not_of(" \t\r\n");
    return text.substr(first, last - first + 1);
}

int thread_count() {
    const unsigned hardware = std::thread::hardware_concurrency();
    return static_cast<int>(std::clamp(hardware, 1u, 8u));
}

}  // namespace

void SpeechRecognizer::ContextDeleter::operator()(whisper_context* context) const noexcept {
    whisper_free(context);
}

SpeechRecognizer::SpeechRecognizer(const std::string& modelPath, std::string language)
    : modelPath_(modelPath), language_(std::move(language)) {
    std::error_code ec;
    if (modelPath_.empty() || !std::filesystem::is_regular_file(modelPath_, ec)) {
        throw ModelNotFoundError(
            "Whisper model not found at '" + modelPath_ +
            "'. Download it with: bash backend/scripts/download-model.sh small");
    }
    if (whisper_lang_id(language_.c_str()) < 0) {
        throw std::invalid_argument("Unknown whisper language code: " + language_);
    }

    context_.reset(whisper_init_from_file_with_params(
        modelPath_.c_str(), whisper_context_default_params()));
    if (!context_) {
        throw ModelLoadError("whisper.cpp could not load the model at '" + modelPath_ + "'.");
    }
}

SpeechRecognizer::~SpeechRecognizer() = default;

Transcript SpeechRecognizer::transcribe(const std::vector<float>& samples) {
    if (samples.empty()) {
        throw EmptyAudioError("The recording is empty.");
    }

    Transcript result;
    result.audioSeconds = static_cast<double>(samples.size()) / kWhisperSampleRate;

    // On silence whisper makes words up ("आप आप आप ..."). If nothing is louder
    // than 2% of full scale, nobody spoke: return an empty transcript.
    float peak = 0.0f;
    for (float s : samples) peak = std::max(peak, std::abs(s));
    if (peak < kSilencePeak) return result;

    // whisper.cpp warns about and can mishandle clips under one second; pad with silence.
    std::vector<float> padded;
    const std::vector<float>* input = &samples;
    constexpr auto kMinSamples = static_cast<std::size_t>(kWhisperSampleRate + kWhisperSampleRate / 10);
    if (samples.size() < kMinSamples) {
        padded = samples;
        padded.resize(kMinSamples, 0.0f);
        input = &padded;
    }

    // Beam search, like whisper-cli's defaults: greedy decoding misheard short Hindi
    // words in our test clips (नमस्ते -> नमस्दे), beam search got them right.
    whisper_full_params params = whisper_full_default_params(WHISPER_SAMPLING_BEAM_SEARCH);
    params.beam_search.beam_size = 5;
    params.greedy.best_of = 5;
    params.language = language_.c_str();
    params.translate = false;
    params.n_threads = thread_count();
    params.no_context = true;
    params.no_timestamps = true;
    params.print_progress = false;
    params.print_realtime = false;
    params.print_special = false;
    params.print_timestamps = false;
    params.suppress_blank = true;

    std::lock_guard<std::mutex> lock(mutex_);  // a whisper_context is not thread-safe
    if (whisper_full(context_.get(), params, input->data(), static_cast<int>(input->size())) != 0) {
        throw TranscriptionError("whisper.cpp could not transcribe the recording.");
    }

    std::string text;
    const int segments = whisper_full_n_segments(context_.get());
    for (int i = 0; i < segments; ++i) {
        text += whisper_full_get_segment_text(context_.get(), i);
    }

    result.text = trim(text);
    return result;
}

Transcript SpeechRecognizer::transcribe_wav(std::string_view wavBytes) {
    return transcribe(wav_to_whisper_input(wavBytes));
}

std::string find_default_model() {
    if (const char* fromEnv = std::getenv("LINGO_WHISPER_MODEL"); fromEnv && *fromEnv) {
        return fromEnv;
    }
    namespace fs = std::filesystem;
    const fs::path bases[] = {".", "backend", ".."};
    const char* models[] = {"ggml-small.bin", "ggml-base.bin"};
    std::error_code ec;
    for (const char* model : models) {
        for (const auto& base : bases) {
            const auto candidate = base / "models" / model;
            if (fs::is_regular_file(candidate, ec)) return candidate.lexically_normal().string();
        }
    }
    return (fs::path("models") / models[0]).string();
}

}  // namespace lingo
