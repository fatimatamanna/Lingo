#include "lingo/translation.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <chrono>
#include <cctype>
#include <filesystem>
#include <mutex>
#include <unordered_map>
#include <unordered_set>

namespace lingo {
namespace {

constexpr size_t segment_limit = 500;
constexpr size_t cache_limit = 512;

// MyMemory limits q to 500 UTF-8 bytes. Prefer a whitespace boundary,
// and never split a multibyte character.
size_t segment_end(const std::string& text, size_t start) {
    auto end = (std::min)(start + segment_limit, text.size());
    if (end == text.size()) return end;
    while (end > start && (static_cast<unsigned char>(text[end]) & 0xc0) == 0x80) --end;
    const auto space = text.find_last_of(" \t\r\n", end - 1);
    if (space != std::string::npos && space > start) return space + 1;
    return end;
}

// Normalize punctuation and ASCII case when comparing translation-memory
// source segments. This also lets us recognize an unchanged response.
std::string comparable(std::string text) {
    while (!text.empty() && (std::isspace(static_cast<unsigned char>(text.back())) ||
           text.back() == '.' || text.back() == '!' || text.back() == '?')) text.pop_back();
    for (auto& ch : text) {
        if (static_cast<unsigned char>(ch) < 128)
            ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    }
    return text;
}

bool contains_hindi(const std::string& text) {
    for (size_t i = 0; i + 2 < text.size(); ++i) {
        if (static_cast<unsigned char>(text[i]) == 0xe0 &&
            (static_cast<unsigned char>(text[i + 1]) == 0xa4 ||
             static_cast<unsigned char>(text[i + 1]) == 0xa5)) return true;
    }
    return false;
}

bool looks_like_roman_hindi(const std::string& text) {
    static const std::unordered_set<std::string> markers{
        "mai", "main", "mein", "mujhe", "tum", "aap", "hum", "mera", "meri", "mere",
        "aaj", "kal", "khush", "bahut", "nahi", "nahin", "kya", "kyun", "kaise",
        "hu", "hun", "hoon", "hai", "hain", "gaya", "gayi", "raha", "rahi", "rahe", "chahiye"
    };
    static const std::unordered_set<std::string> strong{
        "mujhe", "nahi", "nahin", "hoon", "hain", "gaya", "gayi", "raha", "rahi", "chahiye"
    };
    const auto normalized = comparable(text);
    std::string token;
    int matches = 0;
    bool unmistakable = false;
    for (std::size_t i = 0; i <= normalized.size(); ++i) {
        if (i < normalized.size() && normalized[i] >= 'a' && normalized[i] <= 'z') {
            token += normalized[i];
        } else if (!token.empty()) {
            matches += markers.count(token);
            unmistakable = unmistakable || strong.count(token) != 0;
            token.clear();
        }
    }
    return matches >= 2 || unmistakable;
}

bool plausible(const std::string& input, const std::string& answer, bool to_english) {
    if (answer.empty() || comparable(input) == comparable(answer)) return false;
    return to_english ? !contains_hindi(answer) && !looks_like_roman_hindi(answer) : contains_hindi(answer);
}

size_t words(const std::string& text) {
    size_t count = 0;
    bool in_word = false;
    for (unsigned char ch : text) {
        if (std::isspace(ch)) in_word = false;
        else if (!in_word) { ++count; in_word = true; }
    }
    return count;
}

bool looks_incomplete(const std::string& input, const std::string& answer) {
    return words(input) >= 3 && words(answer) < 2;
}

std::string fetch_segment(const std::string& text, bool to_english) {
#ifdef CPPHTTPLIB_OPENSSL_SUPPORT
    httplib::SSLClient client("api.mymemory.translated.net", 443);
    client.enable_server_certificate_verification(true);
    if (std::filesystem::exists("/etc/ssl/certs/ca-certificates.crt")) {
        client.set_ca_cert_path("/etc/ssl/certs/ca-certificates.crt");
    }
    client.set_follow_location(false);
    client.set_connection_timeout(5);
    client.set_read_timeout(15);
    client.set_write_timeout(5);

    const httplib::Params params{
        {"q", text}, {"langpair", to_english ? "hi|en" : "en|hi"}, {"mt", "1"}
    };
    std::string body;
    const auto response = client.Get("/get", params, {}, [&](const char* data, size_t length) {
        if (length > 128 * 1024 - body.size()) return false;
        body.append(data, length);
        return true;
    });
    if (!response) throw std::runtime_error("Could not connect to the free translation service.");
    if (response->status == 429) throw TranslationQuotaExceeded("Free translation limit reached. Try again later.");
    const auto json = nlohmann::json::parse(body, nullptr, false);
    if (!json.is_object()) throw std::runtime_error("Invalid translation response.");
    const auto status = json.find("responseStatus");
    const bool success = status != json.end() && (*status == 200 || *status == "200");
    const auto details = json.find("responseDetails");
    const bool quota_warning = details != json.end() && details->is_string() &&
        details->get_ref<const std::string&>().find("ALL AVAILABLE FREE TRANSLATIONS") != std::string::npos;
    const bool limited = quota_warning || (status != json.end() && (*status == 429 || *status == "429")) ||
        (json.contains("quotaFinished") && json["quotaFinished"] == true);
    if (limited) throw TranslationQuotaExceeded("Free translation limit reached. Try again later.");
    if (response->status != 200 || !success) throw std::runtime_error("The free translation service could not translate this text.");
    const auto data = json.find("responseData");
    if (data == json.end() || !data->is_object()) throw std::runtime_error("Missing translation.");
    const auto result = data->find("translatedText");
    if (result == data->end() || !result->is_string() || result->get_ref<const std::string&>().empty())
        throw std::runtime_error("Missing translation.");
    auto best = result->get<std::string>();
    // Public translation memory can contain incorrect or partial results.
    // Prefer an equivalent source segment with the expected script when available.
    const auto matches = json.find("matches");
    if (matches != json.end() && matches->is_array()) {
        for (const auto& match : *matches) {
            if (!match.is_object()) continue;
            const auto source = match.find("segment");
            const auto translation = match.find("translation");
            const auto confidence = match.find("match");
            if (source == match.end() || !source->is_string() ||
                translation == match.end() || !translation->is_string() ||
                confidence == match.end() || !confidence->is_number() ||
                confidence->get<double>() < 0.9) continue;
            if (comparable(source->get<std::string>()) != comparable(text)) continue;
            const auto& candidate = translation->get_ref<const std::string&>();
            if (plausible(text, candidate, to_english) &&
                (!plausible(text, best, to_english) ||
                 (looks_incomplete(text, best) && !looks_incomplete(text, candidate)))) {
                best = candidate;
            }
        }
    }
    return best;
#else
    (void)text;
    (void)to_english;
    throw std::runtime_error("HTTPS translation requires OpenSSL support in the backend build.");
#endif
}

}  // namespace

std::string MyMemoryAdapter::translate(const std::string& text, bool to_english) {
    if (to_english && !contains_hindi(text))
        throw std::runtime_error("Could not read the Hindi text. Try another spelling.");
    std::string result;
    for (size_t start = 0; start < text.size();) {
        const auto end = segment_end(text, start);
        const auto segment = text.substr(start, end - start);
        if (!result.empty()) result += ' ';
        auto translated = fetch_segment(segment, to_english);
        // Retry a fragment with ordinary sentence punctuation if the memory
        // returned an unchanged or wrong-script result.
        if ((!plausible(segment, translated, to_english) || looks_incomplete(segment, translated)) &&
            segment.size() < segment_limit && !segment.empty() &&
            segment.back() != '.' && segment.back() != '!' && segment.back() != '?') {
            auto punctuated = fetch_segment(segment + (words(segment) == 1 ? "!" : "."), to_english);
            if (plausible(segment, punctuated, to_english) &&
                (!plausible(segment, translated, to_english) || !looks_incomplete(segment, punctuated))) {
                translated = std::move(punctuated);
            }
        }
        if (!plausible(segment, translated, to_english))
            throw std::runtime_error("The free service did not return a reliable translation. Try a fuller phrase.");
        result += translated;
        start = end;
    }
    return result;
}

std::string translate_text(const std::string& text, bool to_english) {
    static MyMemoryAdapter adapter;
    static TranslationProvider& provider = adapter;
    static std::unordered_map<std::string, std::string> cache;
    static std::mutex mutex;
    static std::chrono::steady_clock::time_point retry_after{};
    std::unique_lock<std::mutex> lock(mutex, std::try_to_lock);
    if (!lock) throw std::runtime_error("Translation is busy. Try again.");
    const auto key = std::string(to_english ? "hi-en:" : "en-hi:") + text;
    const auto found = cache.find(key);
    if (found != cache.end()) return found->second;
    if (std::chrono::steady_clock::now() < retry_after)
        throw TranslationQuotaExceeded("Free translation limit reached. Try again later.");
    try {
        auto translation = provider.translate(text, to_english);
        if (cache.size() >= cache_limit) cache.erase(cache.begin());
        cache.emplace(key, translation);
        return translation;
    } catch (const TranslationQuotaExceeded&) {
        retry_after = std::chrono::steady_clock::now() + std::chrono::minutes(15);
        throw;
    }
}

}  // namespace lingo
