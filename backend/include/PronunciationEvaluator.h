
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
