# Local account database

The backend creates `lingo.sqlite3` here on first account request. SQLite also creates WAL and shared-memory sidecar files. These files contain private account and learning data and are ignored by Git. Set `LINGO_DB_PATH` to choose a different file.

Tables: users (name, email, salted password hash and creation time), sessions (hashed tokens and expiry), progress (current lesson and revision), word_history (per-account word records and attempt details), auth_limits (temporary login throttling).
