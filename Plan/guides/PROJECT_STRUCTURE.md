# Cấu trúc dự án MIO (FoodSave Vietnam)

Toàn bộ dự án trong `D:\MIO` được quy hoạch gọn thành **5 phân khu chuẩn** (`Plan`, `Web`, `App`, `UI`, `System`), chỉ giữ lại các tệp thực sự vận hành để dễ hiểu, không xung đột và dễ mở rộng.

## 1. Phân khu `Web/` — Nền tảng Website & Backend API

### Frontend Web: `Web/FE/`
Tất cả nội dung phục vụ công khai trên web nằm trong `Web/FE/` (`publish = "Web/FE"` trong `netlify.toml`). Các tệp HTML giữ nguyên tên định danh kỹ thuật (`FOODSAVE_*.html`, `index.html`) để bảo toàn điều hướng, OAuth callback, PWA start URL và nhận diện vai trò.

- `Web/FE/frontend/`: JavaScript và CSS dùng chung giữa các cổng (`foodsave-config.js`, `foodsave-auth-client.js`, `foodsave-live-data.js`, `foodsave-order-flow.js`, `mio-brand.css`...).
- `Web/FE/admin/`: cổng quản trị mới (`/admin/`) viết bằng ES Modules thuần (`core/`, `screens/`, `demo/`, `styles/`). Chỉ `core/auth.js` chạm tới Supabase; mọi vòng lặp gọi API đều đi qua `core/poll.js`.
- `Web/FE/icons/`, `Web/FE/images/`, `Web/FE/vendor/`, `Web/FE/.well-known/`: biểu tượng PWA, hình ảnh, thư viện tĩnh và cấu hình Universal/App Links.
- `Web/FE/sw.js` & `Web/FE/manifest-*.webmanifest`: Service Worker và PWA Manifest ở gốc `Web/FE/` để giữ scope `/`.

| Vai trò | Tệp giao diện chính | Ghi chú |
| --- | --- | --- |
| Trang giới thiệu | `Web/FE/index.html` | Trang chủ MIO |
| Người mua (Web) | `Web/FE/FOODSAVE_USER.html` | Cổng đặt đơn & bản đồ cửa hàng |
| Ứng dụng PWA | `Web/FE/FOODSAVE_APP.html` | Giao diện cài lên điện thoại |
| Cửa hàng / Đối tác | `Web/FE/FOODSAVE_PARTNER.html` | Quản lý kho, đơn hàng, quyên góp, ví |
| Tổ chức từ thiện | `Web/FE/FOODSAVE_CHARITY.html` | Nhận quyên góp, điều phối TNV |
| Tình nguyện viên | `Web/FE/FOODSAVE_VOLUNTEER.html` | Nhiệm vụ giao nhận, GPS & ảnh minh chứng |
| Quản trị (cổng mới) | `Web/FE/admin/` (`/admin/`) | 19 màn quản trị chuẩn ES Modules |
| Quản trị (cổng cũ) | `Web/FE/ADMIN_FOODSAVE.html` | Duy trì tương thích trong giai đoạn chuyển tiếp |

Các tệp bản nháp/thử nghiệm hậu tố cũ đã được gỡ bỏ và chuyển hướng 302 an toàn trong `netlify.toml`.

### Backend API: `Web/BE/`
- `Web/BE/src/`: mã nguồn Express + TypeScript (`config/`, `constants/`, `controllers/`, `core/`, `middlewares/`, `neon/`, `realtime/`, `routes/`, `schemas/`, `services/`, `types/`, `utils/`). Biên dịch ra `dist/` qua `tsconfig.json`.
- `Web/BE/functions/`: điểm vào Netlify Serverless (`api.ts`) và tác vụ định kỳ hợp nhất 15 phút (`automation-cron.ts`).

## 2. Phân khu `App/` — Ứng dụng Di động Native (iOS & Android)
Dự án React Native + Expo Router + TypeScript độc lập hoàn toàn với Web:
- `App/app/`: màn hình định tuyến theo 3 chế độ (Người mua, Tình nguyện viên `volunteer`, Quầy đối tác `partner`).
- `App/src/`: các lớp `api/`, `auth/`, `components/`, `context/`, `services/`, `theme/`, `types/`.
- `App/tests/`: 18 bộ kiểm thử Mobile độc lập (`npm run test:mobile`).
- Kế hoạch phát triển app (2 app 1 codebase, tính năng, thuật toán Chuyến gom, backlog 3 đợt): `Plan/mobile/`.

## 3. Phân khu `UI/` — Thương hiệu, Mẫu Email & Đối chiếu Giao diện
- `UI/brand/`: logo chuẩn MIO (`mio-logo-full.png`, `mio-logo-square.png`).
- `UI/email-templates/`: mẫu HTML email OTP tiếng Việt (`otp-email.html`).
- `UI/legacy-landing/`: bản tham chiếu trang chủ phục vụ kiểm thử E2E (`homepage.spec.mjs`).
- `UI/prototypes/`: bản prototype HTML tương tác đã duyệt (`mio-authentic-v6.html`).

## 4. Phân khu `System/` — Hạ tầng Dữ liệu, Hợp đồng API, Kiểm thử & Vận hành
- `System/database/`: toàn bộ SQL migrations phân nhóm theo nghiệp vụ (`User`, `Seller`, `Charity`, `Orders`, `Product`, `Admin`, `Seed`, `Neon`, `CI`).
- `System/api-contract/`: hợp đồng OpenAPI 3.1 (`openapi.json`) sinh tự động từ Zod schema.
- `System/scripts/`: công cụ biên dịch, kiểm tra tính toàn vẹn (`check-project.mjs`), linter (`lint-codebase.mjs`), máy chủ preview (`dev.mjs`), sinh khóa và kiểm chứng SQL CI.
- `System/tests/unit/` & `System/tests/e2e/`: toàn bộ kiểm thử đơn vị, tích hợp, bảo mật và Playwright E2E.
- `System/automation/n8n/`: workflows tự động hóa AI Marketing Fanpage 3 tầng dự phòng.
- `System/data-scraper/`: bộ thu thập dữ liệu sản phẩm siêu thị (Python) cùng tập dữ liệu CSV chuẩn `bulk-1000-20261116-v2` (1.000 sản phẩm).
- `System/sprint/`: công cụ điều phối Sprint (`board.py`, `board_status.py`).

## 5. Phân khu `Plan/` — Kế hoạch, Đặc tả & Tài liệu
- `Plan/TASKS.md`: kế hoạch tổng thể sửa lỗi, vận hành và mở rộng hệ thống web/backend (GĐ 0–6); GĐ 7 chỉ trỏ sang `Plan/mobile/`.
- `Plan/mobile/`: bộ kế hoạch Mobile App (00 tổng quan → 10 nghiên cứu → 20/21 tính năng → 30 thuật toán Chuyến gom → 40 UX → 50 kỹ thuật → 60/61 backlog & SQL/API → 70 QA → 90 lịch sử).
- `Plan/specs/`: đặc tả thiết kế kỹ thuật hiện hành (`Admin Portal`, `Live Location`).
- `Plan/guides/`: tài liệu hướng dẫn cấu trúc, tham chiếu Backend và checklist QA PWA web (`HUONG_DAN_THU_PWA_WEB.md`).
- `Plan/reports/`: tài liệu giới thiệu dự án, tính năng marketing, phân tích nghiệp vụ và báo cáo.
