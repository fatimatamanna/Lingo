#include "SpeechRoutes.h"

#include "AudioConverter.h"
#include "PronunciationEvaluator.h"
#include "SpeechRecognizer.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <filesystem>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace lingo {
namespace {

using Json = nlohmann::json;

void send_json(httplib::Response& res, int status, const Json& body) {
    res.status = status;
    // Whisper can split a multi-byte character across segments; never let that crash the reply.
    res.set_content(body.dump(-1, ' ', false, Json::error_handler_t::replace), "application/json");
}

void send_error(httplib::Response& res, int status, const std::string& message) {
    send_json(res, status, {{"error", message}});
}

bool is_blank(const std::string& text) {
    return text.find_first_not_of(" \t\r\n") == std::string::npos;
}

// Loads the model on first use and keeps it. Shared by every request thread.
class RecognizerHolder {
public:
    explicit RecognizerHolder(std::string modelPath) : configuredPath_(std::move(modelPath)) {}

    SpeechRecognizer& get() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (!recognizer_) {
            const auto path = configuredPath_.empty() ? find_default_model() : configuredPath_;
            recognizer_ = std::make_unique<SpeechRecognizer>(path, "hi");  // throws if missing
        }
        return *recognizer_;
    }

private:
    std::string configuredPath_;
    std::mutex mutex_;
    std::unique_ptr<SpeechRecognizer> recognizer_;
};

Json evaluation_json(const EvaluationResult& result) {
    // Same field names as Diya's POST /api/evaluate, so her UI can show either.
    return {{"expected", result.expected},     {"recognized", result.recognized},
            {"editDistance", result.editDistance}, {"score", result.score},
            {"threshold", PronunciationEvaluator::wordPassScore(result.expected)},
            {"matched", result.matched},       {"feedback", result.feedback}};
}

}  // namespace

void register_speech_routes(httplib::Server& server, SpeechRouteOptions options) {
    auto holder = std::make_shared<RecognizerHolder>(options.modelPath);
    auto shared = std::make_shared<SpeechRouteOptions>(std::move(options));

    server.Post("/api/transcribe", [holder, shared](const httplib::Request& req, httplib::Response& res) {
        const SpeechRouteOptions& opts = *shared;

        if (!req.is_multipart_form_data()) {
            send_error(res, 415, "Send the recording as multipart/form-data with an 'audio' field.");
            return;
        }
        if (!req.has_file("audio")) {
            send_error(res, 400, "Missing the 'audio' field.");
            return;
        }
        const auto audio = req.get_file_value("audio");
        if (audio.content.size() > opts.maxUploadBytes) {
            send_error(res, 413, "The recording is too large.");
            return;
        }

        std::string expected;
        const bool wantsEvaluation = req.has_file("expected");
        if (wantsEvaluation) {
            expected = req.get_file_value("expected").content;
            if (is_blank(expected)) {
                send_error(res, 400, "'expected' cannot be blank.");
                return;
            }
        }

        // 1. Decode and convert to 16 kHz mono before touching the model.
        std::vector<float> samples;
        try {
            samples = wav_to_whisper_input(audio.content);
        } catch (const EmptyAudioError& e) {
            send_error(res, 400, e.what());
            return;
        } catch (const AudioFormatError& e) {
            send_error(res, 415, e.what());
            return;
        }
        const double seconds = static_cast<double>(samples.size()) / kWhisperSampleRate;
        if (seconds > opts.maxSeconds) {
            send_error(res, 413, "The recording is too long. Keep it under " +
                                     std::to_string(static_cast<int>(opts.maxSeconds)) + " seconds.");
            return;
        }

        // 2. Transcribe.
        Transcript transcript;
        std::string modelName;
        try {
            SpeechRecognizer& recognizer = holder->get();
            modelName = std::filesystem::path(recognizer.model_path()).filename().string();
            transcript = recognizer.transcribe(samples);
        } catch (const ModelNotFoundError& e) {
            send_error(res, 503, e.what());
            return;
        } catch (const ModelLoadError& e) {
            send_error(res, 503, e.what());
            return;
        } catch (const TranscriptionError& e) {
            send_error(res, 500, e.what());
            return;
        }

        Json body = {{"language", "hi"},
                     {"transcript", transcript.text},
                     {"romanized", nullptr},
                     {"durationSeconds", transcript.audioSeconds},
                     {"model", modelName}};

        // 3. Romanize, if a romanizer was plugged in.
        if (opts.romanizer && !transcript.text.empty()) {
            if (auto roman = opts.romanizer(transcript.text)) body["romanized"] = *roman;
        }

        // 4. Hand the transcript to Diya's evaluator.
        if (wantsEvaluation) {
            try {
                body["evaluation"] = evaluation_json(PronunciationEvaluator{}.evaluate(expected, transcript.text));
            } catch (const std::invalid_argument& e) {
                send_error(res, 400, e.what());
                return;
            } catch (const std::range_error&) {
                // Her UTF-8 decoder throws on malformed text.
                send_error(res, 400, "'expected' or the transcript is not valid UTF-8.");
                return;
            }
        }

        send_json(res, 200, body);
    });
}

}  // namespace lingo
