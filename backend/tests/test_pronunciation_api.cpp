
#include <gtest/gtest.h>
#include <httplib.h>
#include <nlohmann/json.hpp>
#include "lingo/server.h"
#include <thread>

// Check correct API response
TEST(PronunciationAPI, CorrectWord) {
    httplib::Server server;
    lingo::register_routes(server);

    int port = server.bind_to_any_port("127.0.0.1");
    ASSERT_GT(port, 0);

    std::thread thread([&]() {
        server.listen_after_bind();
    });

    server.wait_until_ready();

    httplib::Client client("127.0.0.1", port);

    auto response = client.Post(
        "/api/evaluate",
        R"({"expected":"पानी","recognized":"पानी"})",
        "application/json"
    );

    server.stop();
    thread.join();

    ASSERT_TRUE(response);
    EXPECT_EQ(response->status, 200);

    auto body = nlohmann::json::parse(response->body);

    EXPECT_EQ(body["score"], 100);
    EXPECT_EQ(body["threshold"], 75);
    EXPECT_EQ(body["matched"], true);
}

// Check invalid input handling
TEST(PronunciationAPI, InvalidInput) {
    httplib::Server server;
    lingo::register_routes(server);

    int port = server.bind_to_any_port("127.0.0.1");
    ASSERT_GT(port, 0);

    std::thread thread([&]() {
        server.listen_after_bind();
    });

    server.wait_until_ready();

    httplib::Client client("127.0.0.1", port);

    auto response = client.Post(
        "/api/evaluate",
        R"({"expected":"","recognized":"पानी"})",
        "application/json"
    );

    server.stop();
    thread.join();

    ASSERT_TRUE(response);
    EXPECT_EQ(response->status, 400);
}

// Check partially matching word
TEST(PronunciationAPI, PartialMatch) {
    httplib::Server server;
    lingo::register_routes(server);

    int port = server.bind_to_any_port("127.0.0.1");
    ASSERT_GT(port, 0);

    std::thread thread([&]() {
        server.listen_after_bind();
    });

    server.wait_until_ready();

    httplib::Client client("127.0.0.1", port);

    auto response = client.Post(
        "/api/evaluate",
        R"({"expected":"पानी","recognized":"पनी"})",
        "application/json"
    );

    server.stop();
    thread.join();

    ASSERT_TRUE(response);
    EXPECT_EQ(response->status, 200);

    auto body = nlohmann::json::parse(response->body);

    EXPECT_EQ(body["score"], 75);
    EXPECT_EQ(body["threshold"], 75);
    EXPECT_EQ(body["matched"], false);
}

TEST(PronunciationAPI, PracticeReturnsWordSpecificPassMark) {
    httplib::Server server;
    lingo::register_routes(server);
    const int port = server.bind_to_any_port("127.0.0.1");
    ASSERT_GT(port, 0);
    std::thread worker([&] { server.listen_after_bind(); });
    server.wait_until_ready();
    httplib::Client client("127.0.0.1", port);
    const std::string silentAudio(16000, '\0');
    const auto shortWord = client.Post("/api/practice/pronunciation?word=%E0%A4%98%E0%A4%B0", silentAudio, "application/octet-stream");
    const auto longWord = client.Post("/api/practice/pronunciation?word=%E0%A4%85%E0%A4%82%E0%A4%A4%E0%A4%B0%E0%A4%B0%E0%A4%BE%E0%A4%B7%E0%A5%8D%E0%A4%9F%E0%A5%8D%E0%A4%B0%E0%A5%80%E0%A4%AF", silentAudio, "application/octet-stream");
    server.stop();
    worker.join();
    ASSERT_TRUE(shortWord);
    ASSERT_TRUE(longWord);
    ASSERT_EQ(shortWord->status, 200);
    ASSERT_EQ(longWord->status, 200);
    const auto shortResult = nlohmann::json::parse(shortWord->body);
    const auto longResult = nlohmann::json::parse(longWord->body);
    EXPECT_EQ(shortResult["threshold"], 75);
    EXPECT_EQ(longResult["threshold"], 60);
    EXPECT_EQ(shortResult["correct"], false);
    EXPECT_EQ(longResult["correct"], false);
}
