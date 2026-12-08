# CertiPrep VUE: kế hoạch dự án

Kế hoạch này ghi lại thiết kế ban đầu của bản mô phỏng. Xem [README](../README.md) để chạy phiên bản hiện tại với tài khoản, SQLite, Docker và CI/CD, cùng [nhật ký tiến độ](memory/PROGRESS.md) để đối chiếu thay đổi.

> Mô phỏng trải nghiệm thi **Pearson VUE (tại trung tâm)** và **OnVUE (thi online có giám thị)** cho các chứng chỉ **AI / Cloud**
> (AWS, Azure/Microsoft AI, Google Cloud). Mục tiêu: quen tay giao diện, quy trình check-in, system test và các luật lệ
> **trước** ngày thi thật, để không bị bất ngờ hay mất thời gian.

Ngày lập: 2026-12-07

---

## 1. Tên dự án

**CertiPrep VUE**: "Cert" (chứng chỉ Cloud/AI) + "Prep" + "VUE" (hệ thống thi).
Thư mục: `E:\templates\certiprep-vue`

Tên khác có thể dùng: *CloudProctor Sim*, *ExamDay Cloud*, *AI-Cert Rehearsal*.

> ⚠️ **Lưu ý pháp lý:** "Pearson", "VUE", "OnVUE" là thương hiệu của Pearson. Bản dùng cá nhân có thể bắt chước bố cục,
> màu sắc và luồng. **Không** nhúng logo thật. Dùng logo giả "P | Sim" và ghi rõ "Practice simulator, not affiliated with Pearson VUE"
> ở footer. Nếu sau này public, nên đổi màu nhấn và tên hiển thị.

---

## 2. Tài liệu tham chiếu đã thu thập

Nằm trong `docs/reference/`:

| File | Nội dung |
|---|---|
| `pdf/onvue-setup-and-checkin.pdf` | **Quan trọng nhất.** Hướng dẫn chính thức Pearson VUE (2020), có ảnh chụp từng màn hình check-in: OnVUE Setup 1–5 → Mobile Check-in 1–4 → Final Steps 1–4 |
| `pdf/onvue-system-test.pdf` | Luồng "system test required", màn hình system test trong ngày thi |
| `pdf/onvue-tips-cfa.pdf` | Mẹo: khung giờ check-in, headshot, ảnh phòng, luật trong phòng |
| `pdf/vue-cbt-tutorial-iia.pdf` | Tutorial giao diện thi Pearson VUE: NDA, đồng hồ, Next/Previous, Calculator TI-108, Flag, Review Screen, End Exam |
| `pdf/vue-exam-tutorial-abmgg.pdf` | Tutorial giao diện thi (flag, review, navigation) |
| `pdf/_text.txt` | Text trích từ tất cả PDF (dùng Grep, không đọc nguyên file) |
| `images/pdf-pages/*.png` | **57 ảnh** trang PDF có ảnh chụp màn hình thật (render 110 dpi) |
| `images/01_hqdefault.jpg`, `02_…webp` | Thumbnail video và ảnh bài blog về system test |

Ảnh chụp trực tiếp từ OnVUE không có trên web công khai (Pearson không phát hành), nên **các PDF trên là nguồn hình ảnh chính xác nhất**.
**Bổ sung bằng tay (rất nên làm):** chạy system test thật ở `https://system-test.onvue.com/` (miễn phí, không cần đặt lịch) và tự chụp
từng màn hình bỏ vào `docs/reference/images/real/`. Pearson cũng có "Demo exam" trên trang chủ để xem giao diện thi.

---

## 3. Luồng thật cần mô phỏng (từ tài liệu)

### A. Trước ngày thi
1. **Dashboard / Online Exam Details** (header trắng, logo Pearson|VUE, thanh xanh teal `#007a9c`, sidebar icon bên trái).
   Banner cam: *"We highly recommend that you run the system test…"*. Bảng Description / Details / Order Information, nút **Begin Exam**.
2. **System test** (máy tính):
   - Kiểm tra **Microphone** (thanh âm lượng nhảy theo giọng nói)
   - **Internet connection / Speed** (Pearson yêu cầu ~6 Mbps xuống / 2 Mbps lên, kết nối ổn định; khuyên dùng dây mạng, tắt VPN)
   - **Webcam** (xem được hình, độ phân giải tối thiểu 640×480)
   - Hệ điều hành, độ phân giải màn hình, chỉ 1 màn hình
   - Tải và chạy **OnVUE app** → "secure browser" quét **ứng dụng đang chạy phải đóng** (Teams, Discord, OneDrive, VPN, máy ảo…)
   - Kết quả: ✅ / ❌ cho từng mục, nút thử lại từng mục
   - Trải nghiệm luôn **check-in và câu hỏi mẫu giả lập**

### B. Ngày thi: check-in (mở từ 30 phút trước đến 15 phút sau giờ hẹn)
**OnVUE SETUP (1–5)**: Begin Exam → đồng ý điều khoản (Admission Policy, Privacy) → tải/chạy OnVUE → nhập **Access code** →
system test trong ngày (nếu chưa có kết quả đạt) → đóng app bị cấm.

**MOBILE CHECK-IN (1–4)**: hiện **QR code + link + gửi SMS** → trên điện thoại:
1. **Headshot** (ảnh selfie, nền trơn, đủ sáng)
2. **Photo ID** (hộ chiếu: 1 mặt; CCCD/bằng lái: trước + sau)
3. **Workspace photos ×4**: trước, sau, trái, phải bàn thi
4. "Mobile check-in complete" → cất điện thoại ngoài tầm tay

**FINAL STEPS (1–4)**: máy tính nhận ảnh → **Wait for proctor / greeter** (hàng đợi, có thể vài phút) → greeter duyệt ảnh, có thể yêu cầu
**quét phòng bằng webcam** và qua **chat** → launch exam.

### C. Trong bài thi (giao diện Pearson VUE CBT)
- **NDA + Tutorial** (thường có giới hạn thời gian; không trả lời NDA thì mất bài)
- Thanh trên: tên thí sinh, **Time Remaining** (đếm ngược), **Question X of Y**, nút **Flag for Review**
- Thân: đề bài, đáp án radio (chọn 1) / checkbox ("Choose TWO"), có thể có exhibit, drag & drop, hotspot (Azure)
- Thanh dưới: **Previous**, **Next**, **Review** (một số exam: **Calculator**, **Whiteboard** thay giấy nháp với OnVUE)
- **Review Screen**: lưới câu hỏi, lọc **All / Incomplete / Flagged**, "Review All / Review Incomplete / Review Flagged", **End Review**
- **End Exam** → xác nhận 2 lần → khảo sát → **score report** (Pass/Fail, thang điểm, ví dụ AWS: 100–1000, đạt 700; Microsoft: đạt 700)
- Các tình huống OnVUE: **chat giám thị** (pop-up), cảnh báo "please keep your face in view", "do not read aloud", mất mạng → reconnect,
  **không được đứng dậy / ra khỏi khung hình**, không có nghỉ giữa giờ (trừ chương trình cho phép).

### D. Thi tại trung tâm (Pearson VUE test center)
Mô phỏng nhẹ: sign-in → chụp ảnh / chữ ký / vân tay (giải thích bằng text và ảnh minh họa) → tủ đồ → vào phòng → cùng giao diện thi như mục C
(không có webcam/chat). Chủ yếu là **checklist + video/ảnh minh họa**.

---

## 4. Phạm vi sản phẩm (MVP → mở rộng)

| Module | Mô tả | Kỹ thuật |
|---|---|---|
| **M0 Shell** | Layout giống dashboard Pearson VUE, router, theme màu, footer disclaimer | Vite + React + TS, Tailwind |
| **M1 System Test** | Mic (đo dB thật), webcam (preview thật), **speed test thật** (download/upload file mẫu, đo ping/jitter), độ phân giải, số màn hình (`window.screen.isExtended`), trình duyệt/OS, "đóng ứng dụng" (giả lập danh sách app bị cấm, vì web không đọc được process) | `getUserMedia`, `AudioContext` analyser, `fetch` + timing, `navigator.connection`, Screen Details API |
| **M2 Check-in** | Đủ 13 bước Setup / Mobile / Final, stepper giống ảnh thật; chụp headshot, ID, 4 ảnh phòng **bằng webcam** hoặc **điện thoại qua QR** | `canvas` capture; QR (`qrcode`); điện thoại kết nối qua LAN WebSocket |
| **M3 Proctor sim** | Màn hình chờ greeter (hàng đợi giả lập 30s–3ph), greeter "từ chối" ảnh ngẫu nhiên để luyện chụp lại, chat pop-up có kịch bản, yêu cầu quét phòng 360° | state machine, kịch bản JSON |
| **M4 Exam UI** | NDA, tutorial, câu hỏi (single/multi/drag-drop/hotspot/case study), flag, review screen, calculator, whiteboard, timer, end exam, score report | React state, `localStorage` lưu tiến độ |
| **M5 Proctoring rules** | Phát hiện vi phạm như OnVUE: rời khung hình (face detection), nhiều khuôn mặt, nói to (mic), thoát fullscreen, đổi tab → cảnh báo / "exam revoked" | MediaPipe Face Detection, `visibilitychange`, Fullscreen API |
| **M6 Question banks** | Bộ đề mẫu do mình tự viết cho AWS (CLF-C02, AIF-C01, SAA-C03), Azure (AZ-900, AI-900, AI-102), GCP (CDL) — định dạng JSON | `data/exams/*.json` |
| **M7 Test center mode** | Checklist + ảnh minh họa quy trình tại trung tâm | trang tĩnh |
| **M8 Báo cáo** | Lịch sử luyện tập, thời gian check-in mỗi lần, lỗi hay gặp | `localStorage` / IndexedDB |

**Không làm:** tải câu hỏi thật hay "dump" đề (vi phạm NDA); dùng logo thật của Pearson.

---

## 5. Kiến trúc

```
certiprep-vue/
├─ apps/web/                 # Vite + React + TS (desktop: dashboard, system test, check-in, exam)
│  ├─ src/features/systemtest/
│  ├─ src/features/checkin/   # stepper Setup / Mobile / Final
│  ├─ src/features/proctor/   # greeter, chat, warnings
│  ├─ src/features/exam/      # CBT UI: question, flag, review, calculator, whiteboard
│  └─ src/data/exams/*.json
├─ apps/mobile-checkin/      # trang mobile mở qua QR (cùng repo, route /m/:session)
├─ server/                   # Node nhỏ: WebSocket relay ảnh mobile → desktop, file mẫu cho speed test
└─ docs/ (PLAN, reference, memory)
```

- Chạy local: `npm run dev -- --host` → điện thoại cùng Wi-Fi quét QR (`http://192.168.x.x:5173/m/abc`).
  Camera trên điện thoại cần HTTPS → dùng `vite-plugin-mkcert`.
- Speed test: server trả file 10–25 MB cho download, nhận POST cho upload; ping bằng WebSocket round-trip.
- Không backend lưu trữ: mọi thứ nằm ở trình duyệt.

---

## 6. Lộ trình (mỗi milestone = 1 phiên làm việc)

| # | Milestone | Kết quả nghiệm thu |
|---|---|---|
| 1 | Scaffold + Shell + Dashboard "Online Exam Details" | Dashboard giống ảnh `onvue-setup-and-checkin_p03.png` ≥90% |
| 2 | System Test (mic, cam, mạng, màn hình, app bị cấm) | Đo được thật; hiện ✅/❌; nút thử lại từng mục |
| 3 | Check-in desktop (Setup 1–5 + chụp bằng webcam) | Đủ bước, stepper đúng như PDF |
| 4 | Mobile check-in qua QR + WebSocket | Điện thoại chụp → ảnh hiện trên desktop |
| 5 | Greeter / proctor sim + chat + từ chối ảnh | 3 kịch bản: duyệt ngay / yêu cầu chụp lại / quét phòng |
| 6 | Exam UI lõi (NDA, câu hỏi, timer, flag, review, end, score) | Làm trọn 1 đề 65 câu AWS không lỗi |
| 7 | Câu hỏi nâng cao (multi, drag-drop, hotspot, case study) + calculator + whiteboard | Đủ dạng câu của Azure |
| 8 | Proctoring rules (face detection, fullscreen, tab) | Cảnh báo và revoke đúng luật |
| 9 | Bộ đề mẫu + Test center mode + lịch sử | ≥3 bộ đề, mỗi bộ ≥20 câu |
| 10 | Polish UI (so ảnh thật), a11y, đóng gói (có thể Tauri/Electron để mô phỏng "OnVUE app" toàn màn hình) | Checklist UI khớp ảnh tham chiếu |

---

## 7. Việc người dùng nên làm thêm

1. Chạy system test thật và chụp màn hình → `docs/reference/images/real/` (giúp khớp UI ~100%).
2. Vào trang Pearson VUE của chương trình (AWS / Microsoft) → **"Take a demo exam"**, chụp các màn hình thi.
3. Chọn chứng chỉ ưu tiên (ví dụ AIF-C01 hay AI-900) để làm bộ đề đầu tiên.
