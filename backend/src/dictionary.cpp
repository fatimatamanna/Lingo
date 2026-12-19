#include "lingo/dictionary.h"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <filesystem>
#include <fstream>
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

// A spelling or inflection reference is useful metadata, but is not a definition.
std::optional<std::string> definition_reference(std::string_view definition) {
    const auto normalized = key(definition);
    const auto marker = normalized.find(" of ");
    if (marker == std::string::npos) return std::nullopt;
    const auto prefix = normalized.substr(0, marker);
    const bool spelling_reference = prefix == "form" || prefix == "variant" || prefix == "synonym" ||
        prefix == "nuqtaless form" || prefix == "alternative form" || prefix == "alternative spelling" ||
        prefix == "variant spelling" || prefix == "misspelling" || prefix == "pronunciation variant";
    const auto start = normalized.find_first_not_of(' ', marker + 4);
    if (start == std::string::npos) return spelling_reference ? std::optional<std::string>{""} : std::nullopt;
    // Grammatical references don't establish the translated meaning of that
    // particular inflection. Leave them out of the vocabulary deck.
    const bool hindi_target = normalized.size() >= start + 3 && static_cast<unsigned char>(normalized[start]) == 0xe0 &&
        (static_cast<unsigned char>(normalized[start + 1]) == 0xa4 || static_cast<unsigned char>(normalized[start + 1]) == 0xa5);
    if (!spelling_reference) {
        const auto grammar = {"inflection", "plural", "singular", "indicative", "subjunctive", "imperative", "participle",
                              "feminine", "masculine", "conjunctive", "combining", "dative", "genitive", "abbreviation", "initialism"};
        if (hindi_target && std::any_of(grammar.begin(), grammar.end(), [&](const char* label) { return prefix.find(label) != std::string::npos; }))
            return std::string{};
        return std::nullopt;
    }
    const auto end = normalized.find_first_of(" (,;:\r\n", start);
    return normalized.substr(start, end - start);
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
    std::unordered_map<std::string, PracticeWord> legacy_sentences;
    std::unordered_map<std::string, std::string> to_english, to_hindi;
    std::unordered_map<std::string, std::string> roman_to_hindi;
};

Dictionary::Dictionary(const std::string& dataset_path) : data_(std::make_unique<Data>()) {
    const std::filesystem::path path(dataset_path.empty() ? "data/hinglish_dictionary_v1_safe.json" : dataset_path);
    std::ifstream file(path);
    if (!file && dataset_path.empty()) file.open(std::filesystem::path("..") / path);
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
    const auto& records = document.at("dictionary");
    std::unordered_map<std::string, std::string> definitions;
    for (const auto& value : records) {
        auto english = text(value, "definition_en");
        if (!english.empty() && !definition_reference(english))
            definitions.emplace(key(text(value, "word_hindi")), std::move(english));
    }
    std::vector<PracticeWord> deck_words;
    for (const auto& value : records) {
        PracticeWord word{text(value, "word_hindi"), text(value, "word_hinglish_roman"), text(value, "definition_en"), {}, {}};
        if (word.hindi.empty() || word.romanized.empty()) continue;
        const bool had_english = !word.english.empty();
        if (const auto reference = definition_reference(word.english)) {
            const auto found = definitions.find(*reference);
            word.english = found == definitions.end() ? "" : found->second;
        }
        DictionaryEntry entry{word, {}, text(value, "definition_hi"), text(value, "definition_hinglish")};
        for (auto& raw : examples(value)) {
            auto [sentence, meaning] = example_pair(std::move(raw));
            if (sentence.empty()) continue;
            if (entry.example.empty() || (!meaning.empty() && entry.word.sentence_meaning.empty())) {
                entry.example = sentence;
                entry.word.sentence_meaning = meaning;
            }
            if (auto blank = blank_example(sentence, word.hindi)) {
                if (word.sentence.empty() || blank->size() < word.sentence.size() ||
                    (blank->size() == word.sentence.size() && !meaning.empty() && word.sentence_meaning.empty())) {
                    word.sentence = std::move(*blank);
                    word.sentence_meaning = meaning;
                }
            }
        }

        const auto hindi = key(word.hindi);
        const auto roman = key(word.romanized);
        const auto english = key(word.english);
        data_->roman_to_hindi.emplace(roman, word.hindi);
        if (!english.empty()) {
            data_->to_english.emplace(hindi, word.english);
            data_->to_english.emplace(roman, word.english);
            data_->to_hindi.emplace(english, word.hindi);
            if (!word.sentence.empty()) deck_words.push_back(word);
        }
        // Entries filtered from future random draws may still be completed
        // in older accounts. Keep their usable sentence examples available.
        else if (had_english && !word.sentence.empty()) {
            data_->legacy_sentences.emplace(word.hindi, word);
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

const PracticeWord* Dictionary::sentence_word(const std::string& id) const {
    const auto exercise = data_->deck.review(id, {});
    if (!exercise.empty()) return exercise.front();
    const auto found = data_->legacy_sentences.find(id);
    return found == data_->legacy_sentences.end() ? nullptr : &found->second;
}

std::string Dictionary::hindi_script(std::string_view input) const {
    // Popular Roman spellings of grammatical words often differ from the
    // dictionary's transliterations (and may collide with unrelated nouns).
    static const std::unordered_map<std::string, std::string> common{
        {"main", u8"मैं"}, {"mai", u8"मैं"}, {"mein", u8"में"}, {"me", u8"में"},
        {"hu", u8"हूँ"}, {"hun", u8"हूँ"}, {"hoon", u8"हूँ"}, {"hum", u8"हम"}, {"ham", u8"हम"},
        {"hai", u8"है"}, {"hain", u8"हैं"}, {"ho", u8"हो"}, {"tha", u8"था"}, {"thi", u8"थी"}, {"the", u8"थे"},
        {"tum", u8"तुम"}, {"aap", u8"आप"}, {"mujhe", u8"मुझे"}, {"mujhko", u8"मुझको"},
        {"mera", u8"मेरा"}, {"meri", u8"मेरी"}, {"mere", u8"मेरे"}, {"tera", u8"तेरा"},
        {"aaj", u8"आज"}, {"kal", u8"कल"}, {"ab", u8"अब"}, {"khush", u8"खुश"},
        {"bahut", u8"बहुत"}, {"bohot", u8"बहुत"}, {"bhot", u8"बहुत"},
        {"nahi", u8"नहीं"}, {"nahin", u8"नहीं"}, {"nhi", u8"नहीं"}, {"haan", u8"हाँ"},
        {"kya", u8"क्या"}, {"kyun", u8"क्यों"}, {"kyu", u8"क्यों"}, {"kaise", u8"कैसे"},
        {"kaisa", u8"कैसा"}, {"kaisi", u8"कैसी"}, {"kahan", u8"कहाँ"}, {"kab", u8"कब"},
        {"aur", u8"और"}, {"bhi", u8"भी"}, {"se", u8"से"}, {"ko", u8"को"},
        {"ka", u8"का"}, {"ki", u8"की"}, {"ke", u8"के"}, {"par", u8"पर"}, {"pe", u8"पे"},
        {"gaya", u8"गया"}, {"gayi", u8"गई"}, {"gaye", u8"गए"}, {"raha", u8"रहा"},
        {"rahi", u8"रही"}, {"rahe", u8"रहे"}, {"ban", u8"बन"}, {"kar", u8"कर"},
        {"karo", u8"करो"}, {"karna", u8"करना"}, {"chahiye", u8"चाहिए"},
        {"farz", u8"फ़र्ज़"}, {"paani", u8"पानी"}, {"pani", u8"पानी"}, {"kitab", u8"किताब"}
    };
    const auto letter = [](unsigned char ch) { return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z'); };
    std::string result;
    for (std::size_t i = 0; i < input.size();) {
        if (!letter(input[i])) { result.push_back(input[i++]); continue; }
        auto end = i + 1;
        while (end < input.size() && letter(input[end])) ++end;
        const auto token = key(input.substr(i, end - i));
        const auto alias = common.find(token);
        const auto dictionary_word = data_->roman_to_hindi.find(token);
        if (alias != common.end()) result += alias->second;
        else if (dictionary_word != data_->roman_to_hindi.end()) result += dictionary_word->second;
        else result.append(input.substr(i, end - i)); // Preserve code-switched English words.
        i = end;
    }
    return result;
}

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

}  // namespace lingo
