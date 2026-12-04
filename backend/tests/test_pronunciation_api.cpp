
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
    EXPECT_EQ(body["matched"], false);
}
