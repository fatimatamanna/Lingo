#include "PronunciationRoutes.h"
#include "PronunciationEvaluator.h"
#include <httplib.h>
#include <nlohmann/json.hpp>
#include <exception>
namespace lingo {
void register_pronunciation_routes(
    httplib::Server& server
) {
    server.Post("/api/evaluate",
        [](const httplib::Request& req,
           httplib::Response& res) {

            try {
                auto body = nlohmann::json::parse(req.body);

                std::string expected =
                    body.at("expected").get<std::string>();

                std::string recognized =
                    body.at("recognized").get<std::string>();

                PronunciationEvaluator evaluator;

                auto result = evaluator.evaluate(
                    expected, recognized
                );

                nlohmann::json response = {
                    {"expected", result.expected},
                    {"recognized", result.recognized},
                    {"editDistance", result.editDistance},
                    {"score", result.score},
                    {"threshold", PronunciationEvaluator::wordPassScore(expected)},
                    {"matched", result.matched},
                    {"feedback", result.feedback}
                };

                res.set_content(
                    response.dump(),
                    "application/json"
                );

            } catch (const std::exception& e) {

                res.status = 400;

                nlohmann::json error = {
                    {"error", e.what()}
                };

                res.set_content(
                    error.dump(),
                    "application/json"
                );
            }
        }
    );
}

}

