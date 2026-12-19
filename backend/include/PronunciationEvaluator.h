
#ifndef PRONUNCIATION_EVALUATOR_H
#define PRONUNCIATION_EVALUATOR_H

#include <string>

struct EvaluationResult {
    std::string expected;
    std::string recognized;
    int editDistance;
    double score;
    bool matched;
    std::string feedback;
};

class PronunciationEvaluator {
public:
    EvaluationResult evaluate(
        const std::string& expected,
        const std::string& recognized
    ) const;

    // Compare a Roman Hindi spelling with a Roman-script transcription.
    EvaluationResult evaluateRomanized(const std::string& expected,
                                       const std::string& recognized) const;

    static int wordPassScore(const std::string& expected);
    static constexpr int sentencePassScore = 85;

private:
    static std::u32string normalize(
        const std::string& text
    );

    static int levenshteinDistance(
        const std::u32string& first,
        const std::u32string& second
    );
};

#endif
