# Progress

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
