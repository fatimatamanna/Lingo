#include "lingo/practice.h"
#include "lingo/dictionary.h"

#include <gtest/gtest.h>
#include <nlohmann/json.hpp>
#include <chrono>
#include <filesystem>
#include <fstream>

namespace lingo {
namespace {

TEST(PracticeDeckTest, PrefersShortExamplesBeforeLongerExamples) {
    PracticeDeck deck({{"short", "short", "short", "I have ____."},
                       {"long", "long", "long", "This example contains many more words than the short ____ example."}});
    std::mt19937 rng(42);
    ASSERT_EQ(deck.next({}, rng)->hindi, "short");
    EXPECT_EQ(deck.next({{"short", {true, 0}}}, rng)->hindi, "long");
}

TEST(PracticeDeckTest, DrawsOnlyUnfinishedWordsAndStopsAtExhaustion) {
    PracticeDeck deck({{"A", "a", "first", "____ one."},
                       {"B", "b", "second", "____ two."},
                       {"B", "b", "second", "____ two."},
                       {"C", "c", "third", "____ three."}});
    PracticeDeck::History history{{"A", {true, 0}}, {"B", {false, 4}}};
    std::mt19937 rng(42);
    for (int i = 0; i < 2; ++i) {
        const auto* word = deck.next(history, rng);
        ASSERT_NE(word, nullptr);
        EXPECT_FALSE(history[word->hindi].completed);
        history[word->hindi].completed = true;
    }
    EXPECT_EQ(deck.next(history, rng), nullptr);
}

TEST(PracticeDeckTest, ReviewsCurrentWordAndTwoHardestOfOneHundredCompletedWords) {
    std::vector<PracticeWord> words{{"current", "", "", "____"}};
    PracticeDeck::History history{{"current", {false, 75}}, {"removed", {true, 1000}}};
    for (int i = 0; i < 102; ++i) {
        const auto id = "word" + std::to_string(i);
        words.push_back({id, "", "", "____"});
        history[id] = {i < 100, 1};
    }
    history["word30"].mistakes = 8;
    history["word92"].mistakes = 14;
    history["word101"].mistakes = 100;
    PracticeDeck deck(std::move(words));

    const auto review = deck.review("current", history);
    ASSERT_EQ(review.size(), 3);
    EXPECT_EQ(review[0]->hindi, "current");
    EXPECT_EQ(review[1]->hindi, "word92");
    EXPECT_EQ(review[2]->hindi, "word30");
    EXPECT_EQ(deck.review("current", {}).size(), 1);
}

TEST(PracticeTextTest, BlanksAWholeHindiWordAndRejectsRevealedOrInflectedAnswers) {
    EXPECT_EQ(blank_example(u8"मुझे पानी दो।", u8"पानी"), u8"मुझे ____ दो।");
    EXPECT_EQ(blank_example(u8"पानी।", u8"पानी"), u8"____।");
    EXPECT_FALSE(blank_example(u8"हमें कहानियाँ सुनाओ।", u8"कहानी"));
    EXPECT_FALSE(blank_example(u8"पानी और पानी।", u8"पानी"));
}

TEST(PracticeTextTest, AcceptsTheRecognizedWordWithPunctuationOnly) {
    EXPECT_TRUE(matches_spoken_word(u8"  पानी।\n", u8"पानी"));
    EXPECT_FALSE(matches_spoken_word(u8"पानी दो।", u8"पानी"));
    EXPECT_FALSE(matches_spoken_word(u8"कहानी", u8"पानी"));
    EXPECT_FALSE(matches_spoken_word("", u8"पानी"));
}

TEST(PracticeTextTest, UnlocksTheLessonOnlyAboveNinetyPercentForAMatchingWord) {
    EXPECT_FALSE(passes_word_pronunciation(u8"पानी", u8"पानी", 0.90f));
    EXPECT_TRUE(passes_word_pronunciation(u8"पानी।", u8"पानी", 0.91f));
    EXPECT_FALSE(passes_word_pronunciation(u8"कहानी", u8"पानी", 0.99f));
}

TEST(PracticeTextTest, ComparesSpokenSentencesWithoutPunctuation) {
    EXPECT_TRUE(matches_spoken_sentence(u8"हाँ मुझे पानी दो", u8"हाँ, मुझे पानी दो।"));
    EXPECT_FALSE(matches_spoken_sentence(u8"मुझे पानी दो", u8"हाँ, मुझे पानी दो।"));
}

TEST(DictionaryTest, ResolvesSpellingReferencesAndNormalizesRomanHindi) {
    using Json = nlohmann::json;
    const auto path = std::filesystem::temp_directory_path() / ("lingo-dictionary-test-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + ".json");
    const Json records = { {"dictionary", Json::array({
        {{"word_hindi", u8"फर्ज"}, {"word_hinglish_roman", "pharj"}, {"definition_en", u8"nuqtaless form of फ़र्ज़ (farz)"}, {"example_sentence", u8"यह फर्ज है।"}},
        {{"word_hindi", u8"फ़र्ज़"}, {"word_hinglish_roman", "farz"}, {"definition_en", "duty, obligation"}, {"example_sentence", u8"यह फ़र्ज़ है।"}},
        {{"word_hindi", u8"किताबें"}, {"word_hinglish_roman", "kitaben"}, {"definition_en", u8"direct plural of किताब"}, {"example_sentence", u8"ये किताबें हैं।"}}
    })} };
    { std::ofstream file(path); file << records.dump(); }
    const Dictionary catalog(path.string());
    std::filesystem::remove(path);
    const auto matches = catalog.search(u8"फर्ज", "hindi");
    ASSERT_FALSE(matches.words.empty());
    EXPECT_EQ(matches.words.front()->word.english, "duty, obligation");
    EXPECT_EQ(catalog.translate_exact("pharj", true), std::optional<std::string>("duty, obligation"));
    EXPECT_EQ(catalog.hindi_script("aaj mai khush hu"), u8"आज मैं खुश हूँ");
    EXPECT_EQ(catalog.hindi_script("aaj mai khush hu!"), u8"आज मैं खुश हूँ!");
    const auto* legacy_sentence = catalog.sentence_word(u8"किताबें");
    ASSERT_NE(legacy_sentence, nullptr);
    EXPECT_EQ(legacy_sentence->sentence, u8"ये ____ हैं।");
    PracticeDeck::History history{{u8"फ़र्ज़", {true, 0}}};
    std::mt19937 rng(42);
    const auto* next = catalog.deck().next(history, rng);
    ASSERT_NE(next, nullptr);
    EXPECT_EQ(next->hindi, u8"फर्ज");
    EXPECT_EQ(next->english, "duty, obligation");
}

}  // namespace
}  // namespace lingo
