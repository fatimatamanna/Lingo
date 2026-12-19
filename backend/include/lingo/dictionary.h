#pragma once

#include "lingo/practice.h"
#include <memory>
#include <string_view>

namespace lingo {

struct DictionaryEntry {
    PracticeWord word;
    std::string example;
    std::string definition_hi;
    std::string definition_hinglish;
};

struct DictionaryMatches {
    std::vector<const DictionaryEntry*> words;
    bool suggested = false;
};

class Dictionary {
public:
    explicit Dictionary(const std::string& dataset_path = {});
    ~Dictionary();
    const PracticeDeck& deck() const;
    const PracticeWord* sentence_word(const std::string& id) const;
    DictionaryMatches search(std::string_view query, std::string_view mode = "all") const;
    std::optional<std::string> translate_exact(std::string_view query, bool to_english) const;
    std::string hindi_script(std::string_view input) const;

private:
    struct Data;
    std::unique_ptr<Data> data_;
};

const Dictionary& dictionary();

}  // namespace lingo
