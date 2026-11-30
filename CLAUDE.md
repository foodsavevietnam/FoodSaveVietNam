# CLAUDE.md

Tài liệu định hướng cho AI Agent khi làm việc trong kho mã nguồn **MIO (FoodSave Vietnam)** tại `D:\MIO`. Ngôn ngữ giao tiếp, tài liệu và thông điệp trong dự án là **tiếng Việt**.

## 1. Kiến trúc thư mục tổng thể

```text
D:\MIO\
├── Plan\                  # Kế hoạch tổng thể (TASKS.md), đặc tả (specs/), kế hoạch đợt (plans/), hướng dẫn (guides/), báo cáo (reports/)
├── Web\
│   ├── FE\                # Frontend Web tĩnh + PWA + cổng quản trị mới /admin/ (ES Modules thuần)
│   └── BE\
│       ├── src\           # Backend Express + TypeScript (routes, controllers, services, schemas, core, middlewares...)
│       └── functions\     # Netlify Functions & Scheduled Cron (api.ts, automation-cron.ts...)
├── App\                   # Mobile App iOS & Android (React Native + Expo Router: Người mua, TNV, Đối tác)
├── UI\                    # Logo thương hiệu (brand/), style-guide/, screenshots/, email-templates/, capture-tool/
└── System\
    ├── database\          # Toàn bộ SQL migrations (001 -> 046), RLS, RPCs, Seed & CI bootstrap
    ├── api-contract\      # Hợp đồng OpenAPI 3.1 (openapi.json) sinh tự động từ Zod schema
    ├── scripts\           # Scripts build, check, lint, dev preview, gen-openapi, ci-verify-sql...
    ├── tests\             # Kiểm thử tự động: unit/ (36 suites) & e2e/ (Playwright Chromium)
    ├── automation\n8n\    # Workflows n8n đăng bài AI Marketing 3 tầng dự phòng
    ├── data-scraper\      # Bộ cào dữ liệu sản phẩm siêu thị (Python) + tập dữ liệu chuẩn bulk-1000-20261116-v2
    └── sprint\            # Công cụ điều phối Sprint AI (board.py, board_status.py, examples/)
```

## 2. Lệnh phát triển & kiểm thử thường dùng

### Web & Backend (`D:\MIO`)
```powershell
npm run dev              # Chạy máy chủ preview giao diện Web/FE tại http://127.0.0.1:5500
npm run dev:api          # Biên dịch TypeScript và chạy Express API tại cổng 8080
npm run build            # Biên dịch Web/BE/src -> dist/ và đóng gói SDK trình duyệt vào Web/FE/frontend/
npm run typecheck        # Kiểm tra kiểu TypeScript cho cả Backend và Netlify Functions
npm run check            # Kiểm tra tính toàn vẹn tài nguyên Web/FE và vị trí tệp SQL
npm run lint             # Chạy bộ linter quy tắc kiến trúc & bảo mật
npm run check:openapi    # Đối chiếu System/api-contract/openapi.json với Zod schema
npm run test:ci          # Chạy trọn bộ cổng kiểm tra CI (typecheck + check + lint + unit + openapi + order + admin + location)
npm run test:e2e         # Chạy kiểm thử đầu-cuối Playwright Chromium
```

### Mobile App (`D:\MIO\App`)
```powershell
cd App
npm run typecheck        # Kiểm tra kiểu TypeScript cho Expo App
npm test                 # Biên dịch và chạy 18 bộ kiểm thử Mobile (62 tests)
npm start                # Khởi động Expo Dev Server
```

### Công cụ Thu thập Dữ liệu Siêu thị (`D:\MIO\System\data-scraper`)
```powershell
cd System\data-scraper
.\setup.ps1 -WithBrowser
.\run.ps1 -ListSources
.\.venv\Scripts\python.exe -m unittest discover -s tests -v   # 39 unit tests offline
```
- Tuân thủ nghiêm ngặt `robots.txt`, giãn cách theo domain và không vượt CAPTCHA/anti-bot (`bach-hoa-xanh-system` và `aeoneshop-system` giữ `enabled: false`).
- Dữ liệu chuẩn mới nhất nằm tại `System/data-scraper/data/bulk-1000-20261116-v2/` (1.000 sản phẩm từ 4 chuỗi siêu thị).

## 3. Ràng buộc an toàn quan trọng
- **Không tự chạy SQL lên Supabase Production (`idhpydhlgnxjjtyrgfkj`)** và **không đẩy code lên remote (`origin` / `mio`)** khi chưa có yêu cầu rõ ràng của chủ dự án.
- Giữ nguyên tên các tệp HTML trong `Web/FE/` (`FOODSAVE_*.html`, `index.html`, `sw.js`) để không phá vỡ OAuth redirect, PWA scope và nhận diện vai trò.
- Trong `Web/FE/admin/`, chỉ `core/auth.js` được phép gọi `supabase`/`createClient`, không viết inline `onclick=`, và mọi vòng lặp định kỳ bắt buộc đi qua `core/poll.js`.
- Mọi SQL migration sau `040` trong `System/database/` phải idempotent và có `SET LOCAL lock_timeout` (trừ lệnh `CONCURRENTLY`).

## 4. Flow Sprint (chỉ khi tin nhắn bắt đầu bằng `"Chạy sprint:"`)
Làm theo `AGENTS.md` và `.sprint/ORCHESTRATOR.md`. Trạng thái lưu tại `.sprint/task_board.json`, chỉ đọc/ghi qua `python System/sprint/board.py`; xem tiến độ bằng `python System/sprint/board_status.py --watch`.
