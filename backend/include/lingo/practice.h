#pragma once

#include <cstdint>
#include <optional>
#include <random>
#include <string>
#include <unordered_map>
#include <vector>

namespace lingo {

struct PracticeWord {
    std::string hindi;
    std::string romanized;
    std::string english;
    std::string sentence;
    std::string sentence_meaning;
};

struct WordProgress {
    bool completed = false;
    std::uint64_t mistakes = 0;
};

class PracticeDeck {
public:
    using History = std::unordered_map<std::string, WordProgress>;

    explicit PracticeDeck(std::vector<PracticeWord> words);
    const PracticeWord* next(const History& history, std::mt19937& rng) const;
    std::vector<const PracticeWord*> review(const std::string& current, const History& history) const;

private:
    std::vector<PracticeWord> words_;
    std::unordered_map<std::string, std::size_t> index_;
};

std::optional<std::string> blank_example(const std::string& sentence, const std::string& word);
bool matches_spoken_word(const std::string& transcript, const std::string& word);
bool passes_word_pronunciation(const std::string& transcript, const std::string& word, float confidence);
bool matches_spoken_sentence(const std::string& transcript, const std::string& sentence);

}  // namespace lingo
