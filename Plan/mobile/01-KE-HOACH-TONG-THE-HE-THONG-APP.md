# 01 · Kế Hoạch Tổng Thể Chi Tiết Hệ Thống Mobile App MIO & MIO Partner

> **Phiên bản:** 2.0 (Bản Chốt Triển Khai Toàn Hệ Thống) · **Ngày:** 2026-12-01  
> **Trạng thái:** Đã duyệt Prototype v6 (`mio-authentic-v6`) & Khóa 9 Quyết định Kiến trúc (`D1–D9`) · Chờ lệnh mở Sprint Code  
> **Phạm vi:** 2 Ứng dụng Di động (`MIO` & `MIO Partner`), Backend API (`Web/BE/`), Cơ sở dữ liệu (`System/database/` `047–059`), Đồng bộ POS, AI Đa vai trò & Cổng Quản trị Chuỗi/Admin (`Web/FE/admin/`).

---

## 1. Kiến Trúc Tổng Thể Hệ Sinh Thái MIO (End-to-End Architecture)

Hệ thống vận hành trên nguyên tắc **1 Nguồn Chân Lý Dữ Liệu & Sổ Cái Duy Nhất (Supabase Postgres + Double-Entry Ledger)**, xuất bản ra **2 Ứng dụng Độc lập từ 1 Codebase Expo (`App/`)** cùng **Cổng Web Quản trị/Chuỗi (`Web/FE/`)**:

```mermaid
flowchart TB
  subgraph Clients["Tầng Ứng Dụng Người Dùng & Đối Tác"]
    MIO["📱 App MIO (vn.mio.foodsave · mio://)\n• Khách lẻ (5 tab: Khám phá · Chuyến gom · Quán quen · Tin báo · Hồ sơ xanh)\n• Tổ chức & Từ thiện mua trợ giá (Chế độ Mua Tổ chức)"]
    PARTNER["📱 App MIO Partner (vn.mio.partner · miopartner://)\n• Quầy Siêu thị & Quán ăn (Quầy QR · Tồn HSD · Xả 3 tầng · Ví & ESG)\n• Tổ chức Từ thiện điều phối (Hộp thư 0đ · Chuyến · TNV)\n• Tình nguyện viên (Trực & Slot · Nhiệm vụ GPS nền)"]
    WEB["💻 Web Chuỗi Đối Tác & Cổng Admin (/admin/)\n• Duyệt KYB Doanh nghiệp & Từ thiện · Đối soát sổ cái · POS Sync · Báo cáo ESG"]
  end

  subgraph EdgeAPI["Tầng API, Realtime & Tác Vụ Nền (Web/BE)"]
    API["Express + TypeScript API (/api/v1/*)\n• Nấc 1 (Đợt A–B Pilot): Netlify Functions + CDN Cache\n• Nấc 2 (Đợt C Public Store): Container Singapore (api.mio.vn) + Redis/BullMQ"]
    CRON["Automation Worker (Chu kỳ 15 phút)\n• Đổi nhãn Xanh→Vàng→Đỏ · Giờ vàng · Túi Bất Ngờ ế → Quyên tặng 0đ\n• Giải phóng giữ chỗ quá hạn 10p · Đồng bộ POS · Batching Chuyến gom"]
    AI["Mô-đun AI Có Kiểm Soát (Grounded AI)\n• Trợ lý bữa tối theo ngân sách/cung đường (chỉ gợi ý SKU còn tồn thật)\n• Nhận diện ảnh đăng món 3s · Hỏi đáp nghiệp vụ đối tác"]
  end

  subgraph DataLayer["Tầng Dữ Liệu & Tích Hợp Ngoài"]
    DB[("Supabase Postgres (RLS + API-Only Tables)\n• Hiện có: 001..046 (52+ bảng, RPC nguyên tử 041)\n• Mở rộng App: 047..059 (Chuyến gom, Sỉ/Trợ giá, Ví khách, Giữ chỗ, Vườn cây, POS, ESG)")]
    MAP["Bản Đồ & Chỉ Đường (D8)\n• Vector Tile: OpenFreeMap (100% Free, 0 Key)\n• Matrix: Haversine×1,35 + Cache DB (+ VietMap/Goong tùy chọn)\n• Điều hướng: 1 chạm Google Maps / Apple Maps"]
    PAY["Thanh Toán & Thông Báo\n• MoMo + Ví Hoàn Tiền MIO (Sổ cái kép fs_post_ledger)\n• FCM HTTP v1 + APNs Live Activity + Brevo SMTP"]
  end

  MIO --> API
  PARTNER --> API
  WEB --> API
  API --> CRON
  API --> AI
  API --> DB
  API --> MAP
  API --> PAY
```

---

## 2. Hợp Đồng Giao Diện Độc Bản MIO (Theo Prototype v6 Đã Duyệt)

Mọi màn hình triển khai trong các đợt Sprint bắt buộc tuân thủ nhận diện gốc từ [mio-logo-full.png](file:///D:/MIO/UI/brand/mio-logo-full.png) và quy chuẩn chống trùng lặp nhận diện bên thứ ba tại [40-UX-VA-LUONG-MAN-HINH.md](file:///D:/MIO/Plan/mobile/40-UX-VA-LUONG-MAN-HINH.md):

1. **Bảng màu & Hình khối Độc bản:**
   - **Xanh Rừng Lá `#175D25`** (chủ đạo — độ tin cậy & an toàn thực phẩm) kết hợp **Cam Trái Tim `#FF9818`** (nhấn ấm áp — nhân văn & khung giờ cứu gấp) trên **nền Kem Lá Hữu Cơ `#F5F7F3`**, bo góc mềm `14pt–22pt`. Tuyệt đối không dùng màu đỏ gạch `#EE4D2D` hay nhãn vuông góc cạnh kiểu sàn TMĐT.
2. **Cấu trúc Điều hướng Chuẩn 6 Vai trò trên 2 Ứng dụng:**
   - **App `MIO` — Khách lẻ (`(buyer)`):** 5 tab thuần Việt `Khám phá · Chuyến gom · Quán quen · Tin báo · Hồ sơ xanh` + **Viên thuốc Lộ trình Chuyến gom nổi** cách đáy `8pt`.
   - **App `MIO` — Khách Tổ chức & Từ thiện mua trợ giá (`(wholesale)`):** Chuyển bằng công tắc `Mua lẻ ↔ Mua cho Tổ chức` trên Header/Hộ chiếu xanh → 5 tab `Nhu cầu · Hàng hay mua · Chuyến gom · Lịch định kỳ · Hồ sơ tổ chức`.
   - **App `MIO Partner` — Quầy Siêu thị & Cửa hàng nhỏ (`(partner)`):** 4 tab tối giản cho nhân viên ca tối bận tay: `Quầy QR · Tồn HSD · Xả 3 tầng · Ví & ESG` + Bộ chọn Chi nhánh (`store_members`) trên đỉnh + nút nhanh `Quyên tặng cuối ca`.
   - **App `MIO Partner` — Tổ chức Từ thiện điều phối (`(charity)`):** `Hộp thư lô tặng · Đặt gom trợ giá · Chuyến & Bản đồ · Đội TNV · Hồ sơ & ESG`.
   - **App `MIO Partner` — Tình nguyện viên (`(volunteer)`):** `Trực & Slot · Nhiệm vụ · Lịch sử · Hồ sơ TNV`.
3. **Phân tầng 3 lớp (Progressive Disclosure):** Giữ màn chính thoáng mắt, nhìn 2 giây hiểu ngay mô hình *"Cứu món ngon cận hạn trên cung đường về"*; toàn bộ tính năng chuyên sâu (AI dựng giỏ, Giữ chỗ 10 phút, Lấy hộ Zalo, Vườn cây Uy tín, Mua sỉ trợ giá, Khiếu nại hoàn Ví) mở mượt qua Bottom Sheet hoặc Hộ Chiếu Xanh.

---

## 3. Ma Trận Truy Vết 100% Danh Mục 56 Tính Năng (Feature-to-Code Traceability Matrix)

Bảng dưới đây khóa chặt từng tính năng trong **56 tính năng của Chủ dự án** vào đúng **Phân hệ App/Web → Màn hình đích → API Backend → Bảng/Migration SQL → Mã Task Backlog → Đợt phát hành (`A / B / C`)**, đảm bảo **0 tính năng bị bỏ sót và 0 tính năng trùng lặp**:

### Nhóm I — Khám phá, Tìm kiếm, Bản đồ & Trợ lý AI Người mua (Mục 1 – 15)

| STT | Tính năng | Bề mặt & Màn hình đích | API Backend (`/api/v1/...`) | Dữ liệu / SQL | Task & Đợt |
|---|---|---|---|---|---|
| 1 | Đăng ký & mua hàng cho người dùng cuối | `MIO`: `(auth)/login, register` → `(buyer)/index` | `POST /auth/{register,login,google,apple,phone/*,facebook/*}` | `001`, `010`, `045` (sẵn có) | Sẵn có + `C4` (FB) · **A/C** |
| 2 | Xác định & đổi vị trí / cung đường về | `MIO`: Header `🛣️ Cung đường về hôm nay` + Sheet chọn vị trí | `POST /location/consent`, `PATCH /profile/me` | `039` + `055_notification_prefs` | `A6` · **Đợt A** |
| 3 | Tìm kiếm tức thời (Instant Search) | `MIO`: Ô tìm kiếm viên thuốc trên `Khám phá` (debounce 300ms) | `GET /catalog/products?search=`, `GET /catalog/stores?search=` | `001`, `043` (`pg_trgm` index) | Sẵn có (nâng UI) · **Đợt A** |
| 4 | Tìm kiếm gần đây | `MIO`: Search Bottom Sheet (lưu tối đa 10 từ khóa cục bộ + đồng bộ tùy chọn) | Local `AsyncStorage` (`mio_recent_searches_v1`) | Cục bộ thiết bị (0 tốn quota API) | `A6` · **Đợt A** |
| 5 | Từ khóa phổ biến | `MIO`: Search Bottom Sheet (chip gợi ý nóng theo khung giờ) | `GET /catalog/trending-keywords` (cache CDN 10 phút) | Tổng hợp nhẹ từ `products` đang mở | `A6` · **Đợt A** |
| 6 | Trợ lý tìm hàng bằng ngôn ngữ tự nhiên | `MIO`: Nút `✨ Hỏi AI` trên thanh tìm kiếm → Sheet gợi ý Chuyến gom theo ngân sách & số người | `POST /ai/buyer-assistant` | `026_ai_agent` + `059` (`ai_assistant_logs`) | `B8` · **Đợt B** |
| 7 | AI Chatbot / AI Assistant (CSKH & Điều phối) | `MIO` (Hộ chiếu xanh → Hỗ trợ AI) & `MIO Partner` (Hỏi đáp nghiệp vụ) | `POST /ai/chat` (grounded trên kho FAQ/Chính sách + trạng thái đơn của chính user) | `026_ai_agent` + `059` (`ai_assistant_logs`) | `B8` · **Đợt B** |
| 8 | Khám phá deal (Feed chính + Túi Bất Ngờ + Khung Giờ Cứu Gấp) | `MIO`: Tab `Khám phá` (`(buyer)/index.tsx`) | `GET /catalog/products`, `GET /catalog/nearby-addons` | `001`, `049_mystery_bags`, `050_store_golden_hours` | `A7`, `B1`, `GT-04` · **A/B** |
| 9 | Duyệt theo nhãn (`Xanh · Vàng · Đỏ`) | `MIO`: Thanh **3 Nhãn Độ Tươi Độc Quyền** đầu tab `Khám phá` | `GET /catalog/products?label=red\|yellow\|green` | `001`, `016_product_labels_pricing` | Sẵn có (chuẩn v6) · **Đợt A** |
| 10 | Duyệt theo nhóm hàng | `MIO`: Bento Đá Cuội 2×4 (*Túi Bất Ngờ, Siêu Thị Tươi, Bữa Tối Nóng, Bánh & Sữa...*) | `GET /catalog/products?category=` | `001`, `047` (`food_group`, `category`) | `A3` · **Đợt A** |
| 11 | Lọc & sắp xếp nâng cao | `MIO`: Thanh viên thuốc `Tiện đường về · Sắp hết phần · Giảm sâu` + Sheet Bộ lọc (giá, khoảng cách, chế độ ăn) | `GET /catalog/products?sort=&max_price=&radius_km=` | `007_store_geo_nearby_deals` | `A6` · **Đợt A** |
| 12 | Danh sách nhà cung cấp gần nhất | `MIO`: Khối đối tác gần tôi trên `Khám phá` & `Quán quen` | `GET /catalog/stores?lat=&lng=&radius_km=` | `001`, `007` (+ PostGIS ở Nấc 2) | Sẵn có · **Đợt A** |
| 13 | Bản đồ nhà cung cấp gần bạn (& lộ trình gom) | `MIO`: Màn `/(buyer)/map` mở từ Header / Bento `🗺️ Bản Đồ Xanh` | `GET /catalog/stores`, `GET /trips/:id/track` | `048_gather_trips` + `openfreemap` (`D8`) | Sẵn có + `GT-05` + `C3` · **A/B/C** |
| 14 | Xem trang nhà cung cấp (Storefront) | `MIO`: Màn `store/[id].tsx` (thông tin đối tác xanh, khung giờ lấy, voucher quán, danh mục món) | `GET /catalog/stores/:id`, `GET /catalog/products?store_id=` | `001`, `050` | Sẵn có (nâng chuẩn v6) · **Đợt A** |
| 15 | Xem chi tiết sản phẩm & Chia sẻ sản phẩm | `MIO`: Màn `product/[id].tsx` + Nút `Chia sẻ món` (`Share` native link `https://makeitorganized.netlify.app/deals/:id`) | `GET /catalog/products/:id` + Universal Link `mio://deals/:id` | `001`, `.well-known/*` (`D1`) | Sẵn có + `A2` · **Đợt A** |

### Nhóm II — Yêu thích, Giỏ Chuyến gom, Giữ chỗ, Thanh toán & Nhận hàng (Mục 16 – 27)

| STT | Tính năng | Bề mặt & Màn hình đích | API Backend (`/api/v1/...`) | Dữ liệu / SQL | Task & Đợt |
|---|---|---|---|---|---|
| 16 | Quản lý yêu thích (Món & Quán quen) | `MIO`: Tab 3 `Quán quen` (`(buyer)/likes.tsx`) | `GET\|POST\|DELETE /customers/favorites/{products,stores}` | `008` / `customerRoutes` (sẵn có) | Đã có nền + hoàn thiện `A6` · **Đợt A** |
| 17 | Mua lại (1-Tap Reorder) | `MIO`: Dải `Món quen hay cứu · Đặt lại 1 chạm` trên `Quán quen` & `Chuyến gom` (`≤ 4 chạm`) | `POST /cart/reorder/:orderId` (hoặc thêm nhanh qua `/cart/items`) | `001`, `052` (`order_guides` cho khách sỉ) | `A6` (lẻ) + `B3` (sỉ) · **A/B** |
| 18 | Giỏ hàng, Chuyến gom đa tiệm & Đặt ngay | `MIO`: Viên thuốc Lộ trình nổi → `/(buyer)/cart` & Tab `Chuyến gom` + Đơn nhóm phòng ban | `GET\|POST\|PATCH /cart/*`, `POST /orders`, `POST /orders/groups`, `POST /group-orders` | `001`, `048_gather_trips` (`D3`), `051_group_orders` | `GT-01..04`, `B2`, `C1` · **B/C** |
| 19 | **Giữ hàng có thời hạn (10 phút)** | `MIO`: Đồng hồ `⏳ Đang giữ chỗ 09:48` ở bước Xác nhận thanh toán chống mất túi hiếm | `POST /cart/reservations`, `DELETE /cart/reservations/:id` | **`058_stock_reservations_and_pos_sync`** (`stock_reservations`) | **`A8` · Đợt A** |
| 20 | Sử dụng voucher & Tự áp mã lợi nhất | `MIO`: Kho Ưu đãi Xanh + Tự động áp mã tối ưu lúc Checkout | `GET /catalog/vouchers`, `POST /orders/voucher-preview` | `001`, `018`, `048` (phân bổ pro-rata `D3`) | `A6` (chọn mã) + `C5` (tự áp) · **A/C** |
| 21 | Quản lý phương thức thanh toán | `MIO`: `Hồ sơ xanh` → `Phương thức thanh toán` (MoMo, Ví hoàn tiền MIO, Chuyển khoản sỉ) | `GET /app/config` (`enabled_payment_methods`), `GET /wallet/me` | `030`, `056_customer_wallet` (`D2`) | `A6`, `C5` · **A/C** |
| 22 | Thanh toán trước trên app | `MIO`: Luồng thanh toán gộp 1 lần MoMo / Ví MIO kèm `Idempotency-Key` | `POST /orders/payments/momo`, `POST /orders/groups` | `030`, `034`, `041`, `045`, `048`, `056` | Sẵn có (1 CH) + `GT-02` (N CH) · **A/B** |
| 23 | Xem & theo dõi đơn hàng / lộ trình gom | `MIO`: Tab 2 `Chuyến gom` (`orders.tsx`, `order/[id]/index.tsx`) + Live Activity màn khóa | `GET /orders`, `GET /orders/groups/:id`, `GET /trips/:id/track` + Realtime | `001`, `048`, `057_trip_metrics` | Sẵn có + `B2` + `C2` · **A/B/C** |
| 24 | **Nhận hàng bằng QR hoặc mã chữ 6 ký tự** | `MIO`: Thẻ QR tự tăng độ sáng 100% + Mã chữ `6 ký tự` lưu ngoại tuyến + **Nhờ bạn lấy hộ Zalo** | `GET /orders/:id`, `POST /orders/:id/handoff-link`, `GET /orders/handoff/:token` | `001`, `020`, `048` (`handoff_token_hash`) + `offlineQrCache.ts` | Sẵn có + `B4` (Lấy hộ) · **A/B** |
| 25 | Xem điểm nhận & chỉ đường | `MIO`: Bản đồ chặng dừng `1 → 2 → 3` (`Cooked-last`) + nút 1 chạm Google/Apple Maps | `POST /orders/groups/:id/plan`, `routeDirectionsLinks` | `048_gather_trips`, `core/routing/links.ts` (`D8`) | `GT-03`, `GT-05` · **Đợt B** |
| 26 | Chat với nhà cung cấp | `MIO` (`order/[id]/chat.tsx`) & `MIO Partner` (câu mẫu nhanh + Supabase Realtime) | `GET\|POST /orders/:id/messages`, `PATCH /orders/:id/messages/read` | `021` + Supabase Realtime (`P2-6`) | Sẵn có (thêm chip câu nhanh `A6`) · **Đợt A** |
| 27 | Hủy đơn & hoàn tiền tức thì | `MIO`: Xem trước % hoàn → Hủy hợp lệ → Hoàn thẳng về **Ví MIO** (`0%` rủi ro hoàn trùng) | `GET /orders/:id/cancel-preview`, `POST /orders/:id/cancel` | `030`, `041`, `056_customer_wallet` (`D2`) | Sẵn có + `A6` · **Đợt A** |

### Nhóm III — Hậu mãi, Điểm Uy tín, Vườn cây ESG, Thông báo & Hỗ trợ (Mục 28 – 38)

| STT | Tính năng | Bề mặt & Màn hình đích | API Backend (`/api/v1/...`) | Dữ liệu / SQL | Task & Đợt |
|---|---|---|---|---|---|
| 28 | Khiếu nại đơn hàng | `MIO` (`order/[id]/complaint.tsx` nén ảnh WebP `≤200KB`) & `MIO Partner` (`complaints.tsx`) | `POST /orders/complaints/upload-url`, `POST\|GET /orders/complaints`, `POST .../respond` | `022`, `043b` (private bucket `complaint-evidence`) | Sẵn có · **Đợt A** |
| 29 | Đánh giá sản phẩm | `MIO`: Sheet đánh giá sau khi hoàn tất nhận túi (chấm sao chất lượng món & độ đúng mô tả) | `POST /orders/:id/reviews` (mở rộng `item_ratings[]`) | `001`, `043` (`reviews`) | `A6` · **Đợt A** |
| 30 | Đánh giá nhà cung cấp | `MIO`: Đánh giá thái độ phục vụ & tốc độ bàn giao tại quầy của cửa hàng | `POST /orders/:id/reviews` → cập nhật `seller_reputation` qua RPC `041` | `001`, `041` (`fs_seller_reputation_apply_delta`) | `A6` · **Đợt A** |
| 31 | Nhận & xem thông báo | `MIO`: Tab 4 `Tin báo` (`(buyer)/notifications.tsx`) + Push FCM/APNs | `POST /push/devices`, `GET /notifications`, `PATCH /notifications/:id/read` | `001`, `045_mobile_devices_and_auth` | Sẵn có + `A5` · **Đợt A** |
| 32 | Thông báo cá nhân hóa (Giờ vàng gần nhà) | `MIO`: `Hồ sơ xanh` → Cài đặt nhóm tin báo, khung giờ yên lặng & bán kính `1–2km` | `GET\|PATCH /notifications/preferences` | `055_notification_prefs` (Nghị định 13/2023) | `A6`, `A7` · **Đợt A** |
| 33 | Ví hoàn tiền (Ví MIO) | `MIO`: Thẻ số dư trên `Hộ chiếu xanh` + Màn chi tiết lịch sử bút toán & rút/nạp | `GET /wallet/me`, `POST /wallet/withdraw-to-momo` (tùy chọn), `POST /wallet/topup` (Đợt C) | `030`, `056_customer_wallet` (`D2`) | `A6` (lõi) + `C5` (nạp) · **A/C** |
| 34 | Thống kê cá nhân & Điểm uy tín | `MIO`: `Hộ chiếu xanh` (số bữa/kg/tiền tiết kiệm + Điểm uy tín `0–100` & quy tắc Nhãn Đỏ) | `GET /customers/me/trust`, `GET /eco-impact/me` | `006_eco_impact_tracker`, `019` | Sẵn có · **Đợt A** |
| 35 | Theo dõi tác động ESG cá nhân | `MIO`: `Hộ chiếu xanh` (kg thực phẩm cứu, kg CO₂e giảm, lít nước tiết kiệm + xuất ảnh chia sẻ) | `GET /eco-impact/me`, `GET /engagement/streak` | `006`, `054_streaks_and_trust_garden` | `B6` · **Đợt B** |
| 36 | **Vườn cây uy tín (`Trust Garden`)** | `MIO`: `🌳 Vườn Cây Uy Tín` trong `Hồ sơ xanh` (4 cấp cây, tưới giọt xanh từ đơn đúng hẹn, mở khóa mã ưu đãi) | `GET /engagement/garden`, `POST /engagement/garden/water` | **`054_streaks_and_trust_garden`** (`trust_gardens`) | **`B6` (mở rộng `B9`) · Đợt B** |
| 37 | Giới thiệu bạn bè & Ưu đãi lần đầu | `MIO`: `Hồ sơ xanh` → Mã giới thiệu cá nhân (`MIO-XXXX`), thưởng kép khi bạn hoàn tất đơn đầu | `GET /customers/me/referral`, `POST /customers/referral/redeem` | `054` (`referral_codes`, `referral_redemptions`) | `B6` · **Đợt B** |
| 38 | Quản lý yêu cầu hỗ trợ, FAQ & Chính sách | `MIO`: Trung tâm Trợ giúp (tạo & theo dõi ticket hỗ trợ, tra cứu FAQ, Điều khoản, Chính sách & Xóa TK) | `POST\|GET /support/tickets`, `GET /support/faqs`, `POST /profile/me/delete` | `001`, `043`, `046` (`account/delete.tsx`) | Sẵn có + `A6` · **Đợt A** |

### Nhóm IV — Doanh nghiệp, Đa chi nhánh, Đồng bộ POS & Vận hành Quầy (Mục 39 – 50)

| STT | Tính năng | Bề mặt & Màn hình đích | API Backend (`/api/v1/...`) | Dữ liệu / SQL | Task & Đợt |
|---|---|---|---|---|---|
| 39 | Đăng ký & xác minh TK doanh nghiệp (KYB) | `MIO Partner`: Onboarding chụp GPKD/MST/CCCD (OCR) → chờ Admin duyệt tại `/admin/#/verify` | `POST /profile/onboarding/partner`, `POST /kyc/upload-url` | `001`, `043b` (`kyc-documents`), `047` | `A2`, `C4` (OCR) · **A/C** |
| 40 | Quản lý hồ sơ doanh nghiệp & trạng thái mở quầy | `MIO Partner`: Đổi trạng thái `Đang mở · Đông khách · Tạm nghỉ`, khung giờ mở cửa & thông tin quầy | `GET\|PATCH /partner/profile`, `PATCH /catalog/stores/:id` | `001`, `016` (`opening_schedule`) | `A2` · **Đợt A** |
| 41 | Quản lý nhiều chi nhánh & phân quyền (`RBAC`) | `MIO Partner` (Bộ đổi chi nhánh + nhập mã mời nhân viên) & Web Chuỗi | `GET /partner/stores`, `POST /partner/stores/:id/members/invite`, `POST /partner/members/join` | `047_reference_products_and_store_members` (`organizations → stores → store_members`: `owner/manager/cashier_qr`, `D7`) | `A2` (lõi) + `C6` (tổng hợp chuỗi) · **A/C** |
| 42 | Đăng hàng cận date siêu tốc (Barcode / 1 Ảnh / Túi) | `MIO Partner`: Tab `Tồn HSD` (`Quét barcode ≤1s` từ 1.000 SKU, `1 ảnh = 1 deal` AI, `Túi Bất Ngờ`) | `GET /catalog/reference`, `POST /partner/products/suggest-from-image`, `POST /partner/mystery-bags` | `047` (`D5`), `049` (`D6`) | `A3`, `A4`, `B1` · **A/B** |
| 43 | Quản lý tồn kho & Nhãn Xanh, Vàng, Đỏ (+ Xả 3 tầng) | `MIO Partner`: Tab `Tồn HSD` (gạt Còn/Tạm dừng 1 chạm) & Tab `Xả 3 tầng` (*Nhãn Vàng → Túi Đỏ → Quyên tặng*) | `GET /partner/products`, `PATCH /catalog/products/:id`, `PATCH /partner/golden-hours` | `001`, `016`, `050_store_golden_hours` | Sẵn có + `A7` · **Đợt A** |
| 44 | **Đồng bộ tồn kho định kỳ (POS / ERP / CSV)** | `MIO Partner` (trạng thái đồng bộ & nút `Đồng bộ ngay`) + Web Chuỗi cấu hình kết nối 15 phút/lần | `GET\|PUT /partner/pos-sync/config`, `POST /partner/pos-sync/trigger`, `POST /webhooks/pos-inventory` | **`058_stock_reservations_and_pos_sync`** (`pos_sync_configs`, `pos_sync_runs`) | **`C7` · Đợt C** *(Webhook/CSV mở sớm từ B)* |
| 45 | Xử lý đơn hàng & xác nhận bàn giao tại quầy | `MIO Partner`: Tab `Quầy QR` (đếm ngược SLA 10p, xem ETA khách cách bao xa, quét QR / nhập mã 6 ký tự) | `GET /partner/dashboard`, `GET /partner/orders/:id/customer-eta`, `PATCH /orders/:id/status` | `001`, `039` (`live_locations` ẩn tọa độ thô) | Sẵn có · **Đợt A** |
| 46 | Báo cáo & đối soát cơ bản (Ví đối tác) | `MIO Partner`: Tab `Ví & ESG` (`wallet.tsx` bảo vệ sinh trắc FaceID/Vân tay, rút doanh thu, xem kỳ chốt) | `GET /partner/wallet`, `GET\|POST /partner/withdrawals`, `GET\|POST /partner/payout-account` | `030_wallet_ledger`, `035_payout_accounts` | Sẵn có + `C4` · **A/C** |
| 47 | **Báo cáo tác động ESG cho đối tác (Chuẩn GRI)** | `MIO Partner` (Tab `Ví & ESG` thẻ tóm tắt + tải PDF) & Web Đối tác | `GET /eco-impact/partner`, `POST /esg/certificates/generate`, `GET /esg/certificates/:id` | `006` + **`059_donation_receipts_and_esg_certificates`** (`esg_certificates`) | **`C8` · Đợt C** *(số liệu live từ A)* |
| 48 | Hỏi đáp & hướng dẫn nghiệp vụ cho nhân viên quầy | `MIO Partner`: Sổ tay SOP quy chuẩn đóng gói Nhãn Đỏ, an toàn thực phẩm & quy trình quét bàn giao | `GET /support/partner-guides` (cache offline cho nhân viên ca mới) | `043` / tĩnh có phiên bản | `A2` · **Đợt A** |
| 49 | Tích hợp AI Assistant cho đối tác | `MIO Partner`: Gợi ý mức giảm giá/số lượng Túi Bất Ngờ tối ưu theo giờ đóng cửa & hỏi đáp SOP nhanh | `POST /ai/ops-assistant` | `026` + `059` (`ai_assistant_logs`) | `B8` · **Đợt B** |
| 50 | Luồng quyên tặng cuối ngày từ doanh nghiệp | `MIO Partner`: Nút 1 chạm `Quyên tặng phần còn dư` + tự động chuyển Túi Bất Ngờ ế lúc đóng quầy | `POST /donations`, `POST /donations/from-product`, `PATCH /donations/:id/{packed,handover}` | `001`, `023`, `049` (`auto_donate`) | `A5`, `B1` · **A/B** |

### Nhóm V — Tổ chức Từ thiện, Tình nguyện viên & Trang Quản trị Hệ thống (Mục 51 – 56)

| STT | Tính năng | Bề mặt & Màn hình đích | API Backend (`/api/v1/...`) | Dữ liệu / SQL | Task & Đợt |
|---|---|---|---|---|---|
| 51 | Đăng ký & xác minh tổ chức từ thiện (KYB) | `MIO` / `MIO Partner`: Gửi giấy phép hoạt động xã hội → Admin duyệt kích hoạt cả quyền nhận lô `0đ` lẫn bậc giá trợ giá | `POST /profile/onboarding/charity`, `POST /kyc/upload-url` | `001`, `040_charity_rls_and_hardening`, `052` (`buyer_orgs.charity_id`) | `A5`, `B3` · **A/B** |
| 52 | Luồng quyên tặng `0đ` & Mua trợ giá từ thiện (`D4`) | `MIO Partner` (`(charity)` nhận lô tặng `0đ`) + `MIO` (`(wholesale)` đặt mua gom trả tiền hưởng **`charity_price_cents` + `0đ` phí sàn**) | `GET /donations`, `PATCH /donations/:id/accept` **và** `POST /wholesale/needs`, `POST /wholesale/needs/:id/accept` | `001`, `027` (`donations` 0đ) + `052_wholesale` (`charity_price_cents`, `D4`) | `A5` (0đ) + `B3` (trợ giá) · **A/B** |
| 53 | **Biên nhận & chứng nhận quyên tặng** | `MIO Partner`: Ký xác nhận bàn giao 3 bên (Cửa hàng — TNV — Bếp Từ thiện) kèm ảnh minh chứng → sinh Biên nhận điện tử PDF/QR | `POST /donations/:id/receipt`, `GET /donations/:id/receipt`, `GET /esg/certificates` | `023` + **`059_donation_receipts_and_esg_certificates`** (`donation_receipts`) | **`C8` · Đợt C** *(ảnh bàn giao sẵn từ A)* |
| 54 | Điều phối đội Tình nguyện viên & Slot thu gom | `MIO Partner`: `(charity)` gán TNV, theo dõi GPS live & `(volunteer)` nhận Slot định kỳ, chụp ảnh offline, GPS tự ngắt | `GET\|POST /slots`, `POST /slots/:id/claim`, `/volunteer/tasks*`, `GET /charity/volunteers/live` | `023`, `039`, `046`, `053_pickup_slots` | Sẵn có + `B5` + `C3` · **A/B/C** |
| 55 | AI Chatbot hỗ trợ điều phối từ thiện | `MIO Partner` (`(charity)`): Tóm tắt nhanh các lô quyên tặng sắp hết hạn quanh bán kính & gợi ý phân ca TNV | `POST /ai/ops-assistant` (chế độ `charity_coordinator`) | `026` + `059` (`ai_assistant_logs`) | `B8` · **Đợt B** |
| 56 | **Trang quản trị toàn sàn (Admin Portal)** | **Web `/admin/`** (19 màn ES Modules đã xây + bổ sung widget KPI Chuyến gom, duyệt `buyer_orgs`, giám sát POS Sync & cấp ESG) | `/api/v1/admin/*` (`accounts, stores, charities, orders, donations, payouts, verify, rules, esg, trip-metrics`) | `030..044` + `057_trip_metrics` + `058` + `059` | Đã có nền + `GT-08`, `C7`, `C8` · **B/C** |

---

## 4. Kiến Trúc Cơ Sở Dữ Liệu Mở Rộng (`047 – 059`) & An Toàn Tiền Tệ

Toàn bộ 13 migration mới tuân thủ nghiêm ngặt chuẩn **Expand-Contract, Idempotent 100%, `SET LOCAL lock_timeout = '5s'`, RLS bật + `REVOKE ALL FROM anon, authenticated` (chỉ đi qua Backend `service_role`)** — chi tiết bảng cột tại [61-SQL-VA-API-MOI.md](file:///D:/MIO/Plan/mobile/61-SQL-VA-API-MOI.md):

| Số SQL | Tên migration | Đợt | Vai trò cốt lõi trong hệ thống |
|---|---|---|---|
| `047` | `047_reference_products_and_store_members.sql` | A (`A2, A3, C6`) | Nạp đủ 1.000 dòng `products.csv` (`barcode` nullable + `variant_name`, `D5`) & phân quyền đa chi nhánh `organizations → stores → store_members (owner/manager/cashier_qr)` (`D7`). |
| `048` | `048_gather_trips.sql` | B (`GT-01, B2, B4`) | Đơn tổng `order_groups` (thu 1 lần phí sàn `2.000đ` phân bổ pro-rata `D3`), `gather_trips`, `gather_trip_stops`, `travel_matrix_cache`, token lấy hộ 1 lần `handoff_token_hash`. |
| `049` | `049_mystery_bags.sql` | B (`B1`) | Cột `products.listing_kind = 'standard' \| 'mystery_bag'` (`D6`) + bảng `mystery_bags` giữ nguyên tính nguyên tử của RPC kho `041` và tự chuyển tặng khi đóng cửa. |
| `050` | `050_store_golden_hours.sql` | A (`A7`) | Cấu hình xả kệ tự động theo khung giờ đóng cửa (`effective_price_cents`, `golden_hour_until`). |
| `051` | `051_group_orders.sql` | C (`C1`) | Đơn nhóm văn phòng/chung cư: mỗi thành viên tự thanh toán phần mình, gộp 1 mã QR nhận hàng. |
| `052` | `052_wholesale.sql` | B (`B3, GT-14`) | Tách `buyer_orgs` & `wholesale_needs` ghép trên `public.products` thương mại; áp `wholesale_price_cents` cho quán/sỉ và **`charity_price_cents` + miễn phí sàn `0đ`** cho Tổ chức từ thiện mua trả tiền (`D4`). |
| `053` | `053_pickup_slots.sql` | B (`B5`) | Lịch ca thu gom định kỳ hàng tuần cho Tình nguyện viên, tự nhân đôi điểm thưởng khi ca vắng người nhận trước 2 giờ. |
| `054` | `054_streaks_and_trust_garden.sql` | B (`B6, B9`) | Chuỗi ngày cứu thực phẩm (`streaks`), thử thách tuần, **Vườn cây Uy tín (`trust_gardens` 4 cấp)** và mã giới thiệu bạn bè (`referral_codes`). |
| `055` | `055_notification_prefs.sql` | A (`A7`) | Tùy chọn thông báo cá nhân hóa, giờ yên lặng và bán kính nhắc cận hạn opt-in chuẩn Nghị định 13/2023. |
| `056` | `056_customer_wallet.sql` | A (`A6`) → C (`C5`) | Mở rộng `public.wallets` (`owner_type='customer'`) dùng chung sổ cái kép `fs_post_ledger` (`D2`), triệt tiêu 100% lỗi hoàn tiền 2 lần hoặc chi âm ví. |
| `057` | `057_trip_metrics.sql` | B (`GT-08`) → C (`C3`) | Bảng đo lường 9 KPI thực chiến của Chuyến gom (`trip_metrics`) và gom cụm nhiều chuyến cho TNV (`trip_batches`). |
| `058` | `058_stock_reservations_and_pos_sync.sql` | A (`A8`) → C (`C7`) | **Giữ hàng có thời hạn 10 phút (`stock_reservations`)** lúc thanh toán chống tranh chấp túi hiếm + **Cấu hình & nhật ký đồng bộ tồn kho POS định kỳ (`pos_sync_configs`, `pos_sync_runs`)**. |
| `059` | `059_donation_receipts_and_esg_certificates.sql` | B (`B8`) → C (`C8`) | **Biên nhận bàn giao quyên tặng điện tử (`donation_receipts`)**, **Chứng nhận Tác động ESG chuẩn GRI có mã băm kiểm chứng (`esg_certificates`)** và nhật ký kiểm soát chi phí/an toàn AI (`ai_assistant_logs`). |

---

## 5. Lộ Trình Thực Thi 3 Đợt (24 Tuần) & Cơ Chế Điều Phối Sprint

Chi tiết từng task, phụ thuộc và tiêu chí nghiệm thu đặt tại [60-BACKLOG-3-DOT.md](file:///D:/MIO/Plan/mobile/60-BACKLOG-3-DOT.md):

| Đợt | Khung thời gian | Mục tiêu cốt lõi & Các gói công việc (`Task IDs`) | Hạ tầng yêu cầu | Cổng nghiệm thu phát hành (Release Gate) |
|---|---|---|---|---|
| **Đợt A**<br>*(Nền tảng Độc bản v6 + Nguồn cung nhanh + Giữ chỗ & Ví)* | **Tuần 1 – 8** | • **`A1`**: Chuẩn hóa SDK ổn định (`D9`), EAS 6 profile, Sentry, Analytics<br>• **`A2`**: Tách 2 variant `MIO` / `MIO Partner` (`D1`), đa chi nhánh `store_members` (`D7`), Onboarding + Sổ tay SOP<br>• **`A3` + `A4`**: Quét barcode 1.000 SKU (`D5`) + Đăng món bằng 1 ảnh AI<br>• **`A5`**: Nút Quyên tặng cuối ca + Hộp thư Charity + Push FCM Charity<br>• **`A6`**: Hoàn thiện UI v6 (Tìm kiếm, Lọc, Yêu thích, Mua lại, Đánh giá kép, FAQ/Ticket) + Ví MIO trên sổ cái kép (`D2`)<br>• **`A7`**: Giờ vàng tự động + Push cận hạn gần nhà<br>• **`A8`**: **Giữ hàng có thời hạn 10 phút (`stock_reservations`)** | **Nấc 1** (Netlify Functions + CDN Cache + Supabase hiện hữu; `< 80.000` lượt Function/tháng) | • TestFlight nội bộ `MIO v2.0` & `MIO Partner v1.0` + Android Internal Testing<br>• Crash-free ≥ 99%, đối soát sổ cái lệch `0đ`, quét barcode form đầy `≤ 1s` |
| **Đợt B**<br>*(Chuyến gom + Mua Tổ chức/Trợ giá + AI + Vườn cây Uy tín)* | **Tuần 9 – 16** | • **`B1`**: Túi Bất Ngờ Cuối Ngày (`listing_kind='mystery_bag'`, `D6`)<br>• **`GT-01..06` + `B2` + `GT-08`**: Động cơ Chuyến gom đa cửa hàng (`1 lần phí sàn 2.000đ`, `Cooked-last`, Bản đồ `openfreemap`, Replan & hoàn tiền lẻ, KPI Admin)<br>• **`B3` (`GT-14`)**: Đặt sỉ thương mại & **Mua trợ giá Từ thiện (`charity_price_cents` + `0đ` phí sàn, `D4`)**<br>• **`B4` (`GT-07`)**: Nhờ bạn lấy hộ 1 chạm qua Zalo (`handoff_token_hash`)<br>• **`B5`**: Slot thu gom định kỳ cho TNV + theo dõi TNV live<br>• **`B6` (`+B9`)**: Streak, Giới thiệu bạn bè & **Vườn cây Uy tín 4 cấp (`trust_gardens`)**<br>• **`B8`**: **Trợ lý AI tìm bữa tối ngôn ngữ tự nhiên & AI Nghiệp vụ Đối tác/Điều phối**<br>• **`B7`**: Bộ 6 luồng E2E tự động trên Maestro | **Nấc 1 mở rộng** (Supabase Realtime cho đơn/chuyến để cắt 85% polling; Staging tách biệt hoàn toàn khỏi Production) | • Pilot thực địa TP.HCM: **200 khách hàng + 20 cửa hàng + 2 tổ chức từ thiện**<br>• Tuyến khả thi `≥ 92%`, đơn gộp ≥ 2 tiệm đạt `≥ 15%`, AI không gợi ý sai tồn kho (`0%` SKU ảo) |
| **Đợt C**<br>*(Quy mô Chuỗi POS + Đơn nhóm + Chứng nhận ESG + Lên Store)* | **Tuần 17 – 24** | • **Hạ tầng Nấc 2 (Làm đầu Đợt C trước khi nộp Store):** Chuyển API sang Container Singapore (`https://api.mio.vn`) không downtime + Supabase Pro + Managed Redis/BullMQ (`Plan/TASKS.md` mục 5.1)<br>• **`C1`**: Đơn nhóm văn phòng/chung cư<br>• **`C2`**: iOS Live Activity (Dynamic Island) & Android Widget<br>• **`C3`**: MapLibre Native (`openfreemap`) + Batching `splitBetweenTwo` / VROOM cho TNV<br>• **`C4` + `C5` + `C6`**: OCR KYB, Voucher quán, Tự áp combo Voucher tối ưu + Nạp Ví, Quản trị tổng hợp Đa chi nhánh<br>• **`C7`**: **Đồng bộ tồn kho POS/ERP định kỳ 15 phút (`pos_sync_configs`)**<br>• **`C8`**: **Biên nhận quyên tặng điện tử 3 bên & Chứng nhận Tác động ESG chuẩn GRI (PDF/QR)** | **Nấc 2 Bắt buộc** (`api.mio.vn` 2 instances + Worker riêng + Supabase Pro PITR + Redis + R2) | • **Phát hành chính thức trên Apple App Store & Google Play Store**<br>• Vượt qua 100% mục kiểm định tại `70-QA-CHECKLIST.md` |

---

## 6. Quy Trình Triển Khai An Toàn Khi Bắt Đầu Code (Sprint Governance)

Khi Chủ dự án ra lệnh bắt đầu triển khai code (ví dụ qua luồng `"Chạy sprint:"` theo `AGENTS.md`), đội ngũ Agent / Dev bắt buộc tuân thủ 6 chốt chặn sau:

1. **Chia việc qua `.sprint/task_board.json` (`python System/sprint/board.py`):** Phân rã từng task `A1..C8` thành các đơn vị độc lập giao cho `worker_nho` (ETL, cấu hình, fixture), `worker_trung` (UI màn hình chuẩn v6, client service, unit test) và `worker_manh` (SQL migration, RPC sổ cái/giữ kho, thuật toán tuyến, bảo mật phân quyền), sau đó bắt buộc qua **`reviewer` độc lập** chấm từng tiêu chí nghiệm thu.
2. **Bảo vệ tuyệt đối Hệ thống Web & `/admin/` đang chạy thật:** Mọi cột/bảng mới đều tương thích ngược; mọi tính năng mới nằm sau `feature_flags` của `GET /app/config` (mặc định `false` trên production cho tới khi nghiệm thu xong).
3. **Cổng Kiểm tra Tự động Bắt buộc trước khi đóng mỗi Task:**
   - Backend & Web: `npm run test:ci` (`typecheck` + `check` + `lint` + unit tests + `check:openapi` + `test:order` + `test:admin` + `test:location`).
   - Mobile App: `npx --prefix App tsc --noEmit` + `npm run test:mobile` + Maestro E2E flow.
   - Database: `node System/scripts/ci-verify-sql.mjs` trên Postgres sạch.
4. **Không tự ý chạy SQL trên Production (`idhpydhlgnxjjtyrgfkj`) và không `git push` lên remote** khi chưa có xác nhận tường minh của Chủ dự án.

---

## 7. Chỉ Mục Toàn Bộ Bộ Tài Liệu Đặc Tả Chi Tiết (`Plan/mobile/`)

| Tệp đặc tả | Vai trò trong bộ kế hoạch |
|---|---|
| [00-TONG-QUAN.md](file:///D:/MIO/Plan/mobile/00-TONG-QUAN.md) | Tầm nhìn, 6 nhóm người dùng, kiến trúc 2 app 1 codebase, 9 quyết định `D1–D9` và KPI tổng |
| [01-KE-HOACH-TONG-THE-HE-THONG-APP.md](file:///D:/MIO/Plan/mobile/01-KE-HOACH-TONG-THE-HE-THONG-APP.md) | **Tệp này:** Kiến trúc tổng thể E2E, Ma trận truy vết đủ **56/56 tính năng**, lộ trình `047–059` & quản trị Sprint |
| [10-NGHIEN-CUU-THI-TRUONG.md](file:///D:/MIO/Plan/mobile/10-NGHIEN-CUU-THI-TRUONG.md) | Phân tích thị trường Việt Nam, Food Bank và bài học từ Too Good To Go, Flashfood, Olio, GrabMore, Choco |
| [20-TINH-NANG-WEB-XUONG-APP.md](file:///D:/MIO/Plan/mobile/20-TINH-NANG-WEB-XUONG-APP.md) | Kiểm kê 4 cổng Web hiện hữu → phân loại Mang xuống App / Giữ trên Web / Deep-link & ánh xạ 56 tính năng |
| [21-TINH-NANG-WOW.md](file:///D:/MIO/Plan/mobile/21-TINH-NANG-WOW.md) | Đặc tả nghiệp vụ chi tiết **17 mô-đun đột phá (`W1–W17`)** tạo lợi thế cạnh tranh của MIO |
| [30-CHUYEN-GOM-THUAT-TOAN.md](file:///D:/MIO/Plan/mobile/30-CHUYEN-GOM-THUAT-TOAN.md) | Mô hình toán học, quy tắc chuỗi lạnh `Cooked-last`, gợi ý tiệm cùng đường, batching TNV & ví dụ tính tay |
| [40-UX-VA-LUONG-MAN-HINH.md](file:///D:/MIO/Plan/mobile/40-UX-VA-LUONG-MAN-HINH.md) | Hệ ngôn ngữ thiết kế **Độc bản MIO v6** đã duyệt, sơ đồ tab 6 vai trò, luồng màn hình, offline & accessibility |
| [50-KY-THUAT-VA-HA-TANG.md](file:///D:/MIO/Plan/mobile/50-KY-THUAT-VA-HA-TANG.md) | Nền Expo SDK ổn định (`D9`), cấu hình `APP_VARIANT`, `openfreemap`, ngân sách quota Nấc 1→Nấc 2, bảo mật & chi phí |
| [60-BACKLOG-3-DOT.md](file:///D:/MIO/Plan/mobile/60-BACKLOG-3-DOT.md) | Danh sách toàn bộ task `A1–A8`, `B1–B9`, `C1–C8`, `GT-01..24`, đồ thị đường găng & mẫu nạp `board.py` |
| [61-SQL-VA-API-MOI.md](file:///D:/MIO/Plan/mobile/61-SQL-VA-API-MOI.md) | Đặc tả chi tiết từng bảng/cột/ràng buộc của **13 SQL migration (`047–059`)** và **35 API endpoints mới** |
| [70-QA-CHECKLIST.md](file:///D:/MIO/Plan/mobile/70-QA-CHECKLIST.md) | Cổng kiểm định chất lượng trên thiết bị thật, tuân thủ Apple App Store / Google Play & Nghị định 13/2023 |
| [90-LICH-SU-APP-1-6.md](file:///D:/MIO/Plan/mobile/90-LICH-SU-APP-1-6.md) | Lịch sử xây dựng nền tảng `App/` qua 6 đợt trước để kế thừa đúng và không đập đi làm lại |
