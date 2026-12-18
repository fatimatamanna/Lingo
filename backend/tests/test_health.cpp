#include "lingo/server.h"

#include <gtest/gtest.h>
#include <httplib.h>
#include <nlohmann/json.hpp>

#include <thread>

namespace {

// Starts the real Lingo routes on a free localhost port for the duration of a test.
class LingoServerTest : public ::testing::Test {
protected:
    void SetUp() override {
        lingo::register_routes(server_);
        port_ = server_.bind_to_any_port("127.0.0.1");
        ASSERT_GT(port_, 0) << "could not bind a localhost port";
        thread_ = std::thread([this] { server_.listen_after_bind(); });
        server_.wait_until_ready();
    }

    void TearDown() override {
        server_.stop();
        if (thread_.joinable()) thread_.join();
    }

    httplib::Client client() const {
        httplib::Client c("127.0.0.1", port_);
        c.set_connection_timeout(2);
        c.set_read_timeout(2);
        return c;
    }

    httplib::Server server_;
    std::thread thread_;
    int port_ = 0;
};

}  // namespace

TEST_F(LingoServerTest, HealthReturnsOkTrueAsJson) {
    auto res = client().Get("/api/health");
    ASSERT_TRUE(res) << "request failed: " << httplib::to_string(res.error());

    EXPECT_EQ(res->status, 200);
    EXPECT_EQ(res->get_header_value("Content-Type"), "application/json");

    const auto body = nlohmann::json::parse(res->body);
    EXPECT_EQ(body, nlohmann::json({{"ok", true}}));
}

TEST_F(LingoServerTest, UnknownRouteReturns404) {
    auto res = client().Get("/api/does-not-exist");
    ASSERT_TRUE(res) << "request failed: " << httplib::to_string(res.error());
    EXPECT_EQ(res->status, 404);
}

TEST_F(LingoServerTest, RejectsCrossOriginLookupRequests) {
    const httplib::Headers headers{{"Origin", "https://example.invalid"}};
    auto res = client().Post("/api/practice/dictionary", headers, R"({"query":"water"})", "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 403);
}

TEST_F(LingoServerTest, RejectsUnexpectedContentTypesAndInvalidTranslationDirection) {
    auto res = client().Post("/api/practice/dictionary", "query=water", "application/x-www-form-urlencoded");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 415);

    res = client().Post("/api/practice/translate", R"({"text":"water","direction":"other"})", "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);
}

TEST_F(LingoServerTest, RejectsOversizedOrOverlyNestedLookupInputs) {
    const auto large = nlohmann::json{{"query", std::string(400, 'a')}}.dump();
    auto res = client().Post("/api/practice/dictionary", large, "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);

    res = client().Post("/api/practice/dictionary", R"({"query":[[[[[[[["word"]]]]]]]]})", "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);
}

TEST_F(LingoServerTest, RejectsUnknownSearchMode) {
    auto res = client().Post("/api/practice/dictionary", R"({"query":"water","mode":"other"})", "application/json");
    ASSERT_TRUE(res);
    EXPECT_EQ(res->status, 400);
}
