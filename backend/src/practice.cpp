#include "lingo/practice.h"

#include <algorithm>
#include <string_view>
#include <utility>

namespace lingo {
namespace {

bool separator_at(std::string_view text) {
    if (text.empty()) return false;
    constexpr std::string_view ascii = " \t\r\n.,!?;:()[]{}\"'";
    return ascii.find(text.front()) != std::string_view::npos ||
           text.substr(0, 3) == u8"।" || text.substr(0, 3) == u8"॥" ||
           text.substr(0, 3) == u8"“" || text.substr(0, 3) == u8"”";
}

std::string_view trim(std::string_view text) {
    constexpr std::string_view spaces = " \t\r\n";
    auto first = text.find_first_not_of(spaces);
    if (first == std::string_view::npos) return {};
    return text.substr(first, text.find_last_not_of(spaces) - first + 1);
}

std::string sentence_tokens(std::string_view text) {
    std::string result;
    bool pending_space = false;
    for (std::size_t i = 0; i < text.size();) {
        auto end = i + 1;
        while (end < text.size() && (static_cast<unsigned char>(text[end]) & 0xC0) == 0x80) ++end;
        const auto letter = text.substr(i, end - i);
        if (separator_at(letter)) {
            pending_space = !result.empty();
        } else {
            if (pending_space) result.push_back(' ');
            result.append(letter);
            pending_space = false;
        }
        i = end;
    }
    return result;
}

}  // namespace

std::optional<std::string> blank_example(const std::string& sentence, const std::string& word) {
    if (word.empty()) return std::nullopt;
    const auto position = sentence.find(word);
    if (position == std::string::npos || sentence.find(word, position + word.size()) != std::string::npos) {
        return std::nullopt;
    }

    const auto after = position + word.size();
    auto previous = position;
    if (previous > 0) {
        do {
            --previous;
        } while (previous > 0 && (static_cast<unsigned char>(sentence[previous]) & 0xC0) == 0x80);
    }

    const std::string_view text(sentence);
    if ((position > 0 && !separator_at(text.substr(previous, position - previous))) ||
        (after < text.size() && !separator_at(text.substr(after)))) {
        return std::nullopt;
    }
    auto result = sentence;
    return result.replace(position, word.size(), "____");
}

bool matches_spoken_word(const std::string& transcript, const std::string& word) {
    auto text = trim(transcript);
    while (!text.empty()) {
        auto last = text.size() - 1;
        while (last > 0 && (static_cast<unsigned char>(text[last]) & 0xC0) == 0x80) --last;
        if (!separator_at(text.substr(last))) break;
        text = trim(text.substr(0, last));
    }
    return !word.empty() && text == word;
}

bool passes_word_pronunciation(const std::string& transcript, const std::string& word, float confidence) {
    return confidence > 0.90f && matches_spoken_word(transcript, word);
}

bool matches_spoken_sentence(const std::string& transcript, const std::string& sentence) {
    const auto expected = sentence_tokens(sentence);
    return !expected.empty() && sentence_tokens(transcript) == expected;
}

PracticeDeck::PracticeDeck(std::vector<PracticeWord> words) {
    for (auto& word : words) {
        if (index_.emplace(word.hindi, words_.size()).second) {
            words_.push_back(std::move(word));
        }
    }
}

const PracticeWord* PracticeDeck::next(const History& history, std::mt19937& rng) const {
    std::vector<const PracticeWord*> available;
    std::vector<const PracticeWord*> short_examples;
    for (const auto& word : words_) {
        const auto progress = history.find(word.hindi);
        if (progress == history.end() || !progress->second.completed) {
            available.push_back(&word);
            // Prioritize short practice prompts while keeping longer ones
            // available once the shorter pool has been completed.
            if (std::count(word.sentence.begin(), word.sentence.end(), ' ') <= 7 &&
                word.sentence.size() <= 180) short_examples.push_back(&word);
        }
    }
    if (!short_examples.empty())
        return short_examples[std::uniform_int_distribution<std::size_t>(0, short_examples.size() - 1)(rng)];
    if (available.empty()) return nullptr;
    return available[std::uniform_int_distribution<std::size_t>(0, available.size() - 1)(rng)];
}

std::vector<const PracticeWord*> PracticeDeck::review(const std::string& current, const History& history) const {
    const auto target = index_.find(current);
    if (target == index_.end()) return {};

    struct Candidate {
        const PracticeWord* word;
        std::uint64_t mistakes;
    };
    std::vector<Candidate> candidates;
    for (const auto& [id, progress] : history) {
        const auto found = index_.find(id);
        if (id != current && progress.completed && progress.mistakes > 0 && found != index_.end()) {
            candidates.push_back({&words_[found->second], progress.mistakes});
        }
    }
    const auto count = std::min<std::size_t>(2, candidates.size());
    std::partial_sort(candidates.begin(), candidates.begin() + count, candidates.end(),
        [](const Candidate& left, const Candidate& right) {
            if (left.mistakes != right.mistakes) return left.mistakes > right.mistakes;
            return left.word->hindi < right.word->hindi;
        });

    std::vector<const PracticeWord*> result{&words_[target->second]};
    for (std::size_t i = 0; i < count; ++i) result.push_back(candidates[i].word);
    return result;
}

}  // namespace lingo
