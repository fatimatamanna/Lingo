
#include "lingo/server.h"
#include "lingo/accounts.h"
#include "lingo/dictionary.h"
#include "lingo/translation.h"
#include "PronunciationRoutes.h" // Added for pronunciation
#include "SpeechRoutes.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <mutex>
#include <iostream>
#include <stdexcept>

namespace lingo {
void check_pronunciation(const httplib::Request& request, httplib::Response& response);

namespace {

using Json = nlohmann::json;

Json request_json(const httplib::Request& request) {
    return Json::parse(request.body, [](int depth, Json::parse_event_t, Json&) {
        if (depth > 6) throw std::invalid_argument("Request JSON is nested too deeply.");
        return true;
    });
}

std::string bounded_text(const Json& body, const char* field, std::size_t max_size) {
    const auto value = body.at(field).get<std::string>();
    if (value.empty() || value.size() > max_size || value.find_first_not_of(" \n\r\t") == std::string::npos ||
        std::any_of(value.begin(), value.end(), [](unsigned char c) {
            return (c < 32 && c != '\n' && c != '\r' && c != '\t') || c == 127;
        })) throw std::invalid_argument("Invalid text length or control characters.");
    return value;
}

Json word_json(const PracticeWord& word) {
    return {{"id", word.hindi}, {"hindi", word.hindi}, {"romanized", word.romanized},
            {"english", word.english}, {"sentence", word.sentence}, {"meaning", word.sentence_meaning}};
}

PracticeDeck::History read_history(const Json& data) {
    if (data.size() > 50000) throw std::invalid_argument("Word history is too large.");
    PracticeDeck::History history;
    if (data.is_array()) {
        // Support the original endpoint's array of previously seen Hindi words.
        for (const auto& id : data.get<std::vector<std::string>>()) if (id.size() <= 512) history[id] = {true, 0};
        return history;
    }
    if (!data.is_object()) throw std::invalid_argument("Expected a word history.");
    for (const auto& [id, item] : data.items()) {
        if (id.empty() || id.size() > 512 || !item.is_object()) throw std::invalid_argument("Invalid history entry.");
        const auto& mistakes = item.at("mistakes");
        if (!mistakes.is_number_unsigned()) throw std::invalid_argument("Invalid mistake count.");
        history[id] = {item.at("completed").get<bool>(), mistakes.get<std::uint64_t>()};
    }
    return history;
}

void send_json(httplib::Response& response, const Json& data, int status = 200) {
    response.status = status;
    response.set_content(data.dump(), "application/json");
}

bool is_local_request(const httplib::Request& req) {
    const auto host = req.get_header_value("Host");
    const auto hostname = host.substr(0, host.find(':'));
    const auto origin = req.get_header_value("Origin");
    return (hostname == "127.0.0.1" || hostname == "localhost") &&
        req.get_header_value("Sec-Fetch-Site") != "cross-site" &&
        (origin.empty() || origin == "http://" + host || origin == "https://" + host);
}

void local_post(httplib::Server& server, const char* path, httplib::Server::Handler handler,
                const char* content_type = "application/json") {
    server.Post(path, [handler = std::move(handler), content_type](const httplib::Request& req, httplib::Response& res) {
        if (!is_local_request(req)) {
            send_json(res, {{"error", "This API accepts same-origin local requests."}}, 403);
            return;
        }
        const auto type = req.get_header_value("Content-Type");
        if (type.substr(0, type.find(';')) != content_type) {
            send_json(res, {{"error", "Unsupported request content type."}}, 415);
            return;
        }
        handler(req, res);
    });
}

void register_lookup_routes(httplib::Server& server) {
    local_post(server, "/api/practice/dictionary", [](const httplib::Request& req, httplib::Response& res) {
        try {
            if (req.body.size() > 4096) throw std::invalid_argument("Search is too long.");
            const auto body = request_json(req);
            const auto query = bounded_text(body, "query", 384);
            const auto mode = body.value("mode", "all");
            if (mode != "all" && mode != "english" && mode != "hindi" && mode != "romanized") {
                send_json(res, {{"error", "Choose a dictionary language."}}, 400);
                return;
            }
            static std::mutex search_mutex;
            std::unique_lock<std::mutex> lock(search_mutex, std::try_to_lock);
            if (!lock) {
                send_json(res, {{"error", "Dictionary is busy. Try again."}}, 429);
                return;
            }
            const auto matches = dictionary().search(query, mode);
            Json words = Json::array();
            for (const auto* entry : matches.words) {
                auto result = word_json(entry->word);
                result["example"] = entry->example;
                result["definition_hi"] = entry->definition_hi;
                result["definition_hinglish"] = entry->definition_hinglish;
                words.push_back(std::move(result));
            }
            send_json(res, {{"words", words}, {"suggested", matches.suggested && !words.empty()}});
        } catch (const Json::exception&) {
            send_json(res, {{"error", "Expected a search query."}}, 400);
        } catch (const std::invalid_argument&) {
            send_json(res, {{"error", "Enter a shorter search query."}}, 400);
        } catch (const std::exception&) {
            send_json(res, {{"error", "The local dictionary is unavailable."}}, 503);
        }
    });

    local_post(server, "/api/practice/translate", [](const httplib::Request& req, httplib::Response& res) {
        try {
            if (req.body.size() > 16384) throw std::invalid_argument("Translation is too long.");
            const auto body = request_json(req);
            const auto text = bounded_text(body, "text", 4096);
            const auto direction = bounded_text(body, "direction", 5);
            if (direction != "hi-en" && direction != "en-hi") throw std::invalid_argument("Unsupported translation direction.");
            const bool to_english = direction == "hi-en";
            auto source_text = text;
            try {
                // Roman Hindi must be converted to Hindi script before using hi|en.
                // Exact dictionary meanings also avoid unreliable online matches for individual words.
                try {
                    const auto& catalog = dictionary();
                    if (to_english) source_text = catalog.hindi_script(text);
                    if (auto exact = catalog.translate_exact(source_text, to_english)) {
                        send_json(res, {{"translation", *exact}, {"source", "dictionary"}, {"sourceText", source_text}});
                        return;
                    }
                } catch (const std::exception&) {
                    // Native-script translation can still run if the optional dictionary is unavailable.
                }
                const auto translated = translate_text(source_text, to_english);
                send_json(res, {{"translation", translated}, {"source", "mymemory"}, {"sourceText", source_text}});
            } catch (const TranslationQuotaExceeded& error) {
                send_json(res, {{"error", error.what()}, {"sourceText", source_text}}, 429);
            } catch (const std::runtime_error& error) {
                send_json(res, {{"error", error.what()}, {"sourceText", source_text}}, 503);
            }
        } catch (const Json::exception&) {
            send_json(res, {{"error", "Expected text and a translation direction."}}, 400);
        } catch (const std::invalid_argument&) {
            send_json(res, {{"error", "Enter valid text and choose Hindi or English."}}, 400);
        } catch (const std::exception&) {
            send_json(res, {{"error", "Translation is temporarily unavailable."}}, 503);
        }
    });
}

void register_practice_routes(httplib::Server& server) {
    local_post(server, "/api/practice/words", [](const httplib::Request& req, httplib::Response& res) {
        try {
            const auto body = request_json(req);
            auto history = read_history(body.at("history"));
            const auto& catalog = dictionary().deck();
            thread_local std::mt19937 rng{std::random_device{}()};
            Json words = Json::array();
            const int count = body.at("history").is_array() ? 10 : 1;
            for (int i = 0; i < count; ++i) {
                const auto* word = catalog.next(history, rng);
                if (!word) break;
                words.push_back(word_json(*word));
                history[word->hindi].completed = true;
            }
            send_json(res, {{"words", words}});
        } catch (const Json::exception&) {
            send_json(res, {{"error", "Invalid word history."}}, 400);
        } catch (const std::invalid_argument& error) {
            send_json(res, {{"error", error.what()}}, 400);
        } catch (const std::exception& error) {
            std::cerr << "Practice deck: " << error.what() << '\n';
            send_json(res, {{"error", "Could not load the HinglishKosh practice dictionary."}}, 503);
        }
    });

    local_post(server, "/api/practice/sentences", [](const httplib::Request& req, httplib::Response& res) {
        try {
            const auto body = request_json(req);
            const auto& ids = body.at("words");
            if (!ids.is_array() || ids.size() > 250) throw std::invalid_argument("Invalid word list.");
            const auto& catalog = dictionary();
            Json words = Json::array();
            for (const auto& id : ids) {
                if (!id.is_string()) throw std::invalid_argument("Invalid word list.");
                const auto& word = id.get_ref<const std::string&>();
                if (word.empty() || word.size() > 512) throw std::invalid_argument("Invalid word list.");
                if (const auto* exercise = catalog.sentence_word(word)) words.push_back(word_json(*exercise));
            }
            send_json(res, {{"words", words}});
        } catch (const Json::exception&) {
            send_json(res, {{"error", "Invalid word list."}}, 400);
        } catch (const std::invalid_argument& error) {
            send_json(res, {{"error", error.what()}}, 400);
        } catch (const std::exception&) {
            send_json(res, {{"error", "Could not load sentence practice."}}, 503);
        }
    });

    local_post(server, "/api/practice/review", [](const httplib::Request& req, httplib::Response& res) {
        try {
            const auto body = request_json(req);
            const auto history = read_history(body.at("history"));
            const auto current = bounded_text(body, "word", 512);
            const auto& catalog = dictionary().deck();
            const auto review = catalog.review(current, history);
            if (review.empty()) {
                send_json(res, {{"error", "This word is unavailable for sentence practice."}}, 404);
                return;
            }

            Json exercises = Json::array();
            Json choices = Json::array();
            PracticeDeck::History excluded;
            for (const auto* word : review) {
                exercises.push_back(word_json(*word));
                choices.push_back(word_json(*word));
                excluded[word->hindi].completed = true;
            }

            thread_local std::mt19937 rng{std::random_device{}()};
            while (choices.size() < 3) {
                const auto* word = catalog.next(excluded, rng);
                if (!word) break;
                choices.push_back(word_json(*word));
                excluded[word->hindi].completed = true;
            }
            std::shuffle(choices.begin(), choices.end(), rng);
            send_json(res, {{"exercises", exercises}, {"choices", choices}});
        } catch (const Json::exception&) {
            send_json(res, {{"error", "Invalid sentence review request."}}, 400);
        } catch (const std::invalid_argument& error) {
            send_json(res, {{"error", error.what()}}, 400);
        } catch (const std::exception& error) {
            std::cerr << "Sentence review: " << error.what() << '\n';
            send_json(res, {{"error", "Could not load the sentence review."}}, 503);
        }
    });
}

}  // namespace

void register_routes(httplib::Server& server) {
    server.set_payload_max_length(2 * 1024 * 1024);
    server.set_default_headers({{"X-Content-Type-Options", "nosniff"}, {"Cache-Control", "no-store"}});
    server.Get("/api/health", [](const httplib::Request&, httplib::Response& res) {
        res.set_header("X-Lingo-Sentence-List", "1");
        send_json(res, {{"ok", true}});
    });
    register_account_routes(server);
    register_practice_routes(server);
    local_post(server, "/api/practice/pronunciation", check_pronunciation, "application/octet-stream");
    register_lookup_routes(server);

    register_pronunciation_routes(server); // Register pronunciation API
    register_speech_routes(server);
}

}  // namespace lingo
