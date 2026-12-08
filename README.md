# CertiPrep VUE

CertiPrep là trình mô phỏng để luyện quy trình Pearson VUE / OnVUE khi thi online hoặc tại trung tâm. Ứng dụng có nhận diện riêng và **không liên kết với Pearson VUE, AWS, Microsoft hay Google**. Bộ đề dành cho luyện tập. Xem [nguồn gốc ngân hàng câu hỏi](docs/question-bank-provenance.md).

## 1. Cài đặt và chạy

Cần Node.js 24 LTS để chạy SQLite tích hợp trong Node.

```sh
npm ci
npm run dev          # http://localhost:5173 (dev server, có relay điện thoại và speed test)
npm run build        # build production vào dist/
npm start            # chạy production tại http://127.0.0.1:8787, gồm cả API và tài nguyên đã build
npm test             # unit test (Vitest)
npm run test:integration # kiểm tra API HTTP và SQLite thật
npx playwright install chromium --only-shell
npm run test:e2e      # kiểm thử bằng Chromium và axe trên dev lẫn bản build production
```

Có thể đặt `CERTIPREP_BROWSER_CHANNEL=msedge` trước khi chạy Playwright để kiểm tra Microsoft Edge đã cài trên máy. Các bài kiểm thử sử dụng tài khoản mẫu và thiết bị media mô phỏng.

Đăng ký trong giao diện sẽ tạo tài khoản thí sinh. Để tạo quản trị viên đầu tiên, chạy `npm run admin:bootstrap -- admin@example.test "CertiPrep administrator"` và nhập mật khẩu khi được nhắc. Dùng cùng cấu hình cơ sở dữ liệu cho lệnh này và tiến trình ứng dụng. Mặc định dữ liệu lưu trong `data/certiprep.sqlite`.

### Cloudflare Edge local

React/Vite tạo thư mục `dist/` cho Pages. [Pages Function](functions/[[path]].js) dùng binding `CERTIPREP_API` để chuyển API và WebSocket cùng origin tới [Worker](edge/worker.mjs). Worker dùng D1 cho dữ liệu ứng dụng, R2 riêng tư cho báo cáo vận hành, và Durable Objects cho check-in lẫn hàng đợi xác thực. Admin có thể tải bản chụp số liệu dưới dạng JSON từ nút **Export report**.

```sh
npm ci
npm run build
npm run db:import:edge
npm run start:edge
```

Mở `http://localhost:8790`. Với cấu hình mặc định, trình nhập tạo bản sao từ `data/certiprep.sqlite` và ghi vào D1 local. Bản sao và dữ liệu D1, R2, Durable Objects nằm trong `data/edge-private/`, thư mục được loại khỏi Git. `CERTIPREP_EDGE_STATE` cho phép chọn thư mục dữ liệu riêng và `CERTIPREP_EDGE_PORT` đổi cổng. Dùng cùng thư mục khi nhập và khi khởi động. Trình nhập xác minh nội dung và từ chối đích đã có dữ liệu khác nguồn.

```sh
npm run test:edge
npx playwright install chromium --only-shell
npm run test:e2e:edge
npm run load:edge
npm run load:edge -- --100-only
```

Miniflare chạy Workerd và các binding ngay trên máy. Browser suite và load test dùng dữ liệu mẫu cách ly. Kịch bản Edge dùng kết nối HTTP/1.1 mới cho từng yêu cầu và ghi số lần mất kết nối riêng với HTTP 429 và 5xx. Giới hạn đăng nhập theo IP vẫn áp dụng, kể cả nhóm dùng chung NAT. Edge giữ trace ID giữa trình duyệt, phản hồi API và audit. Chế độ xuất browser span qua OTLP hiện có ở bản Node. [Kết quả tải và độ trễ monitor](docs/memory/PROGRESS.md#cloudflare-edge-local-migration-2026-12-08)

Admin Edge có Tổng quan vận hành, Lượt thi, Người dùng, Hoạt động và Nhật ký. Có thể tra theo mã lượt thi hoặc trace ID, lọc vai trò và trạng thái, kiểm tra chi tiết bằng bàn phím và xuất số liệu R2. Dashboard hiển thị thời gian từ trình duyệt và p95 trong API ở hai dòng riêng.

[Runbook staging Cloudflare](docs/cloudflare-staging.md) mô tả cách đóng gói và kiểm tra Pages, Workers, D1, R2 và Durable Objects trước khi triển khai.

### PostgreSQL và chuyển dữ liệu từ SQLite

Thiết lập `CERTIPREP_POSTGRES_URL` trong môi trường của Node để dùng PostgreSQL. React/Vite tiếp tục gọi API Node cùng origin. Ứng dụng giữ cơ chế tài khoản, phiên đăng nhập và RBAC hiện có.

1. Áp dụng các migration trong [supabase/migrations](supabase/migrations) bằng tài khoản quản lý schema. Các bảng nằm trong schema riêng `certiprep`. Tạo một role đăng nhập riêng cho Node và cấp membership `certiprep_runtime`. Role này có quyền thao tác dữ liệu theo nhu cầu ứng dụng và chỉ thêm bản ghi audit.
2. Tạm dừng tiến trình đang ghi vào SQLite. Đặt `CERTIPREP_POSTGRES_URL` cho tiến trình nhập bằng cấu hình của tài khoản quản lý schema, sau đó chạy lệnh bên dưới. Chọn thư mục sao lưu riêng có quyền truy cập hạn chế. Script kiểm tra số lượng và nội dung mỗi bảng trong cùng giao dịch, và từ chối nếu dữ liệu đích đã khác bản nguồn.

   ```sh
   node scripts/import-sqlite-postgres.mjs data/certiprep.sqlite /path/to/private-backup/snapshot.sqlite
   ```

3. Khởi động Node với URL của role runtime. Kết nối PostgreSQL từ xa dùng TLS có xác minh máy chủ. Kiểm tra `/healthz`, đăng nhập bằng tài khoản hiện có và xác minh quyền quản trị cùng lịch sử thi. Giữ bản SQLite và cấu hình cũ để quay lui trước khi cho phép ghi dữ liệu mới. Nếu đã có ghi mới trên PostgreSQL, đối chiếu các thay đổi trước khi quay lui.

### Kiểm thử PostgreSQL local

Các URL trong ví dụ sau dành riêng cho dữ liệu mẫu của bộ test. Dùng Docker để tạo PostgreSQL local và cài trình duyệt Playwright như ở trên.

```powershell
docker run --detach --name certiprep-pg-fixtures --publish 127.0.0.1:54327:5432 --env POSTGRES_DB=certiprep_fixture --env POSTGRES_USER=certiprep_fixture --env POSTGRES_PASSWORD=fixture-local-only postgres:17
docker exec certiprep-pg-fixtures pg_isready
$env:CERTIPREP_TEST_DATABASE_URL = 'postgresql://certiprep_fixture:fixture-local-only@127.0.0.1:54327/certiprep_fixture'
npm run test:postgres
npm run test:e2e:postgres
$env:CERTIPREP_LOAD_POSTGRES_URL = $env:CERTIPREP_TEST_DATABASE_URL
node scripts/load-local.mjs
```

Mỗi suite tạo database tạm riêng và áp dụng migration trước khi chạy. Suite Chromium bao phủ bản production, Vite và trace từ trình duyệt qua API đến PostgreSQL. PostgreSQL chia sẻ dữ liệu giữa các tiến trình Node. Hàng đợi đăng nhập, bộ đếm giới hạn, số liệu monitor và kết nối ghép nối điện thoại vẫn nằm trong từng tiến trình.

Khi ứng dụng đặt sau reverse proxy HTTPS, cấu hình `CERTIPREP_ORIGIN` thành origin công khai đầy đủ, ví dụ `https://practice.example.com`. Máy chủ dùng origin này để kiểm tra request ghi dữ liệu và bật cookie `Secure`. Thiết lập `CERTIPREP_HOST` và `PORT` để chọn địa chỉ bind. Dùng `npm start` để chạy tài khoản và API sau khi build.

## 2. Check-in bằng điện thoại (cần HTTPS)

Trình duyệt điện thoại chỉ cho dùng camera trên HTTPS, nên khi muốn chụp ảnh ID/khuôn mặt/phòng bằng điện thoại thật:

1. Máy tính và điện thoại cùng mạng Wi-Fi (LAN).
2. Chạy `npm run dev:https`. Vite tạo chứng chỉ tự ký.
3. Mở trang trên máy tính, vào check-in, bước "Mobile check-in" sẽ hiện mã QR. Nếu máy có nhiều card mạng, chọn đúng địa chỉ LAN (thường là `192.168.x.x`) trong danh sách.
4. Quét QR bằng điện thoại, chấp nhận cảnh báo chứng chỉ tự ký, cho phép camera.
5. Mã ghép nối có hiệu lực 3 phút. Ảnh tạm thời chuyển qua WebSocket cùng origin. Chỉ dùng ảnh mẫu hoặc ảnh có sự đồng ý để luyện tập.

Không có điện thoại thì chọn "Use webcam" để làm toàn bộ check-in bằng webcam.

## 3. Cài như ứng dụng (cửa sổ riêng, kiểu secure browser)

Bản build có PWA manifest và service worker. Sau `npm run build`, mở bản `npm start` (hoặc bản đã deploy) trong Edge/Chrome, đăng nhập và chọn **Install app** trên thanh địa chỉ. Ứng dụng mở trong cửa sổ riêng. Đăng nhập, speed test và relay điện thoại cần kết nối đến máy chủ tương ứng.

## 4. Thiết lập luyện tập (Practice settings trên dashboard)

Sau khi đăng nhập, **Practice courses** liệt kê tất cả nhóm đề đang có trên máy chủ. Chọn một nhóm để xem số câu, thời lượng và cách bắt đầu bài luyện tập.

- **Exam**: chọn đề. **Delivery**: OnVUE online hoặc Test center (check-in tại trung tâm: chữ ký, ảnh, quét tĩnh mạch lòng bàn tay mô phỏng).
- **Greeter scenario**: duyệt ngay, ngẫu nhiên có trọng số, hoặc kịch bản yêu cầu chụp lại ảnh / quét phòng.
- **Proctor message frequency**: tắt, 3 phút/lần, hoặc 1 phút/lần.
- **Proctoring monitor**: Off / Warn / Strict. Dùng webcam và micro ngay trên máy (MediaPipe, tải model khi bật), phát hiện rời tab, thoát toàn màn hình. Strict thu hồi bài thi sau 3 cảnh báo.
- **Reset all practice data**: xoá tiến độ check-in, ghi chú và thiết lập trong trình duyệt sau khi xác nhận. Lượt thi và kết quả vẫn được lưu trong tài khoản.
- **Practice history** (thanh bên trái): bảng điểm, biểu đồ % đúng, các domain yếu nhất.

Nút "run the system test" kiểm tra camera, micro, tốc độ mạng và ứng dụng cần tắt, giống bước System Test của OnVUE.

## 5. Ngân hàng câu hỏi

| Mã | Đề | Ghi chú |
|---|---|---|
| SAA-C03 | AWS Solutions Architect Associate | 65 câu/lượt, 130 phút |
| DEMO | Các dạng câu hỏi nâng cao | kéo thả, hotspot, case study |
| AIF-C01, CLF-C02 | AWS AI Practitioner, Cloud Practitioner | khoảng 26–27 câu |
| AZ-900, AI-900, AI-102 | Microsoft Azure Fundamentals, Azure AI Fundamentals, Azure AI Engineer | có hotspot, kéo thả. AI-102 là lộ trình luyện tập legacy |
| GCP-CDL | Google Cloud Digital Leader | đạt 70% |

Khi ngân hàng ít câu hơn cấu hình của đề, ứng dụng dùng toàn bộ câu và giảm thời gian theo tỉ lệ. Máy chủ đọc ngân hàng trong `src/data/exams/`, giữ bản câu hỏi theo từng lượt thi, và chỉ trả đáp án kèm giải thích sau khi kết thúc lượt. Xem [nguồn gốc và quy tắc đóng góp câu hỏi](docs/question-bank-provenance.md).

## 6. Hạn chế đã biết

- Đây là mô phỏng: không có giám thị thật, greeter/chat là kịch bản, quét phòng không nhận diện hình ảnh.
- Phát hiện khuôn mặt chỉ ước lượng (lệch tâm thay cho "nhìn ra ngoài"); trình duyệt không chặn được chụp màn hình của hệ điều hành.
- Check-in bằng điện thoại thật cần HTTPS tự ký và cùng LAN; chưa kiểm thử tự động trên điện thoại thật.
- Tài khoản, tiến độ, thời hạn và lịch sử luyện tập lưu trong cơ sở dữ liệu của ứng dụng. Mở Practice history để tiếp tục xem điểm từ trình duyệt khác. Có thể nhập lịch sử ẩn danh cũ sau khi xác nhận, với nhãn riêng.
- Không phải bản sao giao diện chính thức; bố cục chỉ dựa trên tài liệu hướng dẫn công khai.

## Quản trị và truy vết

Sau khi tạo tài khoản quản trị viên, mở **Admin dashboard** từ thanh tài khoản. Quản trị viên có thể tìm người dùng, đổi vai trò, vô hiệu hóa hoặc bật lại tài khoản và xem nhật ký. Hệ thống giữ ít nhất một quản trị viên đang hoạt động. Thay đổi quyền hoặc vô hiệu hóa tài khoản sẽ thu hồi phiên trước đó.

Để cấp quyền admin cho người đã đăng ký và tự đặt mật khẩu, chạy `npm run admin:bootstrap -- --promote-existing email@example.test` trên máy lưu DB. Tài khoản cần ở trạng thái hoạt động và sẽ phải đăng nhập lại. Lệnh ghi sự kiện cấp quyền vào audit log.

Trang **Overview** cập nhật mỗi 5 giây khi tab đang hiển thị. Theo dõi tài khoản, lượt thi, lưu lượng API, lỗi, p95 ước lượng, RAM và hàng đợi xác thực. **Waiting to sign in** đếm lượt đăng nhập còn chờ. **Peak waiting to sign in** giữ mức cao nhất từ lúc tiến trình khởi động. Số liệu API là cửa sổ 15 phút. Danh sách người dùng và nhật ký tải theo trang.

Máy chủ chạy tối đa bốn lượt kiểm tra mật khẩu cùng lúc, với hàng đợi FIFO tối đa 128 lượt và thời gian chờ tối đa 20 giây. Yêu cầu vượt dung lượng, hết thời gian chờ hoặc vượt giới hạn theo IP/email nhận HTTP 429. Nếu client ngắt kết nối trước khi tới lượt, máy chủ bỏ yêu cầu đang chờ.

Audit log ghi hành động tài khoản, quản trị và mốc của lượt thi với các ID liên quan và trace ID. Tìm trace ID ở cột audit hoặc header `X-Certiprep-Trace-Id`. Đặt `CERTIPREP_TRACE_LOG=1` để ghi log HTTP có cấu trúc. Đặt `CERTIPREP_TRACE_HTTP_ENDPOINT` thành endpoint OTLP/HTTP của collector, ví dụ `http://127.0.0.1:4318/v1/traces`, để xuất span từ trình duyệt, API và lớp truy vấn dữ liệu. [W3C Trace Context](https://www.w3.org/TR/trace-context/) · [OTLP/HTTP](https://opentelemetry.io/docs/specs/otlp/#otlphttp)

## Kiểm thử tải trên máy local

Chạy `npm run build`, cài Chromium bằng `npx playwright install chromium --only-shell`, rồi chạy `node scripts/load-local.mjs`. Script dùng một tiến trình riêng ở cổng loopback ngẫu nhiên với SQLite tạm và tài khoản mẫu. Bốn đợt có 10, 25, 50 và 100 ứng viên đăng nhập đồng thời, mỗi ứng viên gửi một yêu cầu đăng nhập. Mỗi ứng viên trả lời 12 câu trong đề 65 câu rồi đồng loạt nộp bài. Script lấy mẫu monitor, đối chiếu số liệu trên giao diện Chromium và ghi `admin-queue-load.json` cùng `admin-queue-load.png` vào `test-results/`.

Dashboard tách các phản hồi 429 khỏi lỗi 5xx. p95 của dashboard đo thời gian xử lý bên trong Node. Để phát hiện hàng chờ trước khi request được xử lý, dùng p95 đầu cuối từ công cụ tải hoặc điểm đo bên ngoài tiến trình. [Kết quả lần đo và các ngưỡng theo dõi](docs/memory/PROGRESS.md#local-concurrency-and-course-catalog-2026-12-08)

Khi đặt `CERTIPREP_LOAD_POSTGRES_URL` như phần kiểm thử PostgreSQL local, kịch bản ghi `admin-postgres-load.json` và `admin-postgres-load.png` trong `test-results/`. Kịch bản cũng kiểm tra dashboard khi một kết nối PostgreSQL khác giữ khóa ghi trên một lượt thi. [Kết quả đo PostgreSQL](docs/memory/PROGRESS.md#postgresql-local-verification-2026-12-08)

## Docker, CI và triển khai

```sh
docker compose up -d --build --wait
docker compose exec app node server/bootstrap-admin.mjs admin@example.test "CertiPrep administrator"
```

Mở `http://127.0.0.1:8787`. Container chạy với người dùng thường. SQLite dùng volume `certiprep-data`. Với PostgreSQL, truyền `CERTIPREP_POSTGRES_URL` đến container và dùng hostname mà container truy cập được. Nếu đổi cổng ngoài bằng `CERTIPREP_PORT`, đặt `CERTIPREP_ORIGIN` tương ứng. Khi triển khai lên mạng, dùng origin HTTPS công khai và reverse proxy chuyển tiếp cả HTTP lẫn WebSocket từ cùng origin đến cổng loopback này. `GET /healthz` kiểm tra tiến trình và cơ sở dữ liệu đang cấu hình.

Chạy một instance ứng dụng cho volume SQLite này. Desktop và điện thoại cần kết nối tới cùng tiến trình Node. Khởi động lại Node sẽ ngắt các phiên ghép nối đang mở, còn tài khoản và lượt thi đã lưu vẫn có thể khôi phục.

Để sao lưu, dừng tiến trình ghi trước và sao lưu thư mục dữ liệu SQLite, gồm các file WAL/journal nếu có. Giữ nguyên volume khi cập nhật image. Kiểm tra image và dữ liệu tài khoản độc lập bằng các lệnh sau.

```sh
docker build -t certiprep:local .
node scripts/container-smoke.mjs certiprep:local
```

Workflow **CertiPrep CI** chạy unit, integration, production build, Chromium và Docker smoke. Khi browser test lỗi, workflow đính kèm Playwright report và trace. Workflow **Publish CertiPrep image** chạy thủ công từ nhánh mặc định, gọi lại các kiểm tra CI và chỉ xuất image nếu bật `publish`. Trước khi dùng, tạo environment `production-image` và cấu hình người duyệt. Image được gắn tag commit trên GHCR. Trên máy chạy ứng dụng, đặt `CERTIPREP_IMAGE` thành tag hoặc digest đã kiểm tra rồi chạy `docker compose pull app` và `docker compose up -d --no-build --wait`. Dùng lại digest trước đó để quay lui image. [GitHub Actions và Docker images](https://docs.github.com/actions/use-cases-and-examples/publishing-packages/publishing-docker-images)

Nếu proxy là đầu kết nối duy nhất với Node và kiểm soát `X-Forwarded-For`, có thể đặt `CERTIPREP_TRUST_PROXY_ADDRESS` thành địa chỉ socket của proxy để giới hạn đăng nhập theo từng địa chỉ khách. Chỉ bật khi Node không nhận lưu lượng trực tiếp từ Internet.

Vercel tĩnh và relay Render riêng thuộc phiên bản trước khi có tài khoản. Để nâng cấp, đưa frontend, API và WebSocket về một runtime cùng origin, rồi kiểm tra đăng ký, đăng nhập, ghép nối QR và health check.
