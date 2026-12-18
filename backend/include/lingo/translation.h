#pragma once

#include <string>
#include <stdexcept>

namespace lingo {

class TranslationQuotaExceeded : public std::runtime_error {
public:
    using std::runtime_error::runtime_error;
};

class TranslationProvider {
public:
    virtual ~TranslationProvider() = default;
    virtual std::string translate(const std::string& text, bool to_english) = 0;
};

// Adapts the anonymous MyMemory REST API to Lingo's translation interface.
class MyMemoryAdapter final : public TranslationProvider {
public:
    std::string translate(const std::string& text, bool to_english) override;
};

std::string translate_text(const std::string& text, bool to_english);

}  // namespace lingo
