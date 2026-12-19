#include "lingo/practice.h"
#include "PronunciationEvaluator.h"

#include <httplib.h>
#include <nlohmann/json.hpp>
#include <whisper.h>

#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <memory>
#include <mutex>
#include <stdexcept>
#include <thread>
#include <vector>
#include <unordered_map>

namespace lingo {
namespace {

constexpr std::size_t kMaxAudioBytes = 8 * WHISPER_SAMPLE_RATE * 2;

struct Recognition {
    std::string text;
    float confidence = 0;
};

std::vector<float> decode_pcm(const std::string& bytes) {
    std::vector<float> samples;
    samples.reserve(bytes.size() / 2);
    for (std::size_t i = 0; i < bytes.size(); i += 2) {
        const auto value = static_cast<unsigned char>(bytes[i]) +
            256 * static_cast<unsigned char>(bytes[i + 1]);
        samples.push_back((value < 32768 ? value : value - 65536) / 32768.0f);
    }
    return samples;
}

// Own one model and serialize access to Whisper's mutable inference state.
class HindiRecognizer {
public:
    std::optional<Recognition> transcribe(const std::vector<float>& samples) {
        std::unique_lock<std::mutex> guard(mutex_, std::try_to_lock);
        if (!guard) return std::nullopt;
        if (!model_) {
            std::filesystem::path path("models/ggml-base.bin");
            if (!std::filesystem::exists(path)) path = "backend" / path;
            model_.reset(whisper_init_from_file_with_params(
                path.string().c_str(), whisper_context_default_params()));
            if (!model_) throw std::runtime_error("Hindi speech model is unavailable.");
        }

        auto params = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
        params.language = "hi";
        params.translate = false;
        params.n_threads = static_cast<int>(std::clamp(std::thread::hardware_concurrency(), 1u, 4u));
        params.no_context = true;
        params.no_timestamps = true;
        params.print_progress = false;
        params.print_realtime = false;
        params.print_timestamps = false;
        if (whisper_full(model_.get(), params, samples.data(), static_cast<int>(samples.size())) != 0) {
            throw std::runtime_error("Could not check the recording.");
        }

        Recognition result;
        float total = 0;
        int count = 0;
        for (int i = 0; i < whisper_full_n_segments(model_.get()); ++i) {
            if (whisper_full_get_segment_no_speech_prob(model_.get(), i) <= params.no_speech_thold) {
                result.text += whisper_full_get_segment_text(model_.get(), i);
                for (int j = 0; j < whisper_full_n_tokens(model_.get(), i); ++j) {
                    if (whisper_full_get_token_id(model_.get(), i, j) < whisper_token_eot(model_.get())) {
                        total += whisper_full_get_token_p(model_.get(), i, j);
                        ++count;
                    }
                }
            }
        }
        if (count != 0) result.confidence = total / count;
        return result;
    }

private:
    std::mutex mutex_;
    std::unique_ptr<whisper_context, decltype(&whisper_free)> model_{nullptr, whisper_free};
};

void respond(httplib::Response& res, int status, const nlohmann::json& data) {
    res.status = status;
    res.set_content(data.dump(-1, ' ', false, nlohmann::json::error_handler_t::replace), "application/json");
}

}  // namespace

void check_pronunciation(const httplib::Request& req, httplib::Response& res) {
    const auto word = req.get_param_value("word");
    const auto romanized = req.get_param_value("romanized");
    const bool sentence = req.get_param_value("kind") == "sentence";
    if (word.empty() || word.size() > (sentence ? 1536 : 512) || req.body.size() < WHISPER_SAMPLE_RATE / 2 ||
        req.body.size() > kMaxAudioBytes || req.body.size() % 2 != 0) {
        respond(res, 400, {{"error", "Record the Hindi word for up to eight seconds."}});
        return;
    }

    const auto samples = decode_pcm(req.body);
    const bool audible = std::any_of(samples.begin(), samples.end(),
        [](float sample) { return sample > 0.01f || sample < -0.01f; });
    try {
        static HindiRecognizer recognizer;
        const auto result = audible ? recognizer.transcribe(samples) : std::optional<Recognition>{Recognition{}};
        if (!result) {
            respond(res, 429, {{"error", "Speech checking is busy. Try again."}});
            return;
        }
                       PronunciationEvaluator evaluator;

       auto evaluation = evaluator.evaluate(
    word,
    result->text
);

if (!sentence) {

    // Compare another valid spelling.
    auto checkAlternative = [&](const std::string& alternative) {
        if (alternative.empty()) return;

        const auto candidate = evaluator.evaluateRomanized(
            alternative,
            result->text
        );

        if (candidate.score > evaluation.score) {
            evaluation = candidate;
        }
    };

    // Check the dataset's Romanized spelling.
    checkAlternative(romanized);

    // Approved alternative spellings for Hindi words.
    static const std::unordered_map<
        std::string,
        std::vector<std::string>
    > alternatives = {
        {"कैंसर", {"cancer", "kainsar", "cainser"}},
        {"नमस्ते", {"namaste", "namastay"}},
        {"पानी", {"paani", "pani"}},
        {"किताब", {"kitaab", "kitab"}},
        {"स्कूल", {"school", "skool"}},
        {"डॉक्टर", {"doctor", "doktor", "doktar"}},
        {"बस", {"bus", "bas"}},
        {"टीवी", {"tv", "teevee"}},
        {"कंप्यूटर", {"computer", "kampyutar"}},
        {"मोबाइल", {"mobile", "mobail"}},
        {"धन्यवाद", {"dhanyavaad", "dhanyavad"}},
        {"चाय", {"chai", "chaay"}}
    };

    const auto it = alternatives.find(word);

    if (it != alternatives.end()) {
        for (const auto& alternative : it->second) {
            checkAlternative(alternative);
        }
    }
}

        const auto threshold = sentence ? PronunciationEvaluator::sentencePassScore : PronunciationEvaluator::wordPassScore(word);
        const bool correct = evaluation.score >= threshold;

        respond(res, 200, {
            {"heard", result->text},
            {"correct", correct},
            {"score", evaluation.score},
            {"threshold", threshold},
            {"editDistance", evaluation.editDistance},
            {"matched", evaluation.matched},
            {"feedback", evaluation.feedback},
            {"confidence", result->confidence}
        });

    } catch (const std::exception&) {
        respond(res, 503, {
            {"error", "Could not check speech. Verify that the local Whisper model is installed."}
        });
    }
}

}  // namespace lingo
