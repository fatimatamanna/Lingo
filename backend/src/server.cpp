#include "lingo/server.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <fstream>
#include <iostream>
#include <random>
#include <stdexcept>
#include <string>
#include <unordered_set>
#include <vector>

namespace lingo {

namespace {

using Json = nlohmann::json;

std::string read_text(const Json& entry, const char* field) {
    auto value = entry.find(field);
    if (value == entry.end() || !value->is_string()) {
        return {};
    }

    auto text = value->get<std::string>();
    return text.find_first_not_of(" \t\r\n\v\f") == std::string::npos
        ? std::string{} : text;
}

std::vector<Json> load_practice_words() {
    std::ifstream file("data/hinglish_dictionary_v1_safe.json");
    if (!file) {
        throw std::runtime_error("Could not open the HinglishKosh JSON file.");
    }

    const auto data = Json::parse(file);
    const auto& entries = data.at("dictionary");
    if (!entries.is_array()) {
        throw std::runtime_error("Expected a dictionary array in HinglishKosh.");
    }

    std::vector<Json> words;
    std::unordered_set<std::string> added;

    for (const auto& entry : entries) {
        const auto hindi = read_text(entry, "word_hindi");
        const auto romanized = read_text(entry, "word_hinglish_roman");
        const auto english = read_text(entry, "definition_en");

        if (hindi.empty() || romanized.empty() || english.empty()) {
            continue;
        }
        if (!added.insert(hindi).second) {
            continue;
        }

        words.push_back({
            {"id", hindi},
            {"hindi", hindi},
            {"romanized", romanized},
            {"english", english},
            {"category", "Hindi Vocabulary"}
        });
    }

    return words;
}

void register_practice_words_route(httplib::Server& server) {
    server.Post("/api/practice/words",
        [](const httplib::Request& req, httplib::Response& res) {
            std::unordered_set<std::string> history;

            try {
                const auto body = Json::parse(req.body);
                for (const auto& hindi :
                     body.at("history").get<std::vector<std::string>>()) {
                    history.insert(hindi);
                }
            } catch (const Json::exception&) {
                res.status = 400;
                res.set_content(
                    R"({"error":"Expected a history array of strings."})",
                    "application/json");
                return;
            }

            try {
                static const auto words = load_practice_words();
                std::vector<const Json*> available;

                for (const auto& word : words) {
                    const auto& hindi =
                        word.at("hindi").get_ref<const std::string&>();
                    if (history.count(hindi) == 0) {
                        available.push_back(&word);
                    }
                }

                std::mt19937 rng{std::random_device{}()};

                Json round = Json::array();
                const auto count = std::min<std::size_t>(10, available.size());
                for (std::size_t i = 0; i < count; ++i) {
                    std::uniform_int_distribution<std::size_t> pick(i, available.size() - 1);
                    std::swap(available[i], available[pick(rng)]);
                    round.push_back(*available[i]);
                }

                res.set_content(Json{{"words", round}}.dump(), "application/json");
            } catch (const std::exception& error) {
                std::cerr << "Practice words: " << error.what() << '\n';
                res.status = 503;
                res.set_content(
                    R"({"error":"Could not load the practice dictionary from data/hinglish_dictionary_v1_safe.json."})",
                    "application/json");
            }
        });
}

}  // namespace
void register_routes(httplib::Server& server) {
    server.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
        res.set_content(nlohmann::json{{"ok", true}}.dump(), "application/json");
    });
    register_practice_words_route(server);
}

}  // namespace lingo
