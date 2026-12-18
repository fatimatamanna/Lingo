#include "AudioConverter.h"
#include "SpeechRecognizer.h"
#include "SpeechRoutes.h"

#include <gtest/gtest.h>
#include <httplib.h>
#include <nlohmann/json.hpp>

#include <cstdint>
#include <filesystem>
#include <fstream>
#include <iterator>
#include <optional>
#include <string>
#include <thread>
#include <type_traits>
#include <utility>
#include <vector>

namespace {

// ---- helpers ----------------------------------------------------------------

void put_u16(std::string& out, std::uint16_t v) {
    out.push_back(static_cast<char>(v & 0xFF));
    out.push_back(static_cast<char>((v >> 8) & 0xFF));
}

void put_u32(std::string& out, std::uint32_t v) {
    put_u16(out, static_cast<std::uint16_t>(v & 0xFFFF));
    put_u16(out, static_cast<std::uint16_t>(v >> 16));
}

// Builds a 16-bit PCM WAV. `samples` are interleaved by channel.
std::string make_wav(const std::vector<std::int16_t>& samples, std::uint32_t rate, std::uint16_t channels,
                     std::uint16_t format = 1) {
    const auto dataBytes = static_cast<std::uint32_t>(samples.size() * 2);
    std::string out = "RIFF";
    put_u32(out, 36 + dataBytes);
    out += "WAVEfmt ";
    put_u32(out, 16);
    put_u16(out, format);
    put_u16(out, channels);
    put_u32(out, rate);
    put_u32(out, rate * channels * 2u);
    put_u16(out, static_cast<std::uint16_t>(channels * 2u));
    put_u16(out, 16);
    out += "data";
    put_u32(out, dataBytes);
    for (auto s : samples) put_u16(out, static_cast<std::uint16_t>(s));
    return out;
}

// Looks for a file relative to the working directory and up to three parents,
// so tests work from backend/build (ctest) or from the repo root.
std::string find_upward(const std::string& relative) {
    std::filesystem::path dir = std::filesystem::current_path();
    for (int i = 0; i < 4; ++i) {
        const auto candidate = dir / relative;
        std::error_code ec;
        if (std::filesystem::is_regular_file(candidate, ec)) return candidate.string();
        if (!dir.has_parent_path() || dir.parent_path() == dir) break;
        dir = dir.parent_path();
    }
    return {};
}

std::string read_file(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    return {std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()};
}

bool has_devanagari(const std::string& utf8) {
    // Devanagari is U+0900..U+097F: UTF-8 lead byte 0xE0, second byte 0xA4 or 0xA5.
    for (std::size_t i = 0; i + 1 < utf8.size(); ++i) {
        const auto a = static_cast<unsigned char>(utf8[i]);
        const auto b = static_cast<unsigned char>(utf8[i + 1]);
        if (a == 0xE0 && (b == 0xA4 || b == 0xA5)) return true;
    }
    return false;
}

// Runs only the speech route on a free localhost port.
class SpeechServer {
public:
    explicit SpeechServer(lingo::SpeechRouteOptions options) {
        lingo::register_speech_routes(server_, std::move(options));
        port_ = server_.bind_to_any_port("127.0.0.1");
        thread_ = std::thread([this] { server_.listen_after_bind(); });
        server_.wait_until_ready();
    }
    ~SpeechServer() {
        server_.stop();
        if (thread_.joinable()) thread_.join();
    }
    SpeechServer(const SpeechServer&) = delete;
    SpeechServer& operator=(const SpeechServer&) = delete;

    httplib::Result post(const httplib::MultipartFormDataItems& items) {
        httplib::Client client("127.0.0.1", port_);
        client.set_read_timeout(120);  // a real transcription can take a few seconds
        return client.Post("/api/transcribe", items);
    }

    int port() const { return port_; }

private:
    httplib::Server server_;
    std::thread thread_;
    int port_ = 0;
};

lingo::SpeechRouteOptions missing_model() {
    lingo::SpeechRouteOptions options;
    options.modelPath = "/nonexistent/ggml-missing.bin";
    return options;
}

std::string error_of(const httplib::Result& res) {
    return nlohmann::json::parse(res->body).at("error").get<std::string>();
}

}  // namespace

// ---- audio conversion -------------------------------------------------------

TEST(AudioConverter, Keeps16kMonoUnchanged) {
    const auto wav = make_wav({0, 16384, -16384, 32767}, 16000, 1);
    const auto out = lingo::wav_to_whisper_input(wav);
    ASSERT_EQ(out.size(), 4u);
    EXPECT_FLOAT_EQ(out[0], 0.0f);
    EXPECT_FLOAT_EQ(out[1], 0.5f);
    EXPECT_FLOAT_EQ(out[2], -0.5f);
}

TEST(AudioConverter, DownmixesStereoAndResamples48kTo16k) {
    // One second of 48 kHz stereo: left +0.5, right -0.25 -> mono +0.125.
    std::vector<std::int16_t> samples;
    for (int i = 0; i < 48000; ++i) {
        samples.push_back(16384);
        samples.push_back(-8192);
    }
    const auto decoded = lingo::decode_wav(make_wav(samples, 48000, 2));
    EXPECT_EQ(decoded.sampleRate, 48000);
    EXPECT_EQ(decoded.channels, 2);

    const auto out = lingo::to_whisper_input(decoded);
    EXPECT_EQ(out.size(), 16000u);
    for (float s : out) ASSERT_NEAR(s, 0.125f, 1e-4f);
}

TEST(AudioConverter, Upsamples8kTo16k) {
    const auto out = lingo::wav_to_whisper_input(make_wav(std::vector<std::int16_t>(8000, 1000), 8000, 1));
    EXPECT_EQ(out.size(), 16000u);
}

TEST(AudioConverter, RejectsEmptyAudio) {
    EXPECT_THROW(lingo::wav_to_whisper_input(""), lingo::EmptyAudioError);
    EXPECT_THROW(lingo::wav_to_whisper_input(make_wav({}, 16000, 1)), lingo::EmptyAudioError);
}

TEST(AudioConverter, RejectsBadFormats) {
    // Not a WAV at all (e.g. a WebM/Opus blob straight from MediaRecorder).
    EXPECT_THROW(lingo::wav_to_whisper_input("\x1A\x45\xDF\xA3 webm bytes"), lingo::AudioFormatError);
    // A WAV header cut off before the format chunk.
    EXPECT_THROW(lingo::wav_to_whisper_input(make_wav({1, 2}, 16000, 1).substr(0, 20)), lingo::AudioFormatError);
    // Compressed WAV (format 2 = MS ADPCM).
    EXPECT_THROW(lingo::wav_to_whisper_input(make_wav({1, 2}, 16000, 1, 2)), lingo::AudioFormatError);
    // Silly sample rate.
    EXPECT_THROW(lingo::wav_to_whisper_input(make_wav({1, 2}, 100, 1)), lingo::AudioFormatError);
}

// ---- recognizer -------------------------------------------------------------

TEST(SpeechRecognizer, IsNotCopyableOrMovable) {
    static_assert(!std::is_copy_constructible_v<lingo::SpeechRecognizer>);
    static_assert(!std::is_copy_assignable_v<lingo::SpeechRecognizer>);
    static_assert(!std::is_move_constructible_v<lingo::SpeechRecognizer>);
    SUCCEED();
}

TEST(SpeechRecognizer, MissingModelThrows) {
    EXPECT_THROW(lingo::SpeechRecognizer("/nonexistent/ggml-small.bin"), lingo::ModelNotFoundError);
    EXPECT_THROW(lingo::SpeechRecognizer(""), lingo::ModelNotFoundError);
}

// ---- POST /api/transcribe ---------------------------------------------------

TEST(TranscribeAPI, RejectsNonMultipart) {
    SpeechServer server(missing_model());
    httplib::Client client("127.0.0.1", server.port());
    auto res = client.Post("/api/transcribe", "{}", "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 415);
}

TEST(TranscribeAPI, RejectsMissingAudioField) {
    SpeechServer server(missing_model());
    auto res = server.post({{"expected", "पानी", "", ""}});
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);
    EXPECT_NE(error_of(res).find("audio"), std::string::npos);
}

TEST(TranscribeAPI, RejectsEmptyAudio) {
    SpeechServer server(missing_model());
    auto res = server.post({{"audio", make_wav({}, 16000, 1), "clip.wav", "audio/wav"}});
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);
}

TEST(TranscribeAPI, RejectsBadFormat) {
    SpeechServer server(missing_model());
    auto res = server.post({{"audio", "OggS not a wav", "clip.ogg", "audio/ogg"}});
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 415);
}

TEST(TranscribeAPI, RejectsTooLongRecording) {
    auto options = missing_model();
    options.maxSeconds = 1.0;
    SpeechServer server(std::move(options));
    auto res = server.post({{"audio", make_wav(std::vector<std::int16_t>(32000, 0), 16000, 1), "a.wav", "audio/wav"}});
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 413);
}

TEST(TranscribeAPI, MissingModelReturns503) {
    SpeechServer server(missing_model());
    auto res = server.post({{"audio", make_wav(std::vector<std::int16_t>(16000, 0), 16000, 1), "a.wav", "audio/wav"}});
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 503);
    EXPECT_NE(error_of(res).find("download-model.sh"), std::string::npos);
}

// Needs backend/models/ggml-small.bin and test-audio/wav/hi_intro.wav ("नमस्ते मेरा नाम फ़ातिमा है").
// Skipped when either is missing (e.g. in CI).
TEST(TranscribeAPI, TranscribesRealHindiAndEvaluates) {
    auto model = find_upward("models/ggml-small.bin");
    if (model.empty()) model = find_upward("backend/models/ggml-small.bin");
    const auto clip = find_upward("test-audio/wav/hi_intro.wav");
    if (model.empty() || clip.empty()) GTEST_SKIP() << "small model or hi_intro.wav not present";

    lingo::SpeechRouteOptions options;
    options.modelPath = model;
    options.romanizer = [](const std::string&) { return std::optional<std::string>("stub-roman"); };
    SpeechServer server(std::move(options));

    auto res = server.post({{"audio", read_file(clip), "hi_intro.wav", "audio/wav"},
                            {"expected", "नमस्ते", "", ""}});
    ASSERT_TRUE(res);
    ASSERT_EQ(res->status, 200) << res->body;

    const auto body = nlohmann::json::parse(res->body);
    const auto transcript = body.at("transcript").get<std::string>();
    EXPECT_TRUE(has_devanagari(transcript)) << transcript;
    EXPECT_NE(transcript.find("नमस्ते"), std::string::npos) << transcript;
    EXPECT_EQ(body.at("romanized"), "stub-roman");
    EXPECT_EQ(body.at("model"), "ggml-small.bin");

    const auto& evaluation = body.at("evaluation");
    EXPECT_EQ(evaluation.at("expected"), "नमस्ते");
    EXPECT_EQ(evaluation.at("recognized"), transcript);
    EXPECT_GE(evaluation.at("score").get<double>(), 0.0);
    EXPECT_FALSE(evaluation.at("feedback").get<std::string>().empty());
}

// Silence must not come back as made-up words ("आप आप आप ..."). Needs the small model.
TEST(TranscribeAPI, SilenceGivesEmptyTranscript) {
    auto model = find_upward("models/ggml-small.bin");
    if (model.empty()) model = find_upward("backend/models/ggml-small.bin");
    if (model.empty()) GTEST_SKIP() << "small model not present";

    lingo::SpeechRouteOptions options;
    options.modelPath = model;
    SpeechServer server(std::move(options));

    // Three seconds of near-silence at 48 kHz, like a muted microphone.
    std::vector<std::int16_t> quiet(48000 * 3);
    for (std::size_t i = 0; i < quiet.size(); ++i) quiet[i] = static_cast<std::int16_t>(i % 7 == 0 ? 20 : -20);
    auto res = server.post({{"audio", make_wav(quiet, 48000, 1), "quiet.wav", "audio/wav"}, {"expected", "पानी", "", ""}});
    ASSERT_TRUE(res);
    ASSERT_EQ(res->status, 200) << res->body;
    const auto body = nlohmann::json::parse(res->body);
    EXPECT_EQ(body.at("transcript"), "");
    EXPECT_EQ(body.at("evaluation").at("score"), 0);
    EXPECT_EQ(body.at("evaluation").at("feedback"), "No speech recognized. Please try again.");
}
