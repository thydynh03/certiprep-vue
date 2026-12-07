# CertiPrep VUE

Trình mô phỏng để luyện giao diện và quy trình thi Pearson VUE / OnVUE (thi online và thi tại trung tâm). Thương hiệu "P | Sim" là giả. Ứng dụng **không liên kết với Pearson VUE, AWS, Microsoft hay Google** và không dùng logo thật. Mọi câu hỏi đều tự viết để luyện tập, không phải câu hỏi thi thật.

## 1. Cài đặt và chạy

Cần Node.js 22.12 trở lên (đã kiểm tra với Node 24).

```sh
npm install
npm run dev          # http://localhost:5173 (dev server, có relay điện thoại và speed test)
npm run build        # build production vào dist/
npm run preview      # chạy bản build
npm test             # unit test (Vitest)
npx playwright test  # e2e + kiểm tra accessibility (axe), dùng Microsoft Edge
```

## 2. Check-in bằng điện thoại (cần HTTPS)

Trình duyệt điện thoại chỉ cho dùng camera trên HTTPS, nên khi muốn chụp ảnh ID/khuôn mặt/phòng bằng điện thoại thật:

1. Máy tính và điện thoại cùng mạng Wi-Fi (LAN).
2. Chạy `npm run dev:https`. Vite tạo chứng chỉ tự ký.
3. Mở trang trên máy tính, vào check-in, bước "Mobile check-in" sẽ hiện mã QR. Nếu máy có nhiều card mạng, chọn đúng địa chỉ LAN (thường là `192.168.x.x`) trong danh sách.
4. Quét QR bằng điện thoại, chấp nhận cảnh báo chứng chỉ tự ký, cho phép camera.
5. Ảnh đi qua server local, hết hạn sau 30 phút, không gửi ra ngoài.

Không có điện thoại thì chọn "Use webcam" để làm toàn bộ check-in bằng webcam.

## 3. Cài như ứng dụng (cửa sổ riêng, kiểu secure browser)

Bản build có PWA manifest và service worker. Mở bản `npm run preview` (hoặc bản đã deploy) trong Edge/Chrome, chọn **Install app** trên thanh địa chỉ. Ứng dụng mở trong cửa sổ riêng, toàn màn hình. Giao diện thi và ngân hàng câu hỏi chạy được khi offline; speed test (Cloudflare) và relay điện thoại vẫn cần mạng.

## 4. Thiết lập luyện tập (Practice settings trên dashboard)

- **Exam**: chọn đề. **Delivery**: OnVUE online hoặc Test center (check-in tại trung tâm: chữ ký, ảnh, quét tĩnh mạch lòng bàn tay mô phỏng).
- **Greeter scenario**: duyệt ngay, ngẫu nhiên có trọng số, hoặc kịch bản yêu cầu chụp lại ảnh / quét phòng.
- **Proctor message frequency**: tắt, 3 phút/lần, hoặc 1 phút/lần.
- **Proctoring monitor**: Off / Warn / Strict. Dùng webcam và micro ngay trên máy (MediaPipe, tải model khi bật), phát hiện rời tab, thoát toàn màn hình. Strict thu hồi bài thi sau 3 cảnh báo.
- **Reset all practice data**: xoá toàn bộ lượt thi, lịch sử, tiến độ check-in và thiết lập trong trình duyệt này (có hộp xác nhận).
- **Practice history** (thanh bên trái): bảng điểm, biểu đồ % đúng, các domain yếu nhất.

Nút "run the system test" kiểm tra camera, micro, tốc độ mạng và ứng dụng cần tắt, giống bước System Test của OnVUE.

## 5. Ngân hàng câu hỏi

| Mã | Đề | Ghi chú |
|---|---|---|
| SAA-C03 | AWS Solutions Architect Associate | 65 câu/lượt, 130 phút |
| DEMO | Các dạng câu hỏi nâng cao | kéo thả, hotspot, case study |
| AIF-C01, CLF-C02 | AWS AI Practitioner, Cloud Practitioner | khoảng 26–27 câu |
| AZ-900, AI-900 | Microsoft Azure Fundamentals, Azure AI Fundamentals | có hotspot, kéo thả |
| GCP-CDL | Google Cloud Digital Leader | đạt 70% |

Khi ngân hàng ít câu hơn số câu của đề thật, ứng dụng dùng toàn bộ câu và giảm thời gian theo tỉ lệ (hiển thị trên dashboard). File JSON nằm ở `src/data/exams/`; mỗi đề được tải thành một chunk riêng. Nhập lại SAA-C03: `npm run import:saa`.

## 6. Hạn chế đã biết

- Đây là mô phỏng: không có giám thị thật, greeter/chat là kịch bản, quét phòng không nhận diện hình ảnh.
- Phát hiện khuôn mặt chỉ ước lượng (lệch tâm thay cho "nhìn ra ngoài"); trình duyệt không chặn được chụp màn hình của hệ điều hành.
- Check-in bằng điện thoại thật cần HTTPS tự ký và cùng LAN; chưa kiểm thử tự động trên điện thoại thật.
- Dữ liệu chỉ lưu trong trình duyệt (localStorage/sessionStorage), không đồng bộ giữa máy.
- Không phải bản sao giao diện chính thức; bố cục chỉ dựa trên tài liệu hướng dẫn công khai.

## Deploy

Frontend tĩnh chạy trên **Vercel**, relay WebSocket cho check-in bằng điện thoại chạy trên **Render**. Khi chạy `npm run dev`, mọi thứ vẫn như cũ (relay và `/__lan` nằm trong Vite dev server).

### 1. Relay trên Render

- Dùng `render.yaml` ở gốc repo (Blueprint), hoặc tạo Web Service thủ công:
  - Root Directory: `server`
  - Build Command: `npm install`
  - Start Command: `npm start`
  - Health Check Path: `/healthz`
  - Plan: Free
- Biến môi trường: `ALLOWED_ORIGINS` = danh sách origin frontend, phân tách bằng dấu phẩy, ví dụ `https://certiprep.vercel.app`. `localhost` luôn được cho phép.
- Kiểm tra: `https://<tên-service>.onrender.com/healthz` trả về `ok`. Gói free sẽ ngủ khi không dùng, lần kết nối đầu có thể chậm khoảng 30–60 giây.
- Chạy thử cục bộ: `cd server && npm install && npm start` (mặc định cổng 8787, đổi bằng `PORT`).

### 2. Frontend trên Vercel

- Import repo, framework Vite. `vercel.json` đã đặt build `npm run build`, output `dist` và rewrite mọi route không phải file (ví dụ `/m/<session>`) về `/index.html`.
- Biến môi trường: `VITE_RELAY_URL=wss://<tên-service>.onrender.com` (xem `.env.example`). Biến này được nhúng lúc build, đổi xong phải deploy lại.
- Khi deploy, mã QR dùng `window.location.origin + /m/<session>` và ẩn danh sách chọn IP LAN.
- Nếu không đặt `VITE_RELAY_URL`, tùy chọn "Use mobile phone" hiện thông báo chưa cấu hình relay; cách dùng webcam vẫn hoạt động bình thường.
