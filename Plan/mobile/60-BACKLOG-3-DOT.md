# 60 · Backlog 3 đợt — MIO Mobile (A / B / C)

> Phiên bản: 2.0 · Ngày: 2026-12-01 · Trạng thái: Đã chốt toàn hệ thống (Prototype v6, D1–D9, đủ 56/56 tính năng) · Thuộc bộ: Plan/mobile/

Tệp này là backlog thực thi của bộ plan mobile. Nó gộp 12 tính năng wow (W1–W12, tệp 21), nhóm task "Chuyến gom" GT-xx (tệp 30) và các hạng mục kỹ thuật (tệp 50) thành 3 đợt phát hành, mỗi đợt 6–8 tuần. Số SQL (047–057) và tên API lấy đúng theo bảng đánh số thống nhất trong Brief mục 6; chi tiết cột/RLS/API xem tệp `61-SQL-VA-API-MOI.md`.

## 1. Cách đọc backlog

| Trường | Ý nghĩa |
|---|---|
| id | `A1…A7`, `B1…B7`, `C1…C6` là task đợt; `GT-xx` là task Chuyến gom (giữ nguyên mã của tệp 30, được xếp vào đợt tương ứng). |
| Effort | S = 1–3 ngày-người · M = 4–8 ngày-người · L = 9–15 ngày-người · XL = >15 ngày-người. Ước lượng cho 1 dev mobile + 0,5 dev backend đã quen codebase. |
| Vai trò/app | `MIO` (app khách: buyer/wholesale), `Partner` (app đối tác: partner/charity/volunteer), `BE` (Express + Netlify Functions), `SQL`. |
| Trạng thái | `cho` (chờ), `dang_chay`, `cho_review`, `dat`, `fail`, `can_lam_lai`, `bi_chan`, `chua_dat` — trùng bộ trạng thái của `System/sprint/board.py` để nhập thẳng vào task board. |
| Phụ thuộc | Task chỉ bắt đầu khi mọi task trong cột này đã `dat`. |
| Nghiệm thu | Tiêu chí đo được; Reviewer độc lập chấm từng dòng, không chấm "cảm tính". |
| Flag | Tên feature flag trong `feature_flags` của `GET /app/config` (`Web/BE/src/services/appConfigService.ts`) để bật/tắt không cần phát hành lại. |

Quy ước chung cho mọi task: không chạy SQL lên production, không push remote, không sửa tên tệp HTML web (CLAUDE.md mục 3); SQL mới idempotent + `SET LOCAL lock_timeout = '5s'` theo mẫu `System/database/User/046_volunteer_sessions_and_account_deletion.sql`. Các điểm đi lệch hoặc bổ sung so với Brief mục 6 (052 mở rộng `charity_needs`, 049 product ẩn mỗi túi, 056 tách khỏi `wallets`, cột/bảng thêm, rate limit, cơ chế env flag) liệt kê ở tệp `61-SQL-VA-API-MOI.md` mục "Giả định và đề xuất cần chủ dự án duyệt".

## 2. Đợt A — "Nền Độc bản v6 + Bán nhanh + Giữ chỗ & Ví" (tuần 1–8)

**Mục tiêu:** đưa app lên nền Expo SDK ổn định (`D9`), hoàn thiện giao diện Độc bản MIO v6 đã duyệt, tách 2 variant (`MIO` & `MIO Partner`), giúp cửa hàng đăng hàng nhanh gấp 3 (quét barcode / 1 ảnh), mở giữ chỗ tồn kho 10 phút và Ví hoàn tiền MIO trên sổ cái kép.

**Kết quả phát hành:** TestFlight MIO v2.0 (nội bộ ≤25 người) + MIO Partner v1.0 (TestFlight + Play Internal Testing); 0 crash-free session <99% trên Sentry trong 7 ngày cuối đợt.

| id | Tên | App | Effort | Phụ thuộc | Tiêu chí nghiệm thu | SQL/API | Tái dùng (đường dẫn thật) | Kiểm thử |
|---|---|---|---|---|---|---|---|---|
| A1 | Chuẩn hóa nền Expo SDK ổn định (SDK 52 / SDK 54 LTS), Sentry, analytics 18 sự kiện, EAS Update | MIO+Partner | M | — | `npm run test:mobile` xanh; `npx expo-doctor` 0 lỗi nghiêm trọng; cấu hình EAS 6 profile (`{development,staging,production} × {buyer,partner}`) trong `App/eas.json`; `ForceUpdateGate` chặn đúng `min_version`; 18 sự kiện analytics trong `App/src/services/analytics.ts`, không gửi lat/lng thô | không | `App/app.config.ts`, `App/eas.json`, `App/src/components/ForceUpdateGate.tsx`, `App/src/services/volunteerBackgroundGps.ts`, `App/src/services/mapProvider.ts` | Jest services + Maestro smoke 1 flow |
| A2 | 2 variant `APP_VARIANT=buyer\|partner` (`vn.mio.foodsave` & `vn.mio.partner`), role switcher, onboarding 5 tệp | MIO+Partner | M | A1 | 2 bundle id build độc lập qua `extra.appVariant`; `lastRole` lưu qua `App/src/services/secureStorage.ts`; nhân viên siêu thị nhập mã mời vào `store_members` (`owner/manager/cashier_qr`) không phải chờ Admin duyệt lại cửa hàng; onboarding ≤3 màn mỗi tệp | SQL 047 (`organizations`, `stores.organization_id`, `store_members`) | `App/src/context/AuthContext.tsx`, `App/app/(auth)/login.tsx`, `App/app/(auth)/register.tsx`, `Web/BE/src/services/onboardingService.ts` | Jest + Maestro 5 tệp onboarding |
| A3 | W6 "Quét là xong": barcode nullable → tự điền 1.000 SKU `reference_products`, tìm tên nhanh & OCR hạn | Partner | M | A2 | 1.000 dòng `products.csv` nạp đủ vào `reference_products` (`barcode` nullable + giữ `variant_name` Thùng/Gói lẻ): 383 barcode WinMart/GO! quét ra ngay ≤1 s (SQLite cache) + tìm nhanh theo tên cho Co.op/MM Mega; 10 món/lượt offline xếp hàng | SQL 047 (`reference_products`); `GET /catalog/reference?barcode=\|q=\|since=` | `App/app/(partner)/scan.tsx`, `App/app/(partner)/products.tsx`, `App/src/services/partnerClient.ts`, `Web/BE/src/routes/catalogRoutes.ts`, `Web/BE/src/core/labels/index.ts` | Jest cho mapper CSV→cột; Maestro "đăng 10 món" |
| A4 | W7 "1 ảnh = 1 deal" | Partner | M | A2 | AI trả gợi ý tên/nhóm/giá/hạn ≤4 s p90; người dùng sửa ≤1 ô rồi lên kệ trong 3 chạm; ảnh nén ≤60 KB WebP; lỗi AI → form trống vẫn đăng được | `POST /partner/products/suggest-from-image` | `Web/BE/src/routes/partnerRoutes.ts` (`/product-images/upload-url` đã có), `Web/BE/src/services/partnerService.ts`, `App/app/(partner)/products.tsx` | Jest mock Vision; Maestro |
| A5 | "Tặng phần còn lại" 1 nút + Charity inbox nhận/từ chối + mở Push FCM cho `charity` | Partner+BE | M | A2 | Cuối ngày 1 nút tạo donation từ SP còn tồn (≤2 chạm); mở `pushAuth.ts` & `notificationService.ts` cho vai trò `charity`; charity nhận push và chấp nhận/từ chối trong app | Cập nhật `pushAuth.ts`, `notificationService.ts` | `Web/BE/src/services/donationService.ts`, `Web/BE/src/services/charityService.ts`, `Web/BE/src/services/notificationService.ts`, `App/src/services/pushClient.ts` | Jest + Maestro |
| A6 | Địa chỉ đã lưu, cài đặt thông báo/ngôn ngữ, Ví MIO trên sổ cái kép (`wallets` + `fs_post_ledger`) | MIO+BE | S | A1 | Tắt nhóm push `orders/chat/promo` có hiệu lực; `GET /wallet/me` đọc từ `public.wallets` (`owner_type='customer'`), hoàn tiền `escrow -> customer_wallet` không gọi trùng MoMo, đối soát lệch 0đ | SQL 056 (mở rộng `wallets` & `payment_method`); `GET /wallet/me` | `App/app/(buyer)/profile.tsx`, `Web/BE/src/services/ledgerService.ts`, `Web/BE/src/services/orderService.ts` | Jest ví: hoàn tiền idempotent, 0 double-refund |
| A7 | W2 Giờ vàng + W11 push "cận hạn gần bạn" | MIO+Partner+BE | M | A1, A6 | Cron 15' cập nhật `products.effective_price_cents` + `golden_hour_until` đúng cho ≥95% SP trong khung; Home có khối "Khung Giờ Cứu Gấp" chuẩn v6; push ≤1/ngày/người, tắt được, geofence 1–2 km chỉ dùng vị trí làm tròn 3 chữ số | SQL 050, 055; `PATCH /partner/golden-hours` | `Web/BE/functions/automation-cron.ts`, `Web/BE/src/services/labelAutomationService.ts`, `Web/BE/src/services/fcmAdapter.ts`, `App/app/(buyer)/index.tsx` | Unit cron; Maestro countdown |
| A8 | **W13 Giữ hàng có thời hạn 10 phút (`stock_reservations`)** | MIO+BE+SQL | S | A1 | Khi người mua vào bước xác nhận thanh toán, giữ suất tạm TTL `10 phút`; 2 khách tranh 1 túi cuối → đúng 1 người `200`, người kia `409`; hủy hoặc quá 10 phút cron/RPC tự giải phóng 100% kho | SQL 058 (`stock_reservations`); `POST /cart/reservations`, `DELETE /cart/reservations/:id` | `Web/BE/src/services/cartService.ts`, `orderService.ts`, `App/app/(buyer)/cart.tsx` | Jest concurrency giữ suất cuối |

Flag Đợt A: `app_variant_partner`, `scan_autofill`, `photo_deal_ai`, `golden_hour`, `closing_push`, `stock_reservation`.

## 3. Đợt B — "Wow + tệp sỉ + Chuyến gom Nấc 1" (tuần 9–16)

**Mục tiêu:** tăng giá trị mỗi lượt mở app (túi bí mật, streak), mở tệp khách sỉ/tổ chức, và cho phép giỏ nhiều cửa hàng với tuyến tự đi (mode `self`).

**Kết quả phát hành:** Internal Testing 200 khách + 20 cửa hàng TP.HCM; KPI pilot Brief 4.4 bắt đầu đo (km/đơn con, tuyến khả thi ≥92%, tách chuyến ≤8%).

| id | Tên | App | Effort | Phụ thuộc | Tiêu chí nghiệm thu | SQL/API | Tái dùng | Kiểm thử |
|---|---|---|---|---|---|---|---|---|
| B1 | W1 Túi Bất Ngờ Cuối Ngày (`listing_kind='mystery_bag'`, `D6`) | MIO+Partner | M | A3 | Partner tạo túi ≤4 chạm; giá ≤½ tổng giá gốc (CHECK SQL); túi ế lúc đóng cửa tự chuyển donation (cron); Web cũ lọc `listing_kind='standard'` không bị ảnh hưởng, RPC giữ kho `041` dùng chung nguyên vẹn | SQL 049; `POST /partner/mystery-bags` | `Web/BE/src/services/cartService.ts`, `Web/BE/src/services/orderService.ts`, `App/src/context/CartContext.tsx`, `App/src/components/ProductCard.tsx` | Jest + Maestro |
| B2 | Giỏ đa CH + `order_groups` + màn "Chuyến của bạn" (gồm GT-01 + GT-02 — dòng riêng bên dưới chỉ để theo dõi — + màn tuyến/QR từng đơn) | MIO+BE+SQL | L | A1, B1, GT-03 | Tổng hợp tiêu chí GT-01 + GT-02; thêm: màn hiển thị thứ tự điểm, ETA, QR offline từng đơn con từ `offlineQrCache.ts`; 1 dòng trạng thái + 1 hành động chính | SQL 048; `POST /orders/groups`, `GET /orders/groups/:id`, `GET /trips/:id/track` | `App/app/order/[id]/index.tsx`, `App/src/services/offlineQrCache.ts` + mục tái dùng của GT-01/GT-02 | Maestro checkout 2 CH |
| GT-01 (thuộc B2) | Migration 048 `order_groups`, `orders.group_id`, `gather_trips`, `gather_trip_stops`, `travel_matrix_cache`, `stores.is_hub` | SQL | M | A1 | Chạy 2 lần liên tiếp không lỗi trên Staging; `node System/scripts/ci-verify-sql.mjs` xanh; đơn lẻ cũ có `group_id IS NULL` và mọi test cũ về đơn vẫn xanh | SQL 048 | mẫu `046_…sql`, `System/database/User/001_foodsave_schema.sql` | `npm run test:ci` |
| GT-02 (thuộc B2) | `orderGroupService.createGroup` + giỏ nhiều CH | BE+MIO | L | GT-01, B1 | Giỏ ≥2 CH → N đơn con + 1 `order_groups` trong 1 transaction; 1 MoMo gộp; chặn 1-CH ở `orderService.ts` chỉ bỏ trên đường "group"; Idempotency-Key phát lại cùng response | `POST /orders/groups`, `GET /orders/groups/:id` | `Web/BE/src/services/orderService.ts`, `Web/BE/src/services/momoPaymentService.ts`, `Web/BE/src/middlewares/idempotency.ts`, `App/app/(buyer)/cart.tsx`, `App/src/services/cartOrderClient.ts` | Jest transaction rollback; Maestro checkout 2 CH |
| GT-03 | `core/routing/gather.ts` + `POST /orders/groups/:id/plan` | BE | M | GT-01 | `bestOrder({objective:"duration"})` cho ≤5 điểm; quy tắc chuỗi lạnh: cooked/fresh nối cuối bằng `estimateRoute`, kiểm hold ≤45'/90' (xem 30 mục 4 bước 2); plan lưu `gather_trips.plan` + `plan_version`; <50 ms với 5 điểm (unit đo) | API plan | `Web/BE/src/core/routing/order.ts`, `constants.ts`, `time.ts`, `links.ts` | Unit 20 ca cố định |
| GT-04 | `GET /catalog/nearby-addons` (gợi ý CH gần kiểu GrabMore) | BE+MIO | M | GT-01 | Bán kính `clamp(0.35·d, 0.8, 2.5) km`; loại theo `app_settings.gather_max_detour_min` (12' gồm đệm hoặc 8' phút lái — chủ dự án chốt, xem 30 mục 10); trả ≤3 gợi ý kèm "+N phút"; p95 <150 ms | API nearby-addons | `Web/BE/src/services/catalogService.ts` (bounding box gần tôi; `007` chỉ có index), `Web/BE/src/core/matching/score.ts`, `Web/BE/src/core/geo/distance.ts` | Unit + Maestro "thêm CH" |
| GT-05 | Bản đồ polyline/marker số/ETA/Google Maps | MIO+Partner | L | GT-03 | `buildMapHtmlDocument` nhận `route{line,stops}`; marker 4 trạng thái màu + badge số; nút "Mở Google Maps" dùng URL từ `routeDirectionsLinks`; không gọi tile OSM (`assertNoDirectOsmTiles`) | — | `App/src/services/mapProvider.ts`, `App/src/components/NearbyMapView.tsx`, `Web/BE/src/core/routing/links.ts` | Jest `catalog-map.test.mjs` mở rộng |
| GT-06 | Sự cố & replan | BE+MIO | M | GT-03, GT-05 | CH không xác nhận 10' → stop `failed`, đơn con `cancelled`, hoàn phần qua `ledgerService.refundOrder`; `plan_version++` + push; tuyến `feasible=false` → trip `split` | — | `Web/BE/src/services/orderAutomationService.ts`, `Web/BE/src/services/ledgerService.ts`, `Web/BE/src/core/routing/order.ts` (`estimateRoute`) | Unit 8 kịch bản |
| B3 | W5 Đặt sỉ thương mại & Mua trợ giá từ thiện + GT-14 (`wholesale_needs` trên `products`, lịch D+1) | MIO+BE | L | GT-02 | Tách `wholesale_needs` ghép trên `public.products`: khách sỉ áp `wholesale_price_cents`, Tổ chức từ thiện mua trả tiền áp `charity_price_cents` (rẻ hơn giá sỉ/lẻ một nấc ưu đãi xã hội); ≤3 phương án Chuyến gom; nhận qua `self`/`hub` ở Đợt B; lịch tuần D+1 06:00 | SQL 052; `POST\|GET /wholesale/needs`, `GET /wholesale/needs/:id/proposals`, `POST /wholesale/needs/:id/accept` | `Web/BE/src/core/matching/propose.ts`, `Web/BE/src/services/orderService.ts` | Jest + Maestro flow B |
| B4 | W3 Lấy hộ = GT-07 (mode `friend`, `hub`) | MIO | S | GT-02 | Link/QR 1 lần; người nhận mở không cần đăng nhập; token hết hạn sau khi QR dùng; `stores.is_hub` chọn được làm điểm nhận | `POST /orders/:id/handoff-link`, `GET /orders/handoff/:token` | `System/database/User/020_order_receiver.sql`, `Web/BE/src/routes/orderRoutes.ts` | Jest token 1 lần |
| B5 | W8 Slot thu gom định kỳ + màn Chuyến/TNV live charity | Partner | M | A5 | Slot lặp tuần; TNV nhận cố định; slot ế trước 2 h → thưởng x2 + push; charity thấy ETA TNV (chỉ khi có nhiệm vụ) | SQL 053; `GET\|POST /slots`, `POST /slots/:id/claim` | `Web/BE/src/services/volunteerService.ts`, `volunteerReminderService.ts`, `locationService.ts`, `App/app/(volunteer)/index.tsx` | Jest + Maestro flow E |
| B6 (+B9) | W9 Streak, Giới thiệu bạn bè & **W14 Vườn cây Uy tín (`trust_gardens`)** | MIO+Partner | M | A6 | Streak +1 idempotent theo ngày; **Vườn cây Uy tín 4 cấp** nhận Giọt Xanh từ đơn đúng hẹn & kg CO₂e cứu được để mở khóa ưu đãi xanh; mã mời bạn bè `MIO-XXXX`; xuất thẻ Hộ Chiếu Xanh PNG | SQL 054 (`streaks`, `trust_gardens`, `referral_codes`); `GET /engagement/streak`, `GET /engagement/garden`, `POST /engagement/garden/water` | `Web/BE/src/services/ecoImpactService.ts`, `App/src/services/buyerEngagementClient.ts`, `App/app/(buyer)/profile.tsx` | Jest |
| B8 | **W15 Trợ lý AI ngôn ngữ tự nhiên (`✨ Hỏi AI`) & AI Nghiệp vụ Đối tác/Điều phối** | MIO+Partner+BE | M | GT-02, GT-03 | Người mua nhập câu tự nhiên (ngân sách, số người, cung đường) → AI trả combo Chuyến gom **100% từ món đang còn tồn kho thật** (`0%` SKU ảo), xếp món nóng lấy cuối; AI hỏi đáp SOP/gợi ý xả kệ cho Partner & Charity; fallback an toàn khi provider timeout | SQL 059 (`ai_assistant_logs`) + `026`; `POST /ai/buyer-assistant`, `POST /ai/ops-assistant`, `POST /ai/chat` | `System/database/Product/026_ai_agent.sql`, `Web/BE/src/services/catalogService.ts` | Jest kiểm tra lọc tồn kho thật + rate-limit |
| GT-08 | `trip_metrics` + dashboard admin KPI | BE+Web admin | S | GT-06 | 8 KPI Brief 4.4 tính được từ `trip_metrics`; widget admin đọc qua `core/poll.js` | SQL 057 (`trip_metrics`) | `Web/FE/admin/core/poll.js`, `Web/BE/src/services/adminPortal4Service.ts` | Unit + e2e admin |
| B7 | Maestro 6 flow (A giỏ đa CH, B khách sỉ/trợ giá, C quét barcode, D 1 ảnh = 1 deal, E TNV, F trợ lý AI & giữ chỗ) | QA | S | B2, B3, B8, A3, A4, B5 | 6 YAML chạy xanh trên EAS với `E2E_MODE` mock MoMo/OTP; thời gian <14' | — | `App/tests/*.test.mjs` (mẫu) | — |

Flag Đợt B: `mystery_bag`, `gather_trips`, `nearby_addons`, `wholesale_mode`, `handoff_link`, `pickup_slots`, `streaks`, `trust_garden`, `ai_assistant`.

## 4. Đợt C — "Mạng lưới" (tuần 17–24)

**Mục tiêu:** public Store; đơn nhóm, Live Activity, bản đồ native, batching TNV (Nấc 2 hạ tầng bắt buộc: container Singapore + Supabase Pro + Redis/BullMQ, TASKS.md 5.1).

**Kết quả phát hành:** App Store + Google Play public MIO v2.2 và Partner v1.2; KPI đợt: đơn ≥2 CH ≥15% tổng đơn; sai số ETA p50 ≤6'.

| id | Tên | App | Effort | Phụ thuộc | Tiêu chí nghiệm thu | SQL/API | Tái dùng | Kiểm thử |
|---|---|---|---|---|---|---|---|---|
| C1 | W4 Đơn nhóm | MIO+BE | L | GT-02 | Chủ nhóm tạo link; mỗi thành viên trả riêng; hết giờ `close` tự tạo `order_groups`; thành viên chưa trả bị loại không chặn nhóm | SQL 051; `POST /group-orders`, `POST /group-orders/:id/join\|pay\|close` | `orderGroupService` (GT-02), `Web/BE/src/services/momoPaymentService.ts` | Jest đồng thời 5 người |
| C2 | W10 Live Activity / widget | MIO+Partner+BE | L | B2 | iOS Lock Screen cập nhật ≤30 s sau đổi trạng thái qua `apnsLiveActivityAdapter.ts` (ký `.p8` gửi thẳng APNs `apns-push-type: liveactivity`); Android widget | Mở rộng `mobile_push_tokens` / APNs adapter | `Web/BE/src/services/pushService.ts`, `App/src/services/pushClient.ts` | Thiết bị thật iOS 17+/Android 13+ |
| C3 | Bản đồ native MapLibre (`openfreemap` mặc định) + GT-11/12/13/15 | MIO+Partner+BE | L | GT-05, GT-06 | `@maplibre/maplibre-react-native` thay WebView với style `openfreemap` miễn phí (cắm thêm VietMap/Goong khi cần); job `gather_batch` 15' + `splitBetweenTwo` + fairness cap 4 chuyến/ngày; adapter VROOM >10 điểm; Supabase Realtime theo dõi chuyến | SQL 057 (`trip_batches`) | `Web/BE/src/core/routing/split.ts`, `Web/BE/functions/automation-cron.ts`, `Web/BE/src/services/backgroundJobService.ts`, `System/database/User/039_live_location.sql` | Unit + đo ngân sách Matrix |
| C4 | Voucher riêng/khách quen/thống kê mini/BXH Xanh/OCR giấy tờ/FB login | Partner+MIO | M | A2 | Mỗi mục tái dùng API web có sẵn, không API mới; 3 mẫu voucher tạo ≤3 chạm | — | `Web/BE/src/routes/partnerRoutes.ts` (`/vouchers`, `/customers`, `/dashboard`), `Web/BE/src/services/onboardingService.ts` | Maestro |
| C5 | W12 Ví MIO: voucher tự áp + nạp MoMo | MIO+BE | M | A6, C1 | Checkout tự chọn voucher lợi nhất (unit so sánh mọi tổ hợp); nạp ví idempotent vào `public.wallets` (`owner_type='customer'`); khóa dòng `FOR UPDATE` chống số dư âm | SQL 056 mở rộng | `Web/BE/src/services/ledgerService.ts`, `momoPaymentService.ts` | Jest |
| C6 | Đa chi nhánh siêu thị (`organizations → stores → store_members`) | Partner+BE | M | A2 | Chủ chuỗi/quản lý thấy tổng hợp N cửa hàng thuộc `organization_id`; nhân viên `cashier_qr` chỉ thấy đúng chi nhánh mình trong `store_members` | SQL 047 mở rộng | `Web/BE/src/services/orderService.ts` (`getOwnedStoreIds`) | Jest quyền |
| C7 | **W16 Đồng bộ tồn kho POS / ERP / CSV định kỳ 15 phút** | Partner+BE+Web | L | A3, C6 | Webhook ký HMAC-SHA256 & job đồng bộ 15 phút khớp `reference_products.barcode` / `external_sku`, cập nhật tồn kho idempotent, tự ẩn món khi POS báo hết hàng; màn giám sát đồng bộ trên `MIO Partner` & Web Chuỗi | SQL 058 (`pos_sync_configs`, `pos_sync_runs`); `GET\|PUT /partner/pos-sync/config`, `POST /partner/pos-sync/trigger`, `POST /webhooks/pos-inventory` | `Web/BE/functions/automation-cron.ts`, `Web/BE/src/services/catalogService.ts` | Jest HMAC + idempotent upsert |
| C8 | **W17 Biên nhận quyên tặng điện tử & Chứng nhận Tác động ESG chuẩn GRI** | Partner+BE+Web | M | A5, B3 | Sinh biên nhận điện tử 3 bên kèm ảnh bàn giao cho mỗi lô `donations` hoàn tất; xuất Chứng nhận ESG chuẩn GRI (PDF/HTML có mã băm SHA-256 & QR kiểm chứng công khai) cho Đối tác & Tổ chức từ thiện | SQL 059 (`donation_receipts`, `esg_certificates`); `POST\|GET /donations/:id/receipt`, `POST /esg/certificates/generate`, `GET /esg/certificates/:id` | `Web/BE/src/services/ecoImpactService.ts`, `donationService.ts` | Jest kiểm chứng hash + E2E |
| GT-21…24 | Nấc 3: PostGIS, shipper thương mại, học detour/speed theo quận, hub lạnh | BE | L/XL | C3 | Chỉ lên lịch sau khi KPI Đợt C đạt; không nằm trong 24 tuần | — | — | — |

Flag Đợt C: `group_orders`, `live_activity`, `native_map`, `runner_mode`, `wallet_topup`, `multi_branch`, `pos_sync`, `esg_certificates`.

## 5. Đồ thị phụ thuộc và đường găng

```text
A1 ─┬─ A2 ─┬─ A3 ─┬─ B1 ─┐
    │      │      └─ C7 ◄┴── C6
    │      ├─ A4         │
    │      ├─ A5 ─┬─ B5  │
    │      │      └─ C8 ◄┼── B3
    │      └─ C4, C6     │
    ├─ A6 ─┬─ A7         │
    │      ├─ B6 (+B9)   │
    │      └─ C5 ◄────── C1
    ├─ A8 (giữ chỗ 10p)  │
    └─ GT-01 ─┬─ GT-02 ◄─┘─┬─ B3 (GT-14)
              │            ├─ B4 (GT-07)
              │            ├─ B8 (AI Đa vai trò) ◄── GT-03
              │            └─ C1
              ├─ GT-03 ──┬─ B2 ◄── GT-02
              │          ├─ GT-05 ─ GT-06 ─┬─ GT-08
              │          │                 └─ C3 (GT-11/12/13/15) ─ GT-21…24
              │          └─ C2 ◄── B2
              └─ GT-04
B7 ◄── B2, B3, B8, A3, A4, B5
```

**Đường găng (critical path):** A1 (M) → GT-01 (M) → GT-02 (L) → GT-03 (M) → GT-05 (L) → GT-06 (M) → C3 (L) → public Store. Tổng ≈ 50–60 ngày-người nối tiếp; nhờ Quyết định `D9` giữ nền SDK ổn định nên A1 giảm mạnh rủi ro trượt lịch. GT-01/GT-03/GT-04/A8 là backend thuần, chạy song song ngay tuần 1–2.

## 6. Task board mẫu

`System/sprint/board.py` nạp `plan.json` với mỗi task có `task_id`, `ten`, `model_tier` (`nho_nhanh|trung_binh|manh`), `muc_do_uu_tien` (`cot_loi|quan_trong|phu`), `depends_on`, `acceptance_criteria[{id, blocking}]`, `phuc_vu`, `output_format`; board sinh cột `trang_thai`, `retry_count`, `ghi_chu`. Bảng dưới là trạng thái khởi đầu Đợt A để nhập:

| id | trạng thái | số lần thử | model_tier | ghi chú |
|---|---|---|---|---|
| A1 | cho | 0 | manh | nhánh `feat/app-foundation-v2` (SDK ổn định `D9`, EAS 6 profile) |
| GT-01 | cho | 0 | trung_binh | chạy song song A1 (backend SQL 048) |
| GT-03 | cho | 0 | manh | phụ thuộc GT-01 |
| GT-04 | cho | 0 | trung_binh | phụ thuộc GT-01 |
| A8 | cho | 0 | trung_binh | giữ hàng có thời hạn 10 phút (`058`) |
| A2 | cho | 0 | manh | phụ thuộc A1 (`vn.mio.foodsave` & `vn.mio.partner`, `store_members`) |
| A3 | cho | 0 | trung_binh | phụ thuộc A2; ETL 1.000 dòng CSV (`barcode` nullable) tách `nho_nhanh` |
| A4 | cho | 0 | trung_binh | phụ thuộc A2 |
| A5 | cho | 0 | trung_binh | phụ thuộc A2 |
| A6 | cho | 0 | trung_binh | phụ thuộc A1 (UI v6 + Ví MIO trên `wallets` `D2`) |
| A7 | cho | 0 | trung_binh | phụ thuộc A1, A6 |

## 7. Định nghĩa "Done"

**Task mobile (tất cả phải đúng):**
1. `npx tsc --noEmit` trong `App/` và `npm run typecheck` backend 0 lỗi.
2. Jest services (`App/tests/`) + unit backend liên quan xanh; test mới cho mọi hàm thuần.
3. Maestro flow của task chạy xanh trên EAS build với `E2E_MODE=1`.
4. Review độc lập (agent `reviewer` hoặc người khác) chấm từng tiêu chí nghiệm thu + đối chiếu bảng màu Độc bản MIO v6 → PASS.
5. Tính năng đứng sau feature flag; flag mặc định tắt trên production cho đến khi đợt được duyệt.
6. Không thêm dependency native nếu không ghi trong bảng task; không gửi vị trí thô lên analytics.

**Đợt (tất cả phải đúng):**
1. Build TestFlight / Play Internal Testing phát hành tới nhóm thử nghiệm; crash-free ≥99% trong 7 ngày.
2. KPI của đợt (mục 2–4) đo được trên dashboard admin, có số thật, không ước lượng.
3. SQL của đợt đã chạy trên Staging rồi Production (chủ dự án chạy); `ci-verify-sql.mjs` xanh.
4. OpenAPI tái sinh (`node System/scripts/gen-openapi.mjs`) và test `System/tests/unit/wave7-openapi.test.mjs` xanh.
5. Biên bản retro ≤1 trang trong `Plan/reports/`.

## 8. Việc chủ dự án phải làm ngoài code

| Đợt | Việc |
|---|---|
| A | Tạo 2 App ID + bundle `vn.mio.foodsave` và `vn.mio.partner` trên Apple Developer; Play Console 2 ứng dụng + nhóm Internal Testing; tạo dự án Sentry (tắt `sendDefaultPii`); FCM: tải `google-services.json`/APNs key; bản đồ mặc định chạy ngay trên `openfreemap` miễn phí 100% (`D8`, tùy chọn đăng ký VietMap/Goong nếu muốn cắm thêm Matrix giao thông thực); chạy SQL `047, 050, 055, 056, 058` (phần giữ chỗ) trên Staging rồi Production; bật flag `golden_hour`, `closing_push`, `stock_reservation` sau khi QA xác nhận; điền Data Safety / App Privacy. |
| B | Chạy SQL `048, 049, 052, 053, 054, 057` (`trip_metrics`), `059` (`ai_assistant_logs`); duyệt điều khoản "khách tự vận chuyển" (`self/friend/hub`); mời 200 khách + 20 cửa hàng vào Internal Testing; cấp key AI provider cho `B8` và MoMo cho đơn tổng `order_groups`; bật flag `gather_trips`, `wholesale_mode`, `trust_garden`, `ai_assistant`. |
| C | Mua hạ tầng Nấc 2 (`api.mio.vn` container Singapore, Supabase Pro, Redis/BullMQ) trước khi public Store; nộp review App Store & Google Play (kèm video demo và tài khoản thử); điều khoản + bảo hiểm cho mode `runner`; chạy SQL `051`, `056` mở rộng, `057` (`trip_batches`), `058` (`pos_sync`), `059` (`donation_receipts`, `esg_certificates`); bật flag theo cohort 10% → 50% → 100%. |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `System/database/User/046_volunteer_sessions_and_account_deletion.sql` | Mẫu migration idempotent + lock_timeout + rollback |
| `System/database/User/001_foodsave_schema.sql` | Cấu trúc `stores`, `products`, `cart_items`, `orders` gốc |
| `System/database/User/020_order_receiver.sql` | Cột receiver cho Lấy hộ (B4) |
| `System/database/Charity/027_charity_needs_matching.sql` | `charity_needs` + RPC giữ hàng, mở rộng cho khách sỉ (B3) |
| `System/database/User/007_store_geo_nearby_deals.sql` | Index geo (không có RPC); gợi ý CH gần dùng bounding box `catalogService.ts` (GT-04) |
| `System/database/Orders/030_wallet_ledger.sql` | Ví/sổ cái gốc cho ví khách (A6, C5) |
| `System/database/User/039_live_location.sql` | Live location cho theo dõi chuyến (C3) |
| `System/scripts/ci-verify-sql.mjs`, `System/scripts/gen-openapi.mjs` | Cổng CI SQL và sinh OpenAPI |
| `System/sprint/board.py` | Định dạng task board |
| `Web/BE/src/routes/orderRoutes.ts`, `catalogRoutes.ts`, `partnerRoutes.ts`, `matchingRoutes.ts` | Cách mount route/role hiện có |
| `Web/BE/src/middlewares/authMiddleware.ts`, `idempotency.ts`, `rateLimiter.ts`, `locationAuth.ts` | Middleware tái dùng cho API mới |
| `Web/BE/src/services/orderService.ts`, `cartService.ts`, `momoPaymentService.ts`, `ledgerService.ts` | Đơn, giỏ, MoMo, hoàn tiền |
| `Web/BE/src/services/matchingService.ts`, `volunteerService.ts`, `locationService.ts`, `donationService.ts`, `charityService.ts` | Ghép đơn, TNV, vị trí, donation |
| `Web/BE/src/services/notificationPrefs.ts`, `notificationService.ts`, `fcmAdapter.ts`, `pushService.ts` | Push và cài đặt thông báo |
| `Web/BE/src/services/appConfigService.ts` | Feature flags `/app/config` |
| `Web/BE/src/core/routing/{order,split,constants,links,time,distance}.ts` | Engine tuyến |
| `Web/BE/src/core/matching/{score,propose,candidates}.ts` | Engine ghép đơn |
| `Web/BE/src/core/labels/index.ts`, `Web/BE/src/core/geo/distance.ts` | Nhãn tươi, haversine |
| `Web/BE/functions/automation-cron.ts` | Cron 15' cho Giờ vàng, túi ế, batching |
| `App/app.config.ts`, `App/eas.json`, `App/src/components/ForceUpdateGate.tsx` | Variant, build, force update |
| `App/src/services/{secureStorage,mapProvider,offlineQrCache,volunteerProofQueue,volunteerBackgroundGps,pushClient,partnerClient,cartOrderClient,buyerEngagementClient}.ts` | Services app tái dùng |
| `App/src/context/{AuthContext,CartContext}.tsx`, `App/src/theme/tokens.ts`, `App/src/components/{NearbyMapView,ProductCard}.tsx` | Context, theme, component |
| `App/app/(buyer)/{index,cart,profile}.tsx`, `App/app/order/[id]/index.tsx`, `App/app/(partner)/{scan,products}.tsx`, `App/app/(volunteer)/index.tsx`, `App/app/(auth)/{login,register}.tsx` | Màn hình mở rộng |
| `App/tests/*.test.mjs`, `System/tests/unit/wave7-openapi.test.mjs` | Mẫu test |
| `System/data-scraper/data/bulk-1000-20261116-v2/products.csv` | Nguồn ETL `reference_products` |

## Nguồn tham khảo

Tệp này không trích dẫn URL ngoài; mọi số liệu và quyết định lấy từ Brief v1 (mục 3.3, 3.6, 4, 5, 6) và mã nguồn liệt kê ở trên. Nguồn thị trường/đối thủ xem tệp `10-NGHIEN-CUU-THI-TRUONG.md` và `30-CHUYEN-GOM-THUAT-TOAN.md`.
