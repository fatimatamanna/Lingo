
#include "lingo/server.h"
#include "PronunciationRoutes.h" // Added for pronunciation
#include "SpeechRoutes.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

namespace lingo {

void register_routes(httplib::Server& server) {
    server.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
        res.set_content(nlohmann::json{{"ok", true}}.dump(), "application/json");
    });

    register_pronunciation_routes(server); // Register pronunciation API
    register_speech_routes(server);
}

}  // namespace lingo
