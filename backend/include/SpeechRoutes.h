#ifndef LINGO_SPEECH_ROUTES_H
#define LINGO_SPEECH_ROUTES_H

#include <cstddef>
#include <functional>
#include <optional>
#include <string>

namespace httplib {
class Server;
}

namespace lingo {

// Turns a Devanagari transcript into Roman Hindi. Empty until Ria's
// romanization is on main; then pass hers in through SpeechRouteOptions.
using Romanizer = std::function<std::optional<std::string>(const std::string& devanagari)>;

struct SpeechRouteOptions {
    std::string modelPath;        // empty -> find_default_model()
    Romanizer romanizer;          // empty -> "romanized": null in the response
    std::size_t maxUploadBytes = 16u * 1024u * 1024u;
    double maxSeconds = 30.0;
};

// POST /api/transcribe   (multipart/form-data)
//   audio     required  WAV file (any rate/channels; converted to 16 kHz mono)
//   expected  optional  Devanagari word or phrase; if present, the transcript is
//                       scored with Diya's PronunciationEvaluator
//
// 200 {"language":"hi","transcript":"...","romanized":null|"...",
//      "durationSeconds":1.9,"model":"ggml-small.bin",
//      "evaluation":{same fields as POST /api/evaluate}}   <- only with `expected`
// 400 no audio / empty audio / blank expected      413 recording too long
// 415 not multipart, not WAV, unsupported encoding 503 model missing or unloadable
// 500 whisper failed.   Every error body is {"error":"..."}.
//
// The model is loaded on the first request that needs it, then kept for the
// life of the server. If it is missing, the server still starts and this route
// answers 503 until the model is downloaded (no restart needed).
void register_speech_routes(httplib::Server& server, SpeechRouteOptions options = {});

}  // namespace lingo

#endif
