# Progress

## 2026-12-25 · SAA-C03 review sets

- Added five original 65-question SAA-C03 sets (`saa-c03-review-1` to `-5`) with Vietnamese explanations and AWS documentation links. They are bundled, so they need no R2 upload.
- Topics cover 298 questions of a public review playlist that the app lacked, plus 30 gaps in the exam guide. Wording is new. `data/saa-c03-playlist-map.md` (git-ignored) maps all 762 playlist questions to app sets.
- Every question was solved blind and all 325 keys matched. Three review passes then made 78 corrections, mostly facts that changed in 2026, and changed no key.
- The bell and the catalog now list every bank release by date, newest first. `REVIEW_SETS_RELEASE` in `release-notes.ts` must match the actual release day.

## 2026-12-15 · SAP-C03 pilot

- Added the [AWS Professional comparison](https://docs.aws.amazon.com/aws-certification/latest/solutions-architect-professional-03/sap-03-comparison.html) on both catalog pages. The bell links to /courses/SAP-C03. The legacy details screen links there too.
- Registered 500 original English items with Vietnamese explanations across four 75-question mocks and four 50-question practice sets. All 200 non-mock questions are available for practice, including the 50 previously considered for a reserve.
- Mock exams exclude ten pilot items from the grade, domain breakdown, history and mistake queue. Review after submission identifies them. The simulator retains its practice score formula.
- Primary domain counts are 125/125/75/75/100. Tests check all 115 skill identifiers, 21 scored tasks per mock, distinct stems, decision combinations and option sets. The bank combines reusable decision components. Difficulty bands estimate complexity from constraints and response type. Independent technical review and learner calibration are pending.
- Tests cover catalog navigation, responsive width, presentation privacy and a persisted 65/65 submission. Changes are bundled with the edge runtime and local server and do not require an R2 upload.

## Exam and check-in adjustments

- Test center check-in can be skipped from any step after confirmation. The practice agreement still gates exam start.
- Greeter options, greeter instructions and room scan labels are localized. Turnstile keeps its widget across ordinary form updates and offers an explicit retry on expiry.
- The exam uses color swatches on the left, yellow review flags and a left-aligned Review action. Exam mode requires completed answers before showing Review.
- Time-based proctor messages are disabled. The optional monitor still records observed events.

## Resume mistake review and account header

- Continue reviewing opens the saved question for the account. A correct retry marks the current question reviewed and advances to the next pending question in the same graded attempt.
- The compact header groups language, theme, announcements and account navigation. Only signed-in accounts receive the announcement bell, and opening the recommendation syncs its read status across sessions.
- The login and registration links wrap with consistent spacing on narrow screens.

## Account mistake review progress

- Candidates can retry each missed question using the same controls as the exam. A correct retry records completion for the owned, graded attempt. Incorrect retries do not alter completion or exam scores.
- The review page shows the saved count and filters remaining questions across devices.
- Skipping the system test now requires confirmation and opens the exam agreement directly.
## Public certification catalog

- The homepage and certification set lists are available to visitors. Selecting a set or opening a protected practice feature takes visitors to sign-in. After authentication the portal returns them to the requested feature and remembers the selected exam in account-scoped storage.

## Swipelate study announcement

- Added a bilingual Swipelate preview that fades after the first visit. The header bell opens the system announcements dropdown on demand, and its unread dot clears after opening the pinned recommendation. Review Mistakes provides a small vocabulary link.
- Restored the catalog's certification updates and request form. Available certification and question counts come from the current catalog.

## Account study library

- Candidates can save exam configurations from Exam details. The Saved exams list is stored against the account and supports reopening and removing an exam on another device.
- Review mistakes uses graded attempts belonging to the account and reveals answers and explanations on demand. Active attempts are excluded.
- Light is the default theme. Dark and System remain explicit, persistent preferences.

## Candidate navigation shortcuts

- Added direct access to the exam setup, system test, practice progress and preferences. Resume and latest score links appear when there is an attempt to open.
- The sidebar remembers its expanded state per account and stays usable on narrow viewports.

## Dark workspace and remaining UI issues

- Verified contrast and narrow layouts from signed-out account screens through check-in, exam, review, report and history. Improved offline styling, added missing footers and made appointment details reflow without horizontal scrolling.
- The exam can only be submitted from Review. The narrow NDA retains its reading area and server notices stay inside the exam workspace. Admin presence tables reflow into cards and KPI cards fill the narrow grid.
- Updated the local Edge simulator and Workbox glob dependency. D1 and R2 use the same local subdirectories, and Miniflare 5 stores local Durable Objects under do/ instead of objects/. Production storage is unaffected.

## Browser navigation and exam tools

- Added routes for authentication, course sets, workspace screens, score reports, and admin sections. Browser Back/Forward restores views, and in-progress exams remain active during attempts to navigate away.
- Docked chat so it leaves check-in and exam actions reachable, kept the camera preview compact, and limited tools to one open panel. Improved contrast in check-in and exam tools.
- Removed duplicate workspace display controls and made skipping the embedded system test advance to the next check-in step.

## Candidate account management

- Added self-service display name and password changes. A successful password change preserves the current session and revokes other sessions atomically.
- Profile now shows membership, session timing and active session count. Cloudflare returns the same rolling quota used to admit attempts, with a quota request action when exhausted.
- Covered names, quota, rejected old credentials and session revocation in local Cloudflare HTTP integration tests.

## Admin navigation and profile progress

- Kept desktop admin navigation visible on scroll and paginated the presence list. Preserved the existing server cursor for account and exam lists.
- Improved dark mode contrast in admin, check-in, system test, exam, history and candidate profile. Added profile practice progress and language, theme, delivery and mode controls. Profile account editing and password management remain open.

## Candidate workspace layout

- Combined the account controls and brand into one header, kept the navigation visible on scroll, and adjusted dark mode contrast for catalog cards, filters and links.
- Moved exam setup to /exam-details and added browser coverage for direct navigation, returning to the catalog and 320px layout.

## Cloudflare issue audit (2026-12-09)

- Confirmed the public Pages health endpoint reports D1. Assigned GitHub issues #2 through #20 to the repository account.
- Fixed practice attempt creation and added coverage for answer reveal (#13). Updated exam workspace height (#3), removed the body width floor (#5), fixed calculator contrast and style scope (#9), and adjusted the admin KPI grid (#12).
- Production build, 152 unit tests, seven attempt integration tests, and 12 local Edge integration tests passed. Browser validation for the layout changes is still pending.

## Exam simulator controls (2026-12-09)

- Added a System Test skip action in the standalone and check-in screens. Both paths still require the exam agreement and configured Turnstile before creating an attempt.
- Added a local camera preview to the remote simulator chat. The preview shares the monitoring stream when monitoring is enabled, and the camera tracks stop when the candidate leaves the exam.
- Added four highlight colors, per-question highlights within the open tab, content zoom with keyboard and toolbar controls, and a movable chat panel. Exam navigation sits on the lower right. Reaching the final question unlocks Review.
- Production build passed. Vitest passed 152 tests. Playwright passed 27 selected tests against local Cloudflare bindings, including the complete 65-question flow, fake-camera playback and cleanup, narrow layouts, and accessibility checks.

## 2026-12-07
- Tạo dự án, viết `docs/PLAN.md`.
- Thu thập tài liệu tham chiếu: 5 PDF chính thức/hướng dẫn, 57 ảnh trang PDF có screenshot, text trích ở `docs/reference/pdf/_text.txt`.
- Codex làm M1 + một phần M6: Vite/React/TS, dashboard, giao diện thi (NDA, timer 130', 65 câu, flag, review, xác nhận 2 lần, score 720/1000), import SAA-C03 1017/1019 câu. Build OK, vitest 8/8, playwright 3/3.
- Review (Claude): còn 5 câu chứa `//IMG//` (ảnh bị mất) nên loại khi import; nguồn không có giải thích hay domain (`answer_description` trống); đáp án khớp 100% với vote cộng đồng.
- Milestone 2 hoàn tất: màn hình `systemtest` từ banner dashboard, giao diện trắng/teal theo 3 ảnh tham chiếu; từng mục có trạng thái, hướng dẫn sửa và Run again.
- Kiểm tra microphone bằng getUserMedia + AnalyserNode (ngưỡng RMS 0.015, tối đa 10 giây), webcam preview tối thiểu 640×480; dừng tracks/audio context khi thử lại hoặc rời trang, kể cả permission trả về muộn.
- Download 8 MiB sinh tự động bằng `scripts/generate-speedtest.mjs` trước dev/build; upload 2 MiB qua middleware Vite `/__upload`; latency/jitter từ 5 request nhỏ, thông tin online/connection. Ngưỡng download 6 Mbps / upload 2 Mbps. Preview không có upload receiver nên cảnh báo "not measurable". Localhost/LAN chỉ đo đường truyền tới server của app, không chứng nhận tốc độ ISP.
- Kiểm tra màn hình 1024×768 và `screen.isExtended` (không hỗ trợ → warn); browser/OS chỉ cung cấp thông tin; checklist 6 ứng dụng mô phỏng, không đọc process thật.
- Tổng kết xanh khi tất cả pass, đỏ khi có fail/warn; lưu kết quả cuối cùng và ngày giờ riêng trong localStorage, hiển thị lại trên dashboard. Giữ nguyên luồng thi và question bank; không sửa `docs/reference`.
- Xác minh: `npm run build` → `✓ built in 734ms`; `npm test` → `Test Files 2 passed (2)`, `Tests 21 passed (21)`; `npx playwright test` → `9 passed (28.9s)`. Playwright dùng fake media, chạy cả dev/preview; kiểm tra retry, permission denied, mic im lặng, cleanup khi rời trang, persistence, mobile và toàn bộ 65 câu thi. Đã xem screenshot desktop/mobile trong `test-results/`.
- Bỏ 5 câu `//IMG//` khi import → bộ đề còn 1012 câu.
- Đo mạng qua Cloudflare (`speed.cloudflare.com/__down`, `__up`; CORS `*`, đã thử thật), fallback server local kèm cảnh báo; Playwright mock URL Cloudflare.
- Milestone 3 (Codex, hết giờ trước khi ghi log; Claude xác minh): `CheckIn.tsx`, `PhotoCapture.tsx`, `checkin-state.ts`, `AppChecklist.tsx`. Setup 1–5, chụp headshot/ID (passport 1 mặt, CCCD/bằng lái 2 mặt)/4 ảnh phòng bằng webcam, review + retake, chờ greeter, launch → NDA. Ảnh lưu sessionStorage. Lựa chọn mobile đang disabled (M4). Build OK, vitest 35/35, playwright 14/14.
- Tiếp theo: M4 mobile check-in qua QR + WebSocket, hoặc M5 greeter từ chối ảnh/chat.

## Milestone 4 in progress (2026-12-07)
- Scope: mobile QR handoff, LAN discovery, in-memory WebSocket relay, phone capture/file fallback, HTTPS development, and regression tests. No reference/exam-data changes or commits. Verification pending.
- Implemented LAN discovery, QR/link/toast handoff, bounded relay (3 MiB, 30-minute expiry), mobile camera + file fallback, JPEG resize, live thumbnails and Final Steps integration. Build passes; unit tests 48/48. Initial browser run found a test setup issue (Begin Exam resets seeded state); fixed fixture ordering, full rerun pending.
- M4 implemented: src/MobileCheckIn.tsx, src/MobileHandoff.tsx, src/relay-message.ts, server/mobile-relay.ts; integrated CheckIn/PhotoCapture/state/main/CSS; qrcode/ws/basic-ssl packages and dev:https script. README documents same-Wi-Fi use, certificate acceptance, HTTP fallback, adapter selection, expiry/reconnect, and dev-only relay.
- Final build passed; 48/48 unit tests; browser cases cover passport and two-sided ID handoff, live thumbnails, Final Steps, portrait downscale with camera unavailable, and existing webcam/exam regressions. HTTPS /__lan smoke test passed. Reference and completion/review screenshots inspected; text encoding corrected.
- No changes to docs/reference or src/data/exams; no commit. Physical-phone certificate/camera testing remains manual. First external IPv4 here is 100.102.139.59 (possibly a VPN interface); replace hostname with Wi-Fi IPv4 if needed. Next milestone: M5 greeter/proctor scenarios.
- Final verification completed: npm run build PASS; npm test 48/48 PASS; npx playwright test 17/17 PASS (exit 0). Milestone 4 complete; real-device smoke test remains manual.

## Milestone 5 in progress (2026-12-07)
- Scope: prioritize physical private LAN adapters and selectable QR hosts; weighted greeter scenarios, photo-only retakes, room scan, chat and configurable exam warnings/strict mode. Preserve reference and exam data; no commits. Verification pending.
- Implemented LAN picker (192.168 > 10 > 172.16-31 > other eligible IPv4), VPN/virtual/CGNAT/link-local exclusions, candidate list and QR host dropdown. Added server/lan.ts + unit coverage.
- M5: data/scenarios.json weighted scenarios; pure transition/selection functions in src/scenarios.ts; dashboard PracticeSettings; persisted greeter state with targeted webcam/mobile replacement and explicit resubmit, 30-second webcam room scan/checklist, item removal confirmation. Default fixed approval preserves existing flow; Random is selectable.
- Floating timestamped greeter/proctor chat includes unread count, typing indicator and keyword replies. Exam reminders configurable off/3 minutes/1 minute; strict mode defaults off and simulates revocation at 3 warnings. Warnings survive reload within the tab.
- Build PASS and unit tests 55/55 PASS. New browser cases cover webcam rejection, mobile-only ID retake, QR switching, room scan and strict/non-strict warnings. Initial warning-clock fixture corrected; final full browser run pending. Room scan screenshot visually inspected against reference page 14.
- No edits to docs/reference or src/data/exams; no commit. Physical-phone LAN/certificate validation remains manual; chat and room-scan completion are simulated, with no image/video recognition.
- Final verification: npm run build PASS; npm test 55/55 PASS; npx playwright test 22/22 PASS (36.1s, exit 0), including all existing approve-path tests. Milestone 5 complete; real-phone smoke test remains manual.

## Milestone 7 in progress (2026-12-07)
- Started advanced question types, configurable demo exam, calculator/whiteboard, scoring and browser coverage. Preserve reference files and SAA-C03 bank; no commit. Verification pending.
- Implemented M7: backward-compatible single/multi inference; ordered and categorized drag/drop with keyboard Move to; Yes/No and sentence dropdown hotspots; shared scenario tabs and three case sub-questions with leave warning and persisted section locks. All-or-nothing scoring and readable advanced answers in reports.
- Added src/data/exams/index.ts config and demo-advanced.json (10 original AWS/Azure practice questions, 30 minutes); dashboard picker drives count, duration, title, pass threshold and restoration. Existing SAA-C03 attempts remain compatible.
- Added AdvancedQuestion.tsx and ExamTools.tsx: draggable Standard calculator with keyboard arithmetic/memory/basic functions; whiteboard pen, eraser, clear and per-attempt sessionStorage. Updated App.tsx, exam.ts and styles.css; added advanced unit and browser tests. Reference CBT question/calculator pages and generated drag/drop/case screenshots inspected.
- Build PASS; unit tests 67/67 PASS. Browser demo passes, final regression suite result pending. No edits to docs/reference or src/data/exams/saa-c03.json; no commit.
- Final verification: npm run build PASS (also rebuilt by Playwright); npm test 67/67 PASS; npx playwright test 23/23 PASS (51.1s, exit 0). Milestone 7 complete. No requested features left unfinished; physical touch-device validation was not performed.

## Milestone 8 in progress (2026-12-07)
- Started client-side face/audio/browser monitoring, M5 warning integration, incident report, strict revocation and deterministic tests. Preserve reference/exam JSON; no commit. Verification pending.
- M8 completed (Claude, finishing Codex work): fixed build (removed `@mediapipe/tasks-vision/package.json` import; version pinned to exact 1.3.0 in package.json and `TASKS_VISION_VERSION` constant in src/face-detector.ts); fixed mojibake "?" dashes in App.tsx report; added DEV-only `window.__proctorFakeDetector` to skip real camera/model in tests; updated strict test to use the "Proctoring monitor" select. Added tests/proctor-rules.test.ts (5 cases) and tests/monitor.spec.ts (tab switch, fullscreen exit, strict revocation via injected no-face + incident log).
- Final verification: npm run build PASS; npm test 72/72 PASS; npx playwright test 26/26 PASS. Note: "mobile retake" spec was flaky once under full-suite load, passed alone and on rerun. Real MediaPipe model/webcam detection is not exercised by automated tests; needs a manual check.

## Milestone 9 (2026-12-07)
- Banks (original, self-written; domain labels = official exam-guide domains): AIF-C01 27, CLF-C02 26, AZ-900 26 (incl. 2 hotspot + 2 dragdrop), AI-900 26 (3 hotspot + 2 dragdrop), GCP-CDL 27. JSON in src/data/exams/*.json, imported via src/data/exams/banks.ts (kept out of index.ts so Playwright/Node can import index.ts without JSON import attributes). Configs + domains + passPercent (CDL 70%) in index.ts.
- Rule: examPlan(config, bankSize) -> uses all questions when bank < configured count and scales minutes proportionally (rounded). Shown on dashboard banner (role=note), details table, NDA, and score report. restoreState takes bankSizes for validation.
- Delivery select (OnVUE online / Test center) on dashboard, persisted in localStorage `certiprep.delivery`. src/TestCenter.tsx: arrival checklist, signature canvas, optional webcam photo, SVG palm-vein illustration + simulated scan, admin rules, escort. Test-center exam: no ProctorMonitor/chat/warnings/strict revocation; ExamTools shows erasable Noteboard (textarea, sessionStorage) instead of Whiteboard.
- History: src/history.ts (key `certiprep-vue.history`, version 1, cap 100, invalid entries dropped, corrupt data ignored), saved when an attempt completes (id = examId-startedAt, idempotent). src/HistoryPage.tsx: table, inline SVG sparkline (% correct, 70% guide line), weakest domains. Sidebar button "Practice history".
- Score report: delivery, % correct, pass rule, plus "All questions and explanations" section.
- Tests: tests/banks.test.ts, tests/history.test.ts, tests/testcenter.spec.ts. Results: build PASS; npm test 96/96 PASS; playwright 27/27 PASS.
- Lesson: PowerShell 5.1 Get-Content -Raw/Set-Content round-trips mangle UTF-8 (mojibake); use Edit tool or [IO.File] with UTF8 encoding.
## Milestone 10 (2026-12-07)
- Perf: banks loaded via src/bank-loader.ts (dynamic import per bank, SAA-C03 fetched as ?url asset); App now takes `banks` prop. MediaPipe imported dynamically in face-detector.ts. CheckIn/SystemTest/TestCenter/HistoryPage/MobileCheckIn are React.lazy with Suspense inside App (so App state still commits/persists) and idle preload (`preloadScreens`). Main chunk 583 kB -> 293.6 kB (gzip 92.6 kB); no chunk warning.
- Robustness: src/ErrorBoundary.tsx (Return to dashboard, keeps saved attempt). PracticeSettings: "Reset all practice data" with inline alertdialog confirm (Esc/Cancel restore focus), clears certiprep* keys in local/sessionStorage.
- PWA: vite-plugin-pwa (generateSW, manifest short_name "P | Sim", display fullscreen, public/icon.svg). Precaches UI + banks; denylist /m/, /__*, speedtest files. SW registered only in PROD and not on /m/ pages.
- A11y: focus moves to h1 after lazy screen change; focus-visible on selects/links/tabindex; global prefers-reduced-motion; contrast fixes (brand-caption, text-link, checkin eyebrow, inactive stepper header #767676). tests/a11y.spec.ts uses @axe-core/playwright (wcag2a/aa) on dashboard, system test, check-in step 1, exam question, review, report; fails on serious/critical. Also tests reset + manifest/sw.
- Visual: header 60px, smaller brand, page title semibold 25px, Open Sans/Segoe UI stack (compared with onvue p03/p05 and CBT tutorial p05).
- README rewritten in Vietnamese (run, HTTPS phone check-in, PWA install, settings, banks, limitations).
- Results: build PASS (no chunk warning); npm test 96/96 PASS; playwright 33/33 PASS.
- Lesson: a lazy component directly inside App with Suspense only in main.tsx suspends App itself, so its persistence effect never runs before reload; keep Suspense inside the screen branch.
Fact-check 132 câu tự viết: không sai đáp án; đã cập nhật tên dịch vụ (Bedrock Agents/Guardrails, Microsoft Foundry, Cloud Run functions, Config Sync); clf-24 cần kiểm tra gói Support AWS mới.

## Project completion sprint 1 (2026-12-08)

- Added same-origin Node runtime, SQLite accounts, session cookies, server-side authorization and account-scoped browser storage. Registration, sign-in and sign-out now run in the main portal.
- Independent QA passed. Verified SQLite persistence, permission checks, session revocation, 97 unit cases, the account portal, and same-origin production QR pairing with a separate mobile browser context.
- Next sprint moves attempts, deadlines, grading and candidate history to the API.

## Project completion sprint 2 (2026-12-08)

- Added server-owned attempts, frozen question/config snapshots, optimistic concurrency checks, deadlines, submission, revocation and grading. Added account history, explicit legacy-summary import, an interactive tutorial and a distinct CertiPrep portal header.
- Replaced the unverified SAA-C03 pool with 65 original scenarios and added 25 original AI-102 items. Production no longer serves question banks as assets.
- Independent QA passed. Verified 103 unit and 8 integration cases, cross-browser resume, concurrent edit recovery, reopening reports while another exam is active, and all candidate workflows. Admin and telemetry follow in Sprint 3.

## Project completion sprint 3 (2026-12-08)

- Added admin user search, separated activity and audit views, session revocation, protected last active admin, transactional role changes and append-only audit.
- Added W3C trace headers and optional OTLP/HTTP export. Browser automation confirmed one trace spans the browser, Node API and SQLite. Added role-specific grants, exact-origin validation and temporary acknowledged media on the same-origin mobile relay.
- Independent QA passed with 104 unit tests and targeted browser evidence for admin, relay and tracing. Production packaging and final regression follow in Sprint 4.

## Project completion sprint 4 (2026-12-08)

- Added a non-root Node 24 production image, hardened Compose service with a persistent SQLite volume, CI checks, and a manually approved GHCR release workflow. Removed the obsolete split Vercel and Render configurations. GitHub-hosted jobs and remote rollout were not executed locally.
- Made auth changes and their audit events atomic. Updated CertiPrep branding across the portal, check-in, system test and installable app. Enabled portable Chromium as the browser test default.
- A fresh dashboard uses two exam API calls instead of seven bank downloads. Exam progress updates omit immutable question content. Integration verification showed a 65-question progress response under one-fifth of the initial snapshot size.
- Final results: production build passed, 104/104 unit tests, 19/19 integration tests, 41/41 Chromium browser cases, and 41/41 Edge cases at the prior Sprint 3 gate. Current browser evidence includes `test-results/dashboard.png`, `test-results/exam.png`, and `test-results/mobile-complete-passport.png`. Media uses deterministic simulated fixtures.
- Final Docker smoke passed as UID 1000 with healthy HTTP response and persistent session, account and active attempt after restart and container replacement. Compose validation and `actionlint` passed.
- Final independent QA passed (9/10). A physical phone with an external HTTPS proxy and a hosted deployment are outside this local verification.

## Administration and monitoring follow-up (2026-12-08)

- Added an audited local command to promote an existing active account without changing its password. Promotion revokes the old session.
- Added a responsive overview with account, session and exam counts, hourly activity, API traffic and approximate p95, server errors, memory and uptime. User and audit lists use indexed cursor pagination. The API sample window is process-local.
- Verified 104 unit tests, 21 integration tests, and the 41-case Chromium regression suite. Rechecked the final mobile management and audit layout at 320–360 CSS pixels. Synthetic verification with 10,000 candidates and 50,000 audit rows returned stable pages and correct totals. No concurrency capacity is implied by that data-volume check.

## Local concurrency and course catalog (2026-12-08)

- Candidate landing now lists all eight available practice banks with course code, question count, and configured duration. The selected course retains the existing check-in and delivery options.
- Ran `node scripts/load-local.mjs` on a Windows i7-1185G7 host with four cores and eight logical processors. Used a temporary file-backed SQLite database, a separate server process, and synchronized HTTP waves. Each candidate answered 12 of 65 questions. The distinct synthetic client addresses isolated the shared four-hash concurrency guard from the per-address login limit.

| Candidates | Initial login success / 429 | Login complete after batches | Start p95 | Save/navigation p95 | Submit p95 | Graded |
|---:|---:|---:|---:|---:|---:|---:|
| 10 | 4 / 6 | 0.69 s | 44 ms | 29 ms | 30 ms | 10 |
| 25 | 4 / 21 | 1.65 s | 54 ms | 49 ms | 49 ms | 25 |
| 50 | 4 / 46 | 3.41 s | 115 ms | 85 ms | 112 ms | 50 |
| 100 | 4 / 96 | 6.71 s | 210 ms | 160 ms | 219 ms | 100 |

- All 4,255 navigation and answer writes succeeded. At 100 candidates, 2,300 writes completed in 3.79 seconds across synchronized rounds. No 5xx occurred. This short loopback scenario does not establish a sustained capacity limit.
- The monitor returned HTTP 200 for 81 of 81 concurrent samples, p95 111 ms and peak 100 active exams. It counted 169 HTTP 429 responses and 0 errors. The browser displayed the observed throttled total. Handler p95 of at most 10 ms did not include queue time and must not be used for an end-to-end latency objective.
- An intentionally competing SQLite writer held its write reservation for 315 ms. The application write and a subsequent monitor read took 350 ms and 295 ms respectively and both succeeded. The normal waves had no SQLite busy errors. A writer competing with synchronous SQLite can block the Node event loop until the lock releases or the busy timeout elapses.
- Practical warning thresholds for the same workload are repeated login 429 during real check-in, end-to-end write or submit p95 over 300 ms for several minutes, or any recurring SQLite busy errors. Review login admission and hashing capacity first if only login saturates. Investigate transaction duration and move to shared database/relay infrastructure before enabling multiple app instances.

## Authentication queue follow-up (2026-12-08)

- Password hashing remains capped at four concurrent operations. A bounded FIFO buffers up to 128 pending authentication operations for up to 20 seconds. Disconnects remove pending entries, and any already running hash retains its slot until complete. Per-address and per-email login throttles remain unchanged.
- The 100-client wave completed in 6.20 seconds, with end-to-end p95 5.92 seconds and no client retries. All 100 signed in and submitted successfully. Comparing with the previous run, initial 429s decreased from 96 to zero. The login limit test still permitted only 30 requests from a single address in the configured window.
- Dashboard metrics reported a peak of 96 queued logins, observed four active password checks at most, and returned the current queue to zero. All 83 monitor samples succeeded. Across the four waves, all 185 attempts were graded and no 429 or 5xx responses occurred.

## PostgreSQL local verification (2026-12-08)

- PostgreSQL 17 ran locally in Docker with separate databases per test suite. The full Chromium suite passed 41 tests. The HTTP integration verified session and result persistence after restarting the runtime. The import tests verified SQLite and WAL preservation, audit continuity, and rollback on error, using synthetic data.
- The 100-user PostgreSQL wave finished all logins in 6.82 seconds with login p95 of 6.42 seconds. Start p95 was 1.14 seconds, save p95 was 367 ms, and submit p95 was 185 ms. All 2,300 navigation and answer writes succeeded, and all 100 submissions were graded.
- The admission queue peaked at 96 waiting and four hashes running. It returned to zero. All 88 monitor samples returned HTTP 200, with p95 of 132 ms. Across the four waves, all 185 exams were graded with zero 429s and zero 5xx. The load script confirmed the dashboard numbers in Chromium.
- A competing PostgreSQL transaction held a single attempt row for 314 ms. The application write completed in 325 ms, and the monitor returned during the lock in 24 ms. This deliberately induced contention test does not establish a sustained capacity limit.
- Supabase MCP returned `USER_NOT_LOGGED_IN`. The hosted project still needs confirmation. Local measurements use loopback and synthetic source IPs. They do not measure Supabase, WAN latency, or cohorts sharing an address.

## Cloudflare Edge local migration (2026-12-08)

- React/Vite runs through the Pages Function and its Worker service binding inside Miniflare. D1 holds accounts, sessions, exam state, results and audit. The admin exports a private R2 report. Per-owner Durable Objects carry short-lived mobile check-in WebSockets.
- Synthetic import tests verified rollback, safe repeat, exact row reconciliation, and real password/session compatibility after reopening D1. The existing SQLite snapshot imported into local D1 with one account, one session row, zero attempts and legacy results, and three audit entries. A new process returned `already_imported` and the running Edge server reported `database: d1`.
- Windows Chromium passed all 41 applicable Edge checks, with one Node-only OTLP exporter test skipped. Tests covered the full 65-question exam, phone check-in, admin mobile layout, trace links in audit, and an actual R2 download restricted to administrators.
- The Workerd Windows load run observed 70 successful distinct-IP logins and 30 socket errors in the 100-user wave. All 70 who logged in completed and were graded. All 91 admin samples returned HTTP 200. The separate shared-IP test enforced 30 successful logins and 70 HTTP 429 responses. The FIFO admission test confirms four available slots, queued arrivals, cancellation, and metrics draining to zero.
- Before switching the load driver to fresh HTTP/1.1 sockets, the 100-user Linux Docker run returned 58 successful distinct-IP logins and 42 socket errors. The revised driver uses one connection per request and no login, start, save or submission retries.
- The final 100-user wave signed in 100/100 in 19.975 seconds (p95 19.964 seconds), started 100/100 (p95 1.206 seconds), saved 2,300/2,300 changes (p95 1.687 seconds), and graded 100/100 submissions (p95 1.192 seconds). The auth queue peaked at 67 and drained to zero, with a limit of four password checks. There were no HTTP 429 or 5xx responses on the distinct-IP wave.
- All 27 monitor samples returned HTTP 200, with client p95 of 1.835 seconds and a maximum of 18.963 seconds. The isolated shared-IP run returned 30 HTTP 200 and 70 HTTP 429 responses. These results describe loopback Workerd emulation and the stated transport. The earlier socket resets and monitor stalls remain relevant to production verification.
- Final regression checks passed 104 unit tests, 37 integration tests including local PostgreSQL, 41 applicable Edge Chromium tests, and the production bundle build.

## Admin console and Cloudflare staging (2026-12-08)

- The redesigned console prioritizes active exams, login capacity, 429 and 5xx, chart history, freshness, and browser-observed latency beside handler p95. Users, Exams and Audit support focused filters and keyboard-accessible detail panels. R2 reports remain admin-only.
- D1 migration 0002 adds bounded Unicode account search, filters and audit/attempt lookup. The rare-name test used one D1 query and read fewer than 150 rows in a fixture of 1,501 accounts.
- The focused Edge Chromium suite passed 3/3. The full Edge Chromium suite passed 42 cases, with the Node-only OTLP test skipped. Independent Sprint 1 QA passed.
- Independent Sprint 2 QA passed. Final integration ran 39/39 cases including PostgreSQL. The 100-user workload signed in and graded every candidate in its respective phase, saved 2,300/2,300 changes, and recorded zero HTTP 429 or 5xx on distinct addresses. Login finished in 21.808 seconds. The queue peaked at 69 and returned to zero. All 27 monitor samples returned HTTP 200, with p95 3.419 seconds and a maximum of 17.926 seconds. The separate shared-IP workload returned 30 HTTP 200 and 70 HTTP 429.
- Wrangler authenticated against the user-selected account. Initial read-only R2 preflight returned 10042. The user activated R2, the second preflight passed, and the staging Pages, Worker, D1, private R2 and Durable Objects were deployed. Both D1 migrations and the synthetic HTTPS/Chromium smoke suite passed. See [the staging runbook](../cloudflare-staging.md).
- The `certiprep` Pages project was Direct Uploaded as the primary sample URL on the same staging backend. Verified sample identities and attempt records across both domains, as well as submissions, phone pairing and Chromium rendering on the new URL. The existing `certiprep-staging` project remains available.
- Added optional Cloudflare Turnstile on the Worker-backed signup and sign-in flows, with server validation for the current hostname and action. Local tests exercise rejection, expiry, fresh proof and both protected routes. Hosted activation requires a Managed widget and its two Worker bindings.
