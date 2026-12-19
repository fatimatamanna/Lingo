
#include "PronunciationEvaluator.h"
#include <algorithm>
#include <cmath>
#include <codecvt>
#include <locale>
#include <vector>
#include <stdexcept>
#include <string_view>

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
int PronunciationEvaluator::wordPassScore(const std::string& expected) {
    const auto text = normalize(expected);
    const auto length = std::count_if(text.begin(), text.end(), [](char32_t ch) { return ch != U' '; });
    if (length <= 4) return 75;
    if (length <= 6) return 70;
    if (length <= 9) return 65;
    return 60;
}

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

EvaluationResult PronunciationEvaluator::evaluateRomanized(
    const std::string& expected, const std::string& recognized) const {
    auto result = evaluate(expected, recognized);
    auto first = normalize(expected);
    auto second = normalize(recognized);
    const auto romanWord = [](const std::u32string& text) {
        return !text.empty() && std::all_of(text.begin(), text.end(), [](char32_t ch) {
            return ch >= U'a' && ch <= U'z';
        });
    };
    if (!romanWord(first) || !romanWord(second) || result.matched) return result;

    // Roman Hindi has variable vowel spelling. Keep the consonants intact.
    const auto vowel = [](char32_t ch) { return std::u32string_view(U"aeiou").find(ch) != std::u32string_view::npos; };
    const auto compactVowels = [&](std::u32string text) {
        std::u32string compact;
        for (char32_t ch : text) {
            if (compact.empty() || !vowel(ch) || compact.back() != ch) compact += ch;
        }
        return compact;
    };
    first = compactVowels(first);
    second = compactVowels(second);

    // Final ey/eya/ea can represent the same Roman Hindi vowel and glide.
    const auto ending = [](const std::u32string& text) -> std::size_t {
        if (text.size() < 5) return 0;
        if (text.compare(text.size() - 3, 3, U"eya") == 0) return 3;
        if (text.compare(text.size() - 2, 2, U"ey") == 0 || text.compare(text.size() - 2, 2, U"ea") == 0) return 2;
        return 0;
    };
    const auto firstEnding = ending(first), secondEnding = ending(second);
    if (firstEnding && secondEnding) {
        first.replace(first.size() - firstEnding, firstEnding, U"e");
        second.replace(second.size() - secondEnding, secondEnding, U"e");
    }

    // Hindi transliterations sometimes include the final inherent 'a'.
    // Restrict this allowance to longer words to avoid confusing short words.
    if (first.size() >= 5 && second.size() >= 5) {
        if (first.back() == U'a' && !vowel(second.back()) && !vowel(first[first.size() - 2])) first.pop_back();
        else if (second.back() == U'a' && !vowel(first.back()) && !vowel(second[second.size() - 2])) second.pop_back();
    }

    // Use half-cost for the commonly confused u/o spelling of a longer
    // Roman Hindi word. Other substitutions retain their full cost.
    const bool longerWord = first.size() >= 5 && second.size() >= 5;
    std::vector<int> previous(second.size() + 1), current(second.size() + 1);
    for (std::size_t j = 0; j <= second.size(); ++j) previous[j] = static_cast<int>(2 * j);
    for (std::size_t i = 1; i <= first.size(); ++i) {
        current[0] = static_cast<int>(2 * i);
        for (std::size_t j = 1; j <= second.size(); ++j) {
            const auto a = first[i - 1], b = second[j - 1];
            const bool roundedVowel = longerWord && ((a == U'u' && b == U'o') || (a == U'o' && b == U'u'));
            const int cost = a == b ? 0 : roundedVowel ? 1 : 2;
            current[j] = std::min({previous[j] + 2, current[j - 1] + 2, previous[j - 1] + cost});
        }
        previous.swap(current);
    }
    const double score = std::round(100.0 * (1.0 - previous.back() / (2.0 * std::max(first.size(), second.size()))));
    if (score > result.score) {
        result.score = score;
        result.feedback = score >= wordPassScore(expected) ? "The Roman Hindi transcription is a good match." : "The Roman Hindi transcription differs. Try another recording.";
    }
    return result;
}
