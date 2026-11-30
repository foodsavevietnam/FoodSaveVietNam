# 🌱 MIO (FoodSave Vietnam)

**MIO** là nền tảng kết nối siêu thị, cửa hàng thực phẩm, người tiêu dùng, tổ chức từ thiện và tình nguyện viên nhằm giải cứu thực phẩm cận hạn với giá ưu đãi (nhãn 🟢 Xanh · 🟡 Vàng · 🔴 Đỏ) và điều phối quyên góp minh bạch cho cộng đồng.

- **Website đang vận hành:** https://makeitorganized.netlify.app
- **Lộ trình & Kế hoạch tổng thể:** xem [`Plan/TASKS.md`](./Plan/TASKS.md)

---

## 🗂️ Cấu trúc thư mục chuẩn

Dự án được tổ chức gọn gàng thành **5 thư mục chức năng cốt lõi**, tách bạch rõ ràng từng thành phần để dễ tra cứu, bảo trì và mở rộng:

```text
D:\MIO\
├── Plan\                        # 📋 Kế hoạch, Đặc tả thiết kế, Hướng dẫn & Báo cáo
│   ├── TASKS.md                 # Lộ trình tổng thể 7 giai đoạn (Bảo mật, Scale, Admin, Mobile, Thanh toán)
│   ├── specs\                   # Đặc tả thiết kế kỹ thuật (Admin Portal, Live Location...)
│   ├── plans\                   # Kế hoạch triển khai chi tiết theo từng đợt
│   ├── guides\                  # Hướng dẫn vận hành, cấu trúc mã nguồn, tham chiếu Backend & QA
│   └── reports\                 # Tài liệu giới thiệu MIO, nội dung Marketing, phân tích nghiệp vụ & báo cáo
│
├── Web\                         # 🌐 Nền tảng Website & Backend API
│   ├── FE\                      # Frontend Web (HTML các cổng, JS/CSS dùng chung, PWA, Cổng quản trị /admin/)
│   │   ├── frontend\            # Thư viện JS/CSS dùng chung (Auth, Config, Order Flow, Live Data, Map, PWA...)
│   │   ├── admin\               # Cổng quản trị mới `/admin/` (19 màn hình ES Modules thuần, cô lập bảo mật)
│   │   └── icons\, images\, vendor\, .well-known\
│   └── BE\                      # Backend API & Serverless
│       ├── src\                 # Express + TypeScript (routes, controllers, services, schemas, core, middlewares...)
│       └── functions\           # Netlify Serverless & Scheduled Cron (api.ts, automation-cron.ts...)
│
├── App\                         # 📱 Ứng dụng Di động iOS & Android (React Native + Expo Router)
│   ├── app\                     # Màn hình ứng dụng: Người mua, Tình nguyện viên (volunteer), Đối tác (partner)
│   ├── src\                     # Mô-đun nghiệp vụ Mobile (api, auth, cart, location, notifications, offline, storage...)
│   └── tests\                   # 18 bộ kiểm thử Mobile độc lập (62 tests)
│
├── UI\                          # 🎨 Nhận diện Thương hiệu, Thiết kế Giao diện & Media
│   ├── brand\                   # Logo chuẩn MIO (PNG trong suốt, bản gốc & hình nhận diện)
│   ├── style-guide\             # Quy chuẩn màu sắc, phông chữ, phong cách hình ảnh & bối cảnh sản phẩm
│   ├── screenshots\             # Bộ 104 ảnh chụp giao diện chuẩn hóa theo 5 nhóm vai trò
│   ├── email-templates\         # Mẫu giao diện HTML email OTP tiếng Việt (Supabase / Brevo SMTP)
│   ├── legacy-landing\          # Giao diện trang chủ cũ lưu đối chiếu kiểm thử
│   └── capture-tool\            # Công cụ Playwright tự động chụp màn hình giao diện từ dữ liệu mẫu
│
└── System\                      # ⚙️ Hạ tầng Dữ liệu, Hợp đồng API, Kiểm thử & Công cụ Hệ thống
    ├── database\                # 52 tệp SQL Migrations, RLS, RPCs, Seed & CI Bootstrap
    ├── api-contract\            # Hợp đồng OpenAPI 3.1 (`openapi.json`) sinh tự động từ Zod schema
    ├── scripts\                 # Scripts biên dịch, kiểm tra dự án, linter, máy chủ dev, sinh khóa, kiểm chứng SQL
    ├── tests\
    │   ├── unit\                # 36 bộ kiểm thử Unit, Integration, Bảo mật & Toàn vẹn SQL
    │   └── e2e\                 # 21 bộ kiểm thử đầu-cuối Playwright Chromium
    ├── automation\n8n\          # Workflows tự động hóa AI Marketing Fanpage 3 tầng dự phòng
    ├── data-scraper\            # Công cụ thu thập dữ liệu sản phẩm siêu thị (Python + 1.000 SP chuẩn hóa)
    └── sprint\                  # Công cụ điều phối Sprint đa tác tử (board.py, board_status.py, examples/)
```

---

## 🚀 Khởi chạy nhanh

### 1. Chạy Website & Backend API tại máy (`Web/`)
Yêu cầu **Node.js >= 20** (khuyến nghị **Node.js 22** theo `.nvmrc`).

```powershell
# Cài đặt thư viện (nếu chưa có node_modules)
npm install

# Xem giao diện Web (phục vụ thư mục Web/FE tại http://127.0.0.1:5500)
npm run dev

# Chạy Backend Express API (http://127.0.0.1:8080, cần cấu hình tệp .env từ .env.example)
npm run dev:api

# Nối giao diện Web với Backend API đang chạy
node System/scripts/dev.mjs --api-origin http://127.0.0.1:8080
```

Các đường dẫn tắt trên trình duyệt khi chạy `npm run dev`:
- `/` → Trang chủ giới thiệu (`index.html`)
- `/nguoi-mua` → Cổng Người mua (`FOODSAVE_USER.html`)
- `/ung-dung` → Ứng dụng PWA (`FOODSAVE_APP.html`)
- `/doi-tac` → Cổng Cửa hàng / Đối tác (`FOODSAVE_PARTNER.html`)
- `/tu-thien` → Cổng Tổ chức từ thiện (`FOODSAVE_CHARITY.html`)
- `/tinh-nguyen` → Cổng Tình nguyện viên (`FOODSAVE_VOLUNTEER.html`)
- `/admin` → Cổng Quản trị mới 19 màn hình (`admin/index.html`, thêm `?demo=1` để xem dữ liệu mẫu)

### 2. Chạy Ứng dụng Di động (`App/`)
```powershell
cd App
npm install
npm start          # Mở Expo DevTools (nhấn a cho Android, i cho iOS)
npm test           # Chạy bộ kiểm thử Mobile
```

### 3. Chạy Bộ Kiểm thử Toàn Hệ thống (`System/`)
```powershell
npm run test:ci                                                  # Toàn bộ kiểm tra kiểu, cấu trúc, lint, OpenAPI & 440+ unit/integration tests
npm run test:mobile                                              # 62 kiểm thử Mobile App
npm run test:e2e                                                 # 284 kiểm thử giao diện Playwright E2E
node System/automation/n8n/test-tiers.js                         # Kiểm thử logic 3 tầng AI Marketing n8n
.\System\data-scraper\.venv\Scripts\python.exe -m unittest discover -s System\data-scraper\tests -v
```

---

## 🧩 Nguyên tắc mở rộng
1. **Thêm API mới:** khai báo schema Zod tại `Web/BE/src/schemas/`, logic tại `Web/BE/src/services/`, route tại `Web/BE/src/routes/`, sau đó chạy `npm run gen:openapi` để đồng bộ sang `System/api-contract/openapi.json` cho `App/` và `Web/FE/`.
2. **Thêm Migration SQL:** tạo tệp đánh số tiếp theo trong nhóm nghiệp vụ tương ứng tại `System/database/<Nhóm>/`, bọc `BEGIN; SET LOCAL lock_timeout = '5s'; ... COMMIT;` và kèm hướng dẫn hoàn tác ở cuối tệp.
3. **Thêm màn hình Quản trị:** tạo module trong `Web/FE/admin/screens/`, khai báo vào `manifest.js` và `System/scripts/check-project.mjs` (tuân thủ quy tắc cô lập `core/auth.js` và `core/poll.js`).
