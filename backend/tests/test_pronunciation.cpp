
#include <gtest/gtest.h>
#include "PronunciationEvaluator.h"
#include <stdexcept>

// Test correctly recognized Hindi word
TEST(PronunciationTest, ExactMatch) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "पानी");

    EXPECT_EQ(result.score, 100);
    EXPECT_TRUE(result.matched);
    EXPECT_EQ(result.editDistance, 0);
}

// Test a word with a missing character
TEST(PronunciationTest, CloseMatch) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "पनी");

    EXPECT_EQ(result.score, 75);
    EXPECT_FALSE(result.matched);
    EXPECT_EQ(result.editDistance, 1);
}

// Test a completely different word
TEST(PronunciationTest, DifferentWord) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "घर");

    EXPECT_EQ(result.score, 0);
    EXPECT_FALSE(result.matched);
}

// Test punctuation handling
TEST(PronunciationTest, IgnorePunctuation) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("नमस्ते", "नमस्ते।");

    EXPECT_EQ(result.score, 100);
    EXPECT_TRUE(result.matched);
}

// Test extra spaces
TEST(PronunciationTest, IgnoreWhitespace) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "  पानी  ");

    EXPECT_EQ(result.score, 100);
    EXPECT_TRUE(result.matched);
}

// Test when no speech is recognized
TEST(PronunciationTest, EmptyResponse) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "");

    EXPECT_EQ(result.score, 0);
    EXPECT_FALSE(result.matched);
}

// Test invalid expected word
TEST(PronunciationTest, EmptyExpectedWord) {
    PronunciationEvaluator evaluator;

    EXPECT_THROW(
        evaluator.evaluate("", "पानी"),
        std::invalid_argument
    );
}

// Test extra spaces between words
TEST(PronunciationTest, MultipleSpaces) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate(
        "आप कैसे हैं",
        "आप   कैसे हैं"
    );

    EXPECT_EQ(result.score, 100);
    EXPECT_TRUE(result.matched);
}

// Test English capitalization
TEST(PronunciationTest, CaseInsensitive) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("Hello", "HELLO");

    EXPECT_EQ(result.score, 100);
    EXPECT_TRUE(result.matched);
}

// Test input containing only punctuation
TEST(PronunciationTest, PunctuationOnly) {
    PronunciationEvaluator evaluator;

    auto result = evaluator.evaluate("पानी", "!!!");

    EXPECT_EQ(result.score, 0);
    EXPECT_FALSE(result.matched);
}

TEST(PronunciationTest, RomanHindiSpellingVariantsCanPass) {
    PronunciationEvaluator evaluator;
    EXPECT_GE(evaluator.evaluateRomanized("anumey", "Anomeya").score, PronunciationEvaluator::wordPassScore(u8"अनुमेय"));
    EXPECT_GE(evaluator.evaluateRomanized("anumey", "Anomea").score, PronunciationEvaluator::wordPassScore(u8"अनुमेय"));
    EXPECT_EQ(evaluator.evaluateRomanized("paani", "pani").score, 100);
    EXPECT_LT(evaluator.evaluateRomanized("kal", "kul").score, PronunciationEvaluator::wordPassScore(u8"कल"));
    EXPECT_LT(evaluator.evaluateRomanized("anumey", "computer").score, PronunciationEvaluator::wordPassScore(u8"अनुमेय"));
}

TEST(PronunciationTest, WordPassMarkDependsOnHindiLength) {
    EXPECT_EQ(PronunciationEvaluator::wordPassScore(u8"घर"), 75);
    EXPECT_EQ(PronunciationEvaluator::wordPassScore(u8" पानी। "), 75);
    EXPECT_EQ(PronunciationEvaluator::wordPassScore(u8"अनुमेय"), 70);
    EXPECT_EQ(PronunciationEvaluator::wordPassScore(u8"धन्यवाद"), 65);
    EXPECT_EQ(PronunciationEvaluator::wordPassScore(u8"अंतरराष्ट्रीय"), 60);
}
