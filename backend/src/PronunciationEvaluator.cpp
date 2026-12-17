
#include "PronunciationEvaluator.h"
#include <algorithm>
#include <cmath>
#include <codecvt>
#include <locale>
#include <vector>
#include <stdexcept>

// Clean the text before comparing the words
std::u32string PronunciationEvaluator::normalize(
    const std::string& text
) {
    std::wstring_convert<
        std::codecvt_utf8<char32_t>, char32_t
    > converter;

    std::u32string unicode = converter.from_bytes(text);
    std::u32string result;

    for (char32_t ch : unicode) {

        // Ignore punctuation
        if (ch == U'.' || ch == U',' ||
            ch == U'!' || ch == U'?' ||
            ch == U'।' || ch == U'॥') {
            continue;
        }

        // Convert uppercase English letters to lowercase
        if (ch >= U'A' && ch <= U'Z') {
            ch += U'a' - U'A';
        }

        // Remove unnecessary spaces
        if (ch == U' ' || ch == U'\n' ||
            ch == U'\t' || ch == U'\r') {

            if (!result.empty() &&
                result.back() != U' ') {
                result += U' ';
            }

        } else {
            result += ch;
        }
    }

    if (!result.empty() &&
        result.back() == U' ') {
        result.pop_back();
    }

    return result;
}

// Calculate the minimum edits between two words
int PronunciationEvaluator::levenshteinDistance(
    const std::u32string& first,
    const std::u32string& second
) {
    int m = static_cast<int>(first.size());
    int n = static_cast<int>(second.size());

    std::vector<std::vector<int>> dp(
        m + 1, std::vector<int>(n + 1, 0)
    );

    for (int i = 0; i <= m; i++) {
        dp[i][0] = i;
    }

    for (int j = 0; j <= n; j++) {
        dp[0][j] = j;
    }

    for (int i = 1; i <= m; i++) {
        for (int j = 1; j <= n; j++) {

            int cost = 
                first[i - 1] == second[j - 1]
                ? 0 : 1;

            dp[i][j] = std::min({
                dp[i - 1][j] + 1,
                dp[i][j - 1] + 1,
                dp[i - 1][j - 1] + cost
            });
        }
    }

    return dp[m][n];
}

// Evaluate the recognized word and generate feedback
EvaluationResult PronunciationEvaluator::evaluate(
    const std::string& expected,
    const std::string& recognized
) const {

    std::u32string first = normalize(expected);
    std::u32string second = normalize(recognized);

    if (first.empty()) {
        throw std::invalid_argument(
            "Expected word cannot be empty."
        );
    }

    EvaluationResult result{};

    result.expected = expected;
    result.recognized = recognized;

    result.editDistance =
        levenshteinDistance(first, second);

    if (second.empty()) {
        result.score = 0;
        result.matched = false;
        result.feedback =
            "No speech recognized. Please try again.";

        return result;
    }

    double maxLength = static_cast<double>(
        std::max(first.size(), second.size())
    );

    result.score = std::round(
        (1.0 - result.editDistance / maxLength)
        * 100.0
    );

    result.matched = (first == second);

    if (result.matched) {
        result.feedback =
            "Great job! The correct word was recognized.";
    } else if (result.score >= 70) {
        result.feedback =
            "Almost there! Listen to the word and try again.";
    } else {
        result.feedback =
            "A different word was recognized. Try again.";
    }

    return result;
}
