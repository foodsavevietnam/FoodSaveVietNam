# 🌱 MIO (FoodSave Vietnam)

**MIO** là nền tảng kết nối siêu thị, cửa hàng thực phẩm, người tiêu dùng, tổ chức từ thiện và tình nguyện viên nhằm giải cứu thực phẩm cận hạn với giá ưu đãi (nhãn 🟢 Xanh · 🟡 Vàng · 🔴 Đỏ) và điều phối quyên góp minh bạch cho cộng đồng.

- **Website đang vận hành:** https://makeitorganized.netlify.app
- **Lộ trình & Kế hoạch tổng thể:** xem [`Plan/TASKS.md`](./Plan/TASKS.md)

---

## 🗂️ Cấu trúc thư mục chuẩn

```text
D:\MIO\
├── Plan\                        # 📋 Kế hoạch, Đặc tả thiết kế, Hướng dẫn & Báo cáo
│   ├── TASKS.md                 # Lộ trình tổng thể 7 giai đoạn (Bảo mật, Scale, Admin, Mobile, Thanh toán)
│   ├── specs\                   # Đặc tả thiết kế kỹ thuật (Admin Portal, Live Location)
│   ├── guides\                  # Cấu trúc mã nguồn, tham chiếu Backend, hướng dẫn Admin & QA
│   └── reports\                 # Tài liệu giới thiệu MIO, nội dung Marketing, phân tích nghiệp vụ & báo cáo
│
├── Web\                         # 🌐 Nền tảng Website & Backend API
│   ├── FE\                      # Frontend Web (HTML các cổng, frontend/ JS-CSS, PWA, Cổng quản trị /admin/)
│   └── BE\                      # Backend API & Serverless
│       ├── src\                 # Express + TypeScript (routes, controllers, services, schemas, core, middlewares...)
│       └── functions\           # Netlify Serverless (api.ts) & Scheduled Cron 15p (automation-cron.ts)
│
├── App\                         # 📱 Ứng dụng Di động iOS & Android (React Native + Expo Router)
│   ├── app\                     # Màn hình ứng dụng: Người mua, Tình nguyện viên (volunteer), Đối tác (partner)
│   ├── src\                     # Mô-đun nghiệp vụ Mobile (api, auth, components, context, services, theme...)
│   └── tests\                   # 18 bộ kiểm thử Mobile độc lập (62 tests)
│
├── UI\                          # 🎨 Nhận diện Thương hiệu & Mẫu Giao diện
│   ├── brand\                   # Logo chuẩn MIO (mio-logo-full.png, mio-logo-square.png)
│   ├── email-templates\         # Mẫu giao diện HTML email OTP tiếng Việt (Supabase / Brevo SMTP)
│   └── legacy-landing\          # Giao diện trang chủ tham chiếu phục vụ kiểm thử đối chiếu
│
└── System\                      # ⚙️ Hạ tầng Dữ liệu, Hợp đồng API, Kiểm thử & Công cụ Hệ thống
    ├── database\                # 52 tệp SQL Migrations, RLS, RPCs, Seed & CI Bootstrap
    ├── api-contract\            # Hợp đồng OpenAPI 3.1 (openapi.json) sinh tự động từ Zod schema
    ├── scripts\                 # Scripts biên dịch, kiểm tra dự án, linter, máy chủ dev, sinh khóa, kiểm chứng SQL
    ├── tests\
    │   ├── unit\                # 36 bộ kiểm thử Unit, Integration, Bảo mật & Toàn vẹn SQL
    │   └── e2e\                 # 21 bộ kiểm thử đầu-cuối Playwright Chromium
    ├── automation\n8n\          # Workflows tự động hóa AI Marketing Fanpage 3 tầng dự phòng
    ├── data-scraper\            # Công cụ thu thập dữ liệu sản phẩm siêu thị (Python + CSV 1.000 SP chuẩn hóa)
    └── sprint\                  # Công cụ điều phối Sprint đa tác tử (board.py, board_status.py)
```

---

## 🚀 Khởi chạy nhanh

```powershell
# 1. Website & Backend API (từ D:\MIO)
npm install
npm run dev              # Xem giao diện Web tại http://127.0.0.1:5500
npm run dev:api          # Chạy Backend Express API tại http://127.0.0.1:8080

# 2. Ứng dụng Di động (từ D:\MIO\App)
cd App && npm install && npm start

# 3. Kiểm thử toàn hệ thống (từ D:\MIO)
npm run test:ci
npm run test:mobile
npm run test:e2e
```
