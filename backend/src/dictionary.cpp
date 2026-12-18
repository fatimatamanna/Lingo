#include "lingo/dictionary.h"

#include <httplib.h>
#include <nlohmann/json.hpp>

#include <algorithm>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <stdexcept>

namespace lingo {
namespace {

using Json = nlohmann::json;

std::string text(const Json& entry, const char* key) {
    const auto it = entry.find(key);
    if (it == entry.end() || !it->is_string()) return {};
    auto value = it->get<std::string>();
    const auto first = value.find_first_not_of(" \r\n\t");
    return first == std::string::npos ? "" : value.substr(first, value.find_last_not_of(" \r\n\t") - first + 1);
}

std::string key(std::string_view value) {
    std::string result;
    bool space = false;
    for (unsigned char c : value) {
        if (c == ' ' || c == '\n' || c == '\r' || c == '\t') {
            space = !result.empty();
            continue;
        }
        if (space) result.push_back(' ');
        space = false;
        result.push_back(c >= 'A' && c <= 'Z' ? c + ('a' - 'A') : c);
    }
    return result;
}

std::pair<std::string, std::string> example_pair(std::string sentence) {
    // HinglishKosh appends some English translations in parentheses.
    const auto start = sentence.find(" (");
    if (start != std::string::npos && sentence.back() == ')' && start + 3 < sentence.size()) {
        auto meaning = sentence.substr(start + 2, sentence.size() - start - 3);
        const auto first = static_cast<unsigned char>(meaning.front());
        if ((first >= 'A' && first <= 'Z') || (first >= 'a' && first <= 'z')) {
            sentence.resize(start);
            return {std::move(sentence), std::move(meaning)};
        }
    }
    return {std::move(sentence), {}};
}

std::vector<std::string> examples(const Json& entry) {
    std::vector<std::string> result{text(entry, "example_sentence")};
    const auto values = entry.find("all_examples");
    if (values != entry.end() && values->is_array()) {
        for (const auto& value : *values) {
            if (value.is_string()) result.push_back(value.get<std::string>());
        }
    }
    return result;
}

std::u32string codepoints(std::string_view value) {
    std::u32string output;
    for (unsigned char c : value) {
        if ((c & 0xC0) == 0x80 && !output.empty()) output.back() = (output.back() << 6) | (c & 0x3F);
        else if (c < 0x80) output.push_back(c);
        else output.push_back(c & (c < 0xE0 ? 0x1F : c < 0xF0 ? 0x0F : 0x07));
    }
    return output;
}

int distance(const std::u32string& left, const std::u32string& right) {
    const auto difference = static_cast<int>(left.size()) - static_cast<int>(right.size());
    if (difference > 2 || difference < -2) return 3;
    std::vector<int> row(right.size() + 1);
    for (std::size_t j = 0; j < row.size(); ++j) row[j] = static_cast<int>(j);
    for (std::size_t i = 0; i < left.size(); ++i) {
        int diagonal = row[0]++;
        int minimum = row[0];
        for (std::size_t j = 0; j < right.size(); ++j) {
            const int previous = row[j + 1];
            row[j + 1] = std::min({row[j] + 1, previous + 1, diagonal + (left[i] != right[j])});
            diagonal = previous;
            minimum = std::min(minimum, row[j + 1]);
        }
        if (minimum > 2) return 3;
    }
    return row.back();
}

std::u32string collapse_repeats(std::u32string value) {
    value.erase(std::unique(value.begin(), value.end()), value.end());
    return value;
}

}  // namespace

struct Dictionary::Data {
    struct SearchEntry {
        DictionaryEntry entry;
        std::string hindi, romanized, english;
        std::u32string hindi_letters, roman_letters, english_letters;
    };
    std::vector<SearchEntry> entries;
    PracticeDeck deck{std::vector<PracticeWord>{}};
    std::unordered_map<std::string, std::string> to_english, to_hindi;
};

Dictionary::Dictionary() : data_(std::make_unique<Data>()) {
    const std::filesystem::path path("data/hinglish_dictionary_v1_safe.json");
    std::ifstream file(path);
    if (!file) file.open(std::filesystem::path("..") / path);
    if (!file) throw std::runtime_error("Could not open the HinglishKosh dictionary.");

    // Prefer short learner-friendly equivalents over full dictionary definitions.
    const std::pair<const char*, const char*> basics[] = {
        {"hello", "नमस्ते"}, {"water", "पानी"}, {"thank you", "धन्यवाद"},
        {"good morning", "सुप्रभात"}, {"good night", "शुभ रात्रि"},
        {"how are you", "आप कैसे हैं"}, {"i am fine", "मैं ठीक हूँ"},
        {"what is your name", "आपका नाम क्या है"}, {"i love you", "मैं तुमसे प्यार करता हूँ"},
        {"i need water", "मुझे पानी चाहिए"}, {"yes", "हाँ"}, {"no", "नहीं"},
        {"book", "किताब"}, {"house", "घर"}, {"food", "खाना"}, {"milk", "दूध"}
    };
    for (const auto& [english, hindi] : basics) {
        data_->to_english.emplace(hindi, english);
        data_->to_hindi.emplace(english, hindi);
    }
    const auto document = Json::parse(file);
    std::vector<PracticeWord> deck_words;
    for (const auto& value : document.at("dictionary")) {
        PracticeWord word{text(value, "word_hindi"), text(value, "word_hinglish_roman"), text(value, "definition_en"), {}, {}};
        if (word.hindi.empty() || word.romanized.empty()) continue;
        DictionaryEntry entry{word, {}};
        for (auto& raw : examples(value)) {
            auto [sentence, meaning] = example_pair(std::move(raw));
            if (sentence.empty()) continue;
            if (entry.example.empty() || (!meaning.empty() && entry.word.sentence_meaning.empty())) {
                entry.example = sentence;
                entry.word.sentence_meaning = meaning;
            }
            if (auto blank = blank_example(sentence, word.hindi)) {
                if (word.sentence.empty() || (!meaning.empty() && word.sentence_meaning.empty())) {
                    word.sentence = std::move(*blank);
                    word.sentence_meaning = meaning;
                }
            }
        }

        const auto hindi = key(word.hindi);
        const auto roman = key(word.romanized);
        const auto english = key(word.english);
        if (!english.empty()) {
            data_->to_english.emplace(hindi, word.english);
            data_->to_english.emplace(roman, word.english);
            data_->to_hindi.emplace(english, word.hindi);
            if (!word.sentence.empty()) deck_words.push_back(word);
        }
        if (!entry.word.sentence_meaning.empty()) {
            data_->to_english.emplace(key(entry.example), entry.word.sentence_meaning);
            data_->to_hindi.emplace(key(entry.word.sentence_meaning), entry.example);
        }
        data_->entries.push_back({std::move(entry), hindi, roman, english,
                                   codepoints(hindi), codepoints(roman), codepoints(english)});
    }
    data_->deck = PracticeDeck(std::move(deck_words));
}

Dictionary::~Dictionary() = default;

const PracticeDeck& Dictionary::deck() const { return data_->deck; }

DictionaryMatches Dictionary::search(std::string_view query, std::string_view mode) const {
    const auto needle = key(query);
    if (needle.empty()) return {};
    const auto letters = codepoints(needle);
    struct Match { int rank; const DictionaryEntry* entry; };
    std::vector<Match> matches;
    for (const auto& value : data_->entries) {
        int rank = 10;
        for (const auto* field : {&value.hindi, &value.romanized, &value.english}) {
            if ((mode == "english" && field != &value.english) ||
                (mode == "romanized" && field != &value.romanized) ||
                (mode == "hindi" && field != &value.hindi) || field->empty()) continue;
            if (*field == needle) rank = 0;
            else if (field->compare(0, needle.size(), needle) == 0) rank = std::min(rank, 1);
            else if (field->find(needle) != std::string::npos) rank = std::min(rank, 2);
        }
        if (rank < 3) matches.push_back({rank, &value.entry});
    }
    const bool suggested = matches.empty();
    if (suggested && letters.size() >= 3 && letters.size() <= 32) {
        const bool hindi = std::any_of(letters.begin(), letters.end(), [](char32_t c) { return c >= 0x900 && c <= 0x97F; });
        const auto compact = collapse_repeats(letters);
        for (const auto& value : data_->entries) {
            if (mode == "english" && value.english.empty()) continue;
            const auto difference = mode == "english" ? distance(letters, value.english_letters)
                : mode == "romanized" ? distance(letters, value.roman_letters)
                : (mode == "hindi" || hindi) ? distance(letters, value.hindi_letters)
                : std::min(distance(letters, value.roman_letters), distance(letters, value.english_letters));
            if (difference > (letters.size() <= 4 ? 1 : 2)) continue;
            const bool same_roman_letters = (mode == "all" || mode == "romanized") && !hindi && compact != letters &&
                compact == collapse_repeats(value.roman_letters);
            matches.push_back({same_roman_letters ? difference : 3 + difference, &value.entry});
        }
    }

    std::stable_sort(matches.begin(), matches.end(), [](const Match& a, const Match& b) {
        return a.rank < b.rank;
    });
    DictionaryMatches result{{}, suggested};
    for (const auto& match : matches) {
        if (std::any_of(result.words.begin(), result.words.end(), [&](const auto* entry) {
            return entry->word.hindi == match.entry->word.hindi;
        })) continue;
        result.words.push_back(match.entry);
        if (result.words.size() == 8) break;
    }
    return result;
}

std::optional<std::string> Dictionary::translate_exact(std::string_view text, bool to_english) const {
    const auto& translations = to_english ? data_->to_english : data_->to_hindi;
    auto lookup = key(text);
    auto it = translations.find(lookup);
    if (it == translations.end()) {
        while (!lookup.empty() && std::string_view(".!?").find(lookup.back()) != std::string_view::npos)
            lookup.pop_back();
        if (lookup.size() >= 3 && lookup.compare(lookup.size() - 3, 3, "।") == 0)
            lookup.resize(lookup.size() - 3);
        it = translations.find(key(lookup));
    }
    if (it == translations.end()) return std::nullopt;
    return it->second;
}

const Dictionary& dictionary() {
    static const Dictionary catalog;
    return catalog;
}

std::optional<std::string> translate_text(const std::string& text, bool to_english) {
    static std::mutex mutex;
    std::unique_lock<std::mutex> lock(mutex, std::try_to_lock);
    if (!lock) return std::nullopt;

    // Only the local LibreTranslate instance is reachable through this adapter.
    httplib::Client client("127.0.0.1", 5000);
    client.set_connection_timeout(1);
    client.set_read_timeout(15);
    client.set_follow_location(false);
    const Json body{{"q", text}, {"source", to_english ? "hi" : "en"},
                    {"target", to_english ? "en" : "hi"}, {"format", "text"}};
    std::string output;
    httplib::Request request;
    request.method = "POST";
    request.path = "/translate";
    request.body = body.dump();
    request.set_header("Content-Type", "application/json");
    request.content_receiver = [&](const char* data, std::size_t size, std::uint64_t, std::uint64_t) {
        if (size > 32768 - output.size()) return false;
        output.append(data, size);
        return true;
    };
    const auto response = client.send(request);
    if (!response || response->status != 200) return std::nullopt;
    const auto parsed = Json::parse(output, nullptr, false);
    const auto result = parsed.find("translatedText");
    if (result == parsed.end() || !result->is_string()) return std::nullopt;
    return result->get<std::string>();
}

}  // namespace lingo
