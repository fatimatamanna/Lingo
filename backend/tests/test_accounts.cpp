#include "lingo/server.h"
#include <gtest/gtest.h>
#include <httplib.h>
#include <nlohmann/json.hpp>
#include <filesystem>
#include <chrono>
#include <cstdlib>
#include <thread>

TEST(AccountRoutes, SessionIsolationAndRevisionChecks) {
    using Json = nlohmann::json;
    const auto path = std::filesystem::temp_directory_path() / ("lingo-account-test-" + std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + ".sqlite3");
#ifdef _WIN32
    _putenv_s("LINGO_DB_PATH", path.string().c_str());
#else
    setenv("LINGO_DB_PATH", path.string().c_str(), 1);
#endif
    httplib::Server server;
    lingo::register_routes(server);
    const int port = server.bind_to_any_port("127.0.0.1");
    ASSERT_GT(port, 0);
    std::thread worker([&]{ server.listen_after_bind(); });
    struct Stop { httplib::Server& server; std::thread& worker; ~Stop() { server.stop(); worker.join(); } } stop{server, worker};
    server.wait_until_ready();
    httplib::Client client("127.0.0.1", port);
    client.set_read_timeout(10);
    auto post = [&](const char* endpoint, Json body, const std::string& cookie = "") {
        httplib::Headers headers{{"X-Lingo-Request", "1"}};
        if (!cookie.empty()) headers.emplace("Cookie", cookie);
        return client.Post(endpoint, headers, body.dump(), "application/json");
    };
    auto response = client.Post("/api/auth/session", "{}", "application/json");
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 403);
    response = post("/api/account/progress", {{"userId", 1}});
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 401);
    const Json credentials{{"name", "Test learner"}, {"email", "one@example.test"}, {"password", "long test password ' OR 1=1"}};
    response = post("/api/auth/register", credentials);
    ASSERT_TRUE(response); ASSERT_EQ(response->status, 200) << response->body;
    const auto firstId = Json::parse(response->body)["user"]["id"];
    const auto setCookie = response->get_header_value("Set-Cookie");
    EXPECT_NE(setCookie.find("HttpOnly"), std::string::npos);
    EXPECT_NE(setCookie.find("SameSite=Strict"), std::string::npos);
    const auto firstCookie = setCookie.substr(0, setCookie.find(';'));
    Json progress{{"revision",1},{"history",{{"word",{{"completed",true},{"mistakes",3}}}}}};
    const Json update{{"userId",firstId},{"expectedRevision",0},{"progress",progress}};
    response = post("/api/account/progress", update, firstCookie);
    ASSERT_TRUE(response); ASSERT_EQ(response->status, 200) << response->body;
    response = post("/api/account/progress", update, firstCookie);
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 409);
    response = post("/api/auth/register", {{"name","Second"},{"email","two@example.test"},{"password","another long password"}});
    ASSERT_TRUE(response); ASSERT_EQ(response->status, 200);
    const auto secondId = Json::parse(response->body)["user"]["id"];
    const auto secondHeader = response->get_header_value("Set-Cookie");
    const auto secondCookie = secondHeader.substr(0, secondHeader.find(';'));
    response = post("/api/account/progress", {{"userId",firstId}}, secondCookie);
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 401);
    response = post("/api/account/progress", {{"userId",secondId}}, secondCookie);
    ASSERT_TRUE(response); EXPECT_TRUE(Json::parse(response->body)["progress"].is_null());
    response = post("/api/auth/logout", Json::object(), firstCookie);
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 200);
    response = post("/api/auth/session", Json::object(), firstCookie);
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 401);
    response = post("/api/auth/login", {{"email","one@example.test"},{"password","' OR 1=1 --"}});
    ASSERT_TRUE(response); EXPECT_EQ(response->status, 401);
    response = post("/api/auth/login", credentials);
    ASSERT_TRUE(response); ASSERT_EQ(response->status, 200);
    const auto newHeader = response->get_header_value("Set-Cookie");
    const auto newCookie = newHeader.substr(0,newHeader.find(';'));
    response = post("/api/account/progress", {{"userId",firstId}}, newCookie);
    ASSERT_TRUE(response); EXPECT_EQ(Json::parse(response->body)["progress"], progress);
}
