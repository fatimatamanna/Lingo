# Future tasks for Meghana

Implementation status for the design and account changes.

- [x] Add a landing page with cool graphics and a login page.
- [x] Remove redundant tabs from the main navigation.
- [x] Consolidate duplicate feature displays.
- [x] Make the dashboard the home page. Use the supplied screenshot as a layout reference for the sidebar, summary cards and activity panels.
- [x] Use pinks and light blue inspired by the screenshot.
- [x] Create a SQLite database folder and schema for accounts, salted password hashes, sessions and per-user practice history.
- [x] Implement registration, login, logout and session authentication using secure HTTP-only cookies.
- [x] Prevent SQL injection with bound parameters; validate inputs, protect against CSRF, expire sessions and rate-limit authentication.
- [x] Persist user profile and learning progress in SQLite; migrate existing browser progress on first account use.
- [x] Organize backend HTTP endpoints in an endpoints folder, including database-backed routes.
- [x] Verify authentication, persistence, existing practice flows and build/tests.

The dashboard now follows the supplied layout reference with a burgundy sidebar, pink and light-blue summary cards, a completion chart and review panels. The app uses consistent colors, concise labels and emoji-free controls. Legacy progress import is opt-in on registration. Secure cookies are enabled for HTTPS deployments via LINGO_SECURE_COOKIES=1; local development uses loopback HTTP.

Verification: backend build successful; 40 tests passed and two model-dependent speech tests skipped. Frontend production build, lint and nine tests passed.
