#include "lingo/accounts.h"
#include <sqlite3.h>
#include <openssl/evp.h>
#include <openssl/rand.h>
#include <openssl/crypto.h>
#include <nlohmann/json.hpp>
#include <filesystem>
#include <mutex>
#include <memory>
#include <chrono>
#include <algorithm>
#include <cctype>
#include <cstdlib>
#include <stdexcept>

namespace lingo {
namespace {
using Json = nlohmann::json;
constexpr int rounds = 600000;
constexpr int session_seconds = 7 * 24 * 60 * 60;

std::string random_hex(int bytes) {
    std::string raw(bytes, '\0');
    if (RAND_bytes(reinterpret_cast<unsigned char*>(raw.data()), bytes) != 1)
        throw std::runtime_error("Random generator failed");
    static constexpr char hex[] = "0123456789abcdef";
    std::string result;
    for (unsigned char c : raw) { result += hex[c >> 4]; result += hex[c & 15]; }
    return result;
}
std::string password_hash(const std::string& password, const std::string& salt) {
    std::string result(32, '\0');
    if (PKCS5_PBKDF2_HMAC(password.data(), static_cast<int>(password.size()),
        reinterpret_cast<const unsigned char*>(salt.data()), static_cast<int>(salt.size()),
        rounds, EVP_sha256(), 32, reinterpret_cast<unsigned char*>(result.data())) != 1)
        throw std::runtime_error("Password hashing failed");
    return result;
}
std::string token_hash(const std::string& token) {
    std::string result(32, '\0');
    unsigned int length = 0;
    if (EVP_Digest(token.data(), token.size(), reinterpret_cast<unsigned char*>(result.data()),
                   &length, EVP_sha256(), nullptr) != 1 || length != 32)
        throw std::runtime_error("Session hashing failed");
    return result;
}
class Database {
public:
    Database() {
        const char* configured = std::getenv("LINGO_DB_PATH");
        const std::filesystem::path path = configured ? configured : (std::filesystem::exists("backend/db") ? "backend/db/lingo.sqlite3" : "db/lingo.sqlite3");
        if (!path.parent_path().empty()) std::filesystem::create_directories(path.parent_path());
        sqlite3* raw = nullptr;
        const auto status = sqlite3_open_v2(path.string().c_str(), &raw, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nullptr);
        db.reset(raw);
        if (status != SQLITE_OK) throw std::runtime_error("Database unavailable");
        sqlite3_busy_timeout(db.get(), 5000);
        exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;"
             "CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, salt TEXT NOT NULL, password_hash BLOB NOT NULL, created_at INTEGER NOT NULL DEFAULT (unixepoch()));"
             "CREATE TABLE IF NOT EXISTS sessions(token_hash BLOB PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);"
             "CREATE TABLE IF NOT EXISTS progress(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, revision INTEGER NOT NULL DEFAULT 0, payload TEXT NOT NULL);"
             "CREATE TABLE IF NOT EXISTS word_history(user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, word_id TEXT NOT NULL, completed INTEGER NOT NULL, mistakes INTEGER NOT NULL, details TEXT NOT NULL, PRIMARY KEY(user_id,word_id));"
             "CREATE TABLE IF NOT EXISTS auth_limits(key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL);");
    }
    void exec(const char* sql) {
        if (sqlite3_exec(db.get(), sql, nullptr, nullptr, nullptr) != SQLITE_OK) throw std::runtime_error("Database operation failed");
    }
    std::unique_ptr<sqlite3, decltype(&sqlite3_close)> db{nullptr, sqlite3_close};
    std::mutex mutex;
};
class Statement {
public:
    Statement(Database& db, const char* sql) {
        sqlite3_stmt* raw = nullptr;
        if (sqlite3_prepare_v2(db.db.get(), sql, -1, &raw, nullptr) != SQLITE_OK) throw std::runtime_error("Database query failed");
        stmt.reset(raw);
    }
    void text(int i, const std::string& value) { check(sqlite3_bind_text(stmt.get(), i, value.data(), static_cast<int>(value.size()), SQLITE_TRANSIENT)); }
    void blob(int i, const std::string& value) { check(sqlite3_bind_blob(stmt.get(), i, value.data(), static_cast<int>(value.size()), SQLITE_TRANSIENT)); }
    void integer(int i, sqlite3_int64 value) { check(sqlite3_bind_int64(stmt.get(), i, value)); }
    int step() { const int code = sqlite3_step(stmt.get()); if (code != SQLITE_ROW && code != SQLITE_DONE && code != SQLITE_CONSTRAINT) throw std::runtime_error("Database query failed"); return code; }
    void reset() { check(sqlite3_reset(stmt.get())); check(sqlite3_clear_bindings(stmt.get())); }
    void done() { if (step() != SQLITE_DONE) throw std::runtime_error("Database write failed"); }
    sqlite3_int64 number(int i) { return sqlite3_column_int64(stmt.get(), i); }
    std::string value(int i) { const auto* data = static_cast<const char*>(sqlite3_column_blob(stmt.get(), i)); return data ? std::string(data, sqlite3_column_bytes(stmt.get(), i)) : std::string{}; }
private:
    void check(int code) { if (code != SQLITE_OK) throw std::runtime_error("Database bind failed"); }
    std::unique_ptr<sqlite3_stmt, decltype(&sqlite3_finalize)> stmt{nullptr, sqlite3_finalize};
};
Database& database() { static Database db; return db; }
void reply(httplib::Response& res, int status, const Json& data) { res.status = status; res.set_content(data.dump(), "application/json"); }
std::string cookie_token(const httplib::Request& req) {
    const auto cookies = req.get_header_value("Cookie");
    std::size_t start = 0;
    while (start < cookies.size()) {
        auto end = cookies.find(';', start);
        auto part = cookies.substr(start, end - start);
        auto first = part.find_first_not_of(' ');
        if (first != std::string::npos && part.compare(first, 14, "lingo_session=") == 0) {
            auto token = part.substr(first + 14);
            if (token.size() == 64 && std::all_of(token.begin(), token.end(), [](unsigned char c){ return std::isxdigit(c); })) return token;
        }
        if (end == std::string::npos) break;
        start = end + 1;
    }
    return {};
}
void set_cookie(httplib::Response& res, const std::string& token, int age) {
    // The existing app listens exclusively on loopback HTTP. Enable Secure for HTTPS deployments.
    const char* secure = std::getenv("LINGO_SECURE_COOKIES");
    res.set_header("Set-Cookie", "lingo_session=" + token + "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + std::to_string(age) + (secure && std::string(secure) == "1" ? "; Secure" : ""));
}
struct User { sqlite3_int64 id = 0; std::string email, name; };
User current_user(Database& db, const httplib::Request& req) {
    auto token = cookie_token(req);
    if (token.empty()) return {};
    Statement query(db, "SELECT users.id,email,name FROM sessions JOIN users ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>unixepoch()");
    query.blob(1, token_hash(token));
    if (query.step() != SQLITE_ROW) return {};
    return {query.number(0), query.value(1), query.value(2)};
}
Json profile(const User& user) { return {{"id", user.id}, {"email", user.email}, {"name", user.name}}; }
void revoke(Database& db, const httplib::Request& req) {
    auto token = cookie_token(req);
    if (token.empty()) return;
    Statement query(db, "DELETE FROM sessions WHERE token_hash=?"); query.blob(1, token_hash(token)); query.done();
}
void login_session(Database& db, const httplib::Request& req, httplib::Response& res, const User& user) {
    revoke(db, req);
    db.exec("DELETE FROM sessions WHERE expires_at<=unixepoch()");
    const auto token = random_hex(32);
    Statement insert(db, "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,unixepoch()+?)");
    insert.blob(1, token_hash(token)); insert.integer(2, user.id); insert.integer(3, session_seconds); insert.done();
    set_cookie(res, token, session_seconds);
    reply(res, 200, {{"user", profile(user)}});
}
bool rate_limit(Database& db, const std::string& key, int limit) {
    db.exec("DELETE FROM auth_limits WHERE expires_at<=unixepoch()");
    Statement update(db, "INSERT INTO auth_limits VALUES(?,1,unixepoch()+900) ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 RETURNING attempts");
    update.text(1, key);
    return update.step() == SQLITE_ROW && update.number(0) <= limit;
}
using Handler = std::function<void(Database&, const httplib::Request&, httplib::Response&, const Json&)>;
void account_post(httplib::Server& server, const char* path, Handler handler) {
    server.Post(path, [handler](const httplib::Request& req, httplib::Response& res) {
        const auto host = req.get_header_value("Host");
        const auto hostname = host.substr(0, host.find(':'));
        const auto origin = req.get_header_value("Origin");
        if ((hostname != "localhost" && hostname != "127.0.0.1") || req.get_header_value("Sec-Fetch-Site") == "cross-site" ||
            (!origin.empty() && origin != "http://" + host && origin != "https://" + host) || req.get_header_value("X-Lingo-Request") != "1") {
            reply(res, 403, {{"error", "Request rejected"}}); return;
        }
        if (req.get_header_value("Content-Type").substr(0, req.get_header_value("Content-Type").find(';')) != "application/json") { reply(res, 415, {{"error", "JSON required"}}); return; }
        try {
            const auto body = Json::parse(req.body, [](int depth, Json::parse_event_t, Json&) { if (depth > 24) throw std::invalid_argument("Nested input"); return true; });
            if (!body.is_object()) throw std::invalid_argument("Invalid input");
            auto& db = database(); std::lock_guard<std::mutex> lock(db.mutex);
            handler(db, req, res, body);
        } catch (const Json::exception&) { reply(res, 400, {{"error", "Invalid request"}}); }
          catch (const std::invalid_argument& error) { reply(res, 400, {{"error", error.what()}}); }
          catch (const std::exception&) { reply(res, 503, {{"error", "Account service unavailable"}}); }
    });
}
}
void register_account_routes(httplib::Server& server) {
    for (bool signup : {false, true}) {
        account_post(server, signup ? "/api/auth/register" : "/api/auth/login", [signup](Database& db, const auto& req, auto& res, const Json& body) {
            if (req.body.size() > 4096) throw std::invalid_argument("Input too large");
            auto email = body.at("email").get<std::string>();
            const auto password = body.at("password").get<std::string>();
            for (auto& c : email) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
            if (email.size() > 254 || email.find('@') == std::string::npos || email.find_first_of(" \t\r\n") != std::string::npos)
                throw std::invalid_argument("Enter a valid email address.");
            if (signup && password.size() < 12)
                throw std::invalid_argument("Your password must contain at least 12 characters.");
            if (password.empty() || password.size() > 256)
                throw std::invalid_argument("Enter a password of at most 256 UTF-8 bytes.");
            if (!rate_limit(db, "ip:" + req.remote_addr, 30) || !rate_limit(db, "email:" + email, 10)) { reply(res, 429, {{"error", "Too many attempts. Try again later."}}); return; }
            if (signup) {
                auto name = body.at("name").get<std::string>();
                if (name.empty() || name.size() > 100 || name.find_first_not_of(" \t\r\n") == std::string::npos) throw std::invalid_argument("Enter a name of 1 to 100 bytes.");
                auto salt = random_hex(16);
                Statement insert(db, "INSERT INTO users(email,name,salt,password_hash) VALUES(?,?,?,?)");
                insert.text(1,email); insert.text(2,name); insert.text(3,salt); insert.blob(4,password_hash(password,salt));
                if (insert.step() != SQLITE_DONE) { reply(res, 409, {{"error", "Could not create account. Try signing in."}}); return; }
                login_session(db, req, res, {sqlite3_last_insert_rowid(db.db.get()), email, name});
            } else {
                Statement query(db, "SELECT id,name,salt,password_hash FROM users WHERE email=?"); query.text(1,email);
                const bool exists = query.step() == SQLITE_ROW;
                const auto actual = password_hash(password, exists ? query.value(2) : std::string(32,'0'));
                const auto expected = exists ? query.value(3) : std::string(32,'0');
                if (!exists || expected.size() != actual.size() || CRYPTO_memcmp(expected.data(), actual.data(), actual.size()) != 0) { reply(res, 401, {{"error", "Invalid email or password"}}); return; }
                login_session(db, req, res, {query.number(0), email, query.value(1)});
            }
        });
    }
    account_post(server, "/api/auth/session", [](Database& db, const auto& req, auto& res, const Json&) {
        auto user = current_user(db, req); if (!user.id) { reply(res, 401, {{"error", "Sign in required"}}); return; }
        reply(res, 200, {{"user", profile(user)}});
    });
    account_post(server, "/api/auth/logout", [](Database& db, const auto& req, auto& res, const Json&) {
        revoke(db, req); set_cookie(res, "", 0); reply(res, 200, {{"ok", true}});
    });
    account_post(server, "/api/account/progress", [](Database& db, const auto& req, auto& res, const Json& body) {
        auto user = current_user(db, req); if (!user.id) { reply(res, 401, {{"error", "Sign in required"}}); return; }
        if (!body.contains("userId") || body.at("userId") != user.id) { reply(res, 401, {{"error", "Account changed. Sign in again."}}); return; }
        if (!body.contains("progress")) {
            Statement query(db, "SELECT payload FROM progress WHERE user_id=?"); query.integer(1,user.id);
            if (query.step() != SQLITE_ROW) { reply(res, 200, {{"progress", nullptr}}); return; }
            auto saved = Json::parse(query.value(0));
            if (!saved.contains("history")) saved["history"] = Json::object();
            Statement words(db, "SELECT word_id,details FROM word_history WHERE user_id=?"); words.integer(1,user.id);
            while (words.step() == SQLITE_ROW) saved["history"][words.value(0)] = Json::parse(words.value(1));
            reply(res, 200, {{"progress", saved}}); return;
        }
        const auto& data = body.at("progress");
        const auto revision = body.at("expectedRevision").get<sqlite3_int64>();
        if (revision < 0 || revision >= 9007199254740991LL || !data.is_object() || data.at("revision") != revision + 1 || !data.at("history").is_object() || data.at("history").size() > 50000) throw std::invalid_argument("Invalid progress");
        for (const auto& [word, item] : data.at("history").items()) {
            if (word.empty() || word.size() > 512 || !item.is_object() || !item.at("completed").is_boolean() || !item.at("mistakes").is_number_unsigned() || item.at("mistakes").get<std::uint64_t>() > 9007199254740991ULL) throw std::invalid_argument("Invalid history");
        }
        auto lesson = data;
        lesson.erase("history");
        db.exec("BEGIN IMMEDIATE");
        try {
            Statement write(db, "INSERT INTO progress(user_id,revision,payload) SELECT ?,?,? WHERE ?=0 OR EXISTS(SELECT 1 FROM progress WHERE user_id=?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload WHERE progress.revision=?");
            write.integer(1,user.id); write.integer(2,revision+1); write.text(3,lesson.dump()); write.integer(4,revision); write.integer(5,user.id); write.integer(6,revision); write.done();
            if (!sqlite3_changes(db.db.get())) { db.exec("ROLLBACK"); reply(res, 409, {{"error", "Progress changed. Please retry."}}); return; }
            Statement remove(db, "DELETE FROM word_history WHERE user_id=?"); remove.integer(1,user.id); remove.done();
            Statement insert(db, "INSERT INTO word_history(user_id,word_id,completed,mistakes,details) VALUES(?,?,?,?,?)");
            for (const auto& [word, item] : data.at("history").items()) {
                insert.integer(1,user.id); insert.text(2,word); insert.integer(3,item.at("completed").get<bool>()); insert.integer(4,item.at("mistakes").get<sqlite3_int64>()); insert.text(5,item.dump()); insert.done(); insert.reset();
            }
            db.exec("COMMIT");
        } catch (...) { db.exec("ROLLBACK"); throw; }
        reply(res, 200, {{"progress", data}});
    });
}
}
