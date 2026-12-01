# 50 — Kỹ thuật & Hạ tầng cho Mobile App MIO

> Phiên bản: 1.2 · Ngày: 2026-12-01 · Trạng thái: Đã đồng bộ Prototype v6, D1–D9 & 23 Feature Flags · Thuộc bộ: Plan/mobile/

Tài liệu này chốt nền kỹ thuật để đi từ app hiện có (`D:\MIO\App\`, 1 app 3 vai trò) sang 2 app `MIO` và `MIO Partner` trên cùng 1 codebase, chạy ổn ở Nấc 1 (Netlify) cho pilot và sẵn sàng lên Nấc 2 trước khi public Store. Các mục đi theo thứ tự: hiện trạng → nâng SDK → kiến trúc 2 app → bản đồ → backend → push → offline → quan sát/phát hành → bảo mật → chi phí.

## 1. Hiện trạng kỹ thuật app

Số liệu lấy trực tiếp từ `App/package.json`, `App/app.config.ts`, `App/eas.json` (đọc ngày 2026-12-01).

| Hạng mục | Giá trị thật | Ghi chú |
|---|---|---|
| Expo SDK | `expo ~52.0.0` | `newArchEnabled: true` đã bật trong `app.config.ts` |
| React Native / React | `react-native 0.76.5` / `react 18.3.1` | Hermes mặc định |
| Router | `expo-router ~4.0.0`, entry `expo-router/entry` | Tab JS tự vẽ trong `app/(buyer)/_layout.tsx`, `app/(partner)/_layout.tsx` |
| Camera / ảnh | `expo-camera ~16.0.0`, `expo-image-picker ~16.0.0`, `expo-image-manipulator ~13.0.0` | Quét QR + barcode, chụp minh chứng |
| Vị trí & GPS nền | `expo-location ~18.0.0` + `expo-task-manager ~12.0.0` | Task `MIO_VOLUNTEER_BACKGROUND_GPS` trong `src/services/volunteerBackgroundGps.ts` (throttle 60 s / 300 m, sàn cứng 55 s) |
| Push | `expo-notifications ~0.29.0` | Đăng ký token qua `src/services/pushClient.ts` → backend `fcmAdapter.ts` |
| Sinh trắc / lưu an toàn | `expo-local-authentication ~15.0.0`, `expo-secure-store ~14.0.0` | `biometricGate.ts`, `secureStorage.ts` |
| Đăng nhập Apple | `expo-apple-authentication ~7.1.0` | `usesAppleSignIn: true` |
| Khác | `expo-file-system ~18.0.0`, `expo-crypto ~14.0.0`, `expo-device ~7.0.0`, `expo-brightness ~13.0.0`, `expo-linking ~7.0.0`, `expo-web-browser ~14.0.0`, `expo-constants ~17.0.0` | brightness dùng cho màn QR offline |
| Bản đồ | `react-native-webview 13.12.5` + MapLibre trong HTML (`buildMapHtmlDocument`, `mapProvider.ts:237`) | Provider `goong` / `vietmap` / `mapbox`, cấm tile OSM (`assertNoDirectOsmTiles`, `mapProvider.ts:37`) |
| QR | `react-native-qrcode-svg ^6.3.15`, `react-native-svg 15.8.0` | |
| Lưu cục bộ | `@react-native-async-storage/async-storage 1.23.1` | Hàng đợi ảnh, cache QR |
| Scheme / tên / slug | `mio` / "MIO — FoodSave Việt Nam" / `mio-foodsave` | |
| Bundle id / package | iOS `vn.mio.foodsave` / Android `vn.mio.foodsave` | |
| Universal Links | `applinks:makeitorganized.netlify.app`, `applinks:mio.vn`; Android intent filter `/orders`, `/deals`, `/app`, `/payment` | File `Web/FE/.well-known/apple-app-site-association`, `assetlinks.json` đã có |
| Quyền iOS/Android | Location (when-in-use + always), camera, photo, Face ID, `UIBackgroundModes: location, remote-notification`; Android thêm `FOREGROUND_SERVICE_LOCATION`, `POST_NOTIFICATIONS`, `USE_BIOMETRIC` | Mô tả quyền đã bằng tiếng Việt |
| EAS profile | `development` (dev client, API `localhost:8080`), `staging` (internal, channel `staging`, API Netlify), `production` (autoIncrement, channel `production`, API `https://api.mio.vn/api/v1`) | `appVersionSource: remote`, `projectId` còn placeholder `REPLACE_WITH_EAS_PROJECT_ID` |
| Test | `node --test tests/*.test.mjs` — 6 suite (`auth-api-config`, `catalog-map`, `cart-order-qr`, `push-complaint-engagement`, `volunteer-gps-queue`, `partner-counter-biometric`) | Brief ghi 62 test |
| Màn hình | 27 file `.tsx` trong `App/app/` (nhóm `(auth)`, `(buyer)`, `(partner)`, `(volunteer)`, `order/[id]`, `product/[id]`, `store/[id]`, `account/delete`) | |

Điểm cần lưu ý ngay: (1) `projectId` EAS chưa có; (2) `production` trỏ `api.mio.vn` là domain Nấc 2 chưa tồn tại; (3) chỉ 1 bundle id cho cả 3 vai trò — đây là lý do tách app ở mục 3.

## 2. Lộ trình Expo SDK ổn định thực chiến (Quyết định D9)

**Quyết định đã chốt (D9):** Giữ nền **Expo SDK 52 ổn định (hoặc nâng có kiểm soát lên SDK 54 LTS — vẫn dùng React 18)** cho Đợt A–B để tương thích 100% với `expo-camera`, `expo-location` + `expo-task-manager`, `expo-secure-store`, `react-native-webview` và `@maplibre/maplibre-react-native`, không ép nhảy thẳng lên React 19 / SDK 55 khi chưa cần thiết để tránh rủi ro vỡ peer-dependency trên đường găng. Khi nâng lên SDK 55 ở giai đoạn sau, nhớ bỏ khóa `newArchEnabled` khỏi `app.config.ts` để qua `expo-doctor`.

**Kế hoạch kiểm định nền SDK ổn định (1–2 tuần đầu Đợt A, nhánh `feat/app-foundation-v2`).**

1. Giai đoạn 1 — Khóa phiên bản ổn định (`npx expo-doctor` 0 lỗi trên SDK 52 hiện tại hoặc nâng có kiểm soát lên SDK 54 LTS dùng React 18); cấu hình đầy đủ 6 profile EAS (`{development,staging,production} × {buyer,partner}`) và kiểm tra `npm run typecheck` + `npm run test:mobile` xanh 100%.
2. Giai đoạn 2 — Kiểm từng module native trên máy thật (iPhone + Android tầm trung):
   - `expo-camera`: quét QR đơn (`(partner)/scan.tsx`), barcode (`(partner)/products.tsx`), chụp minh chứng (`(volunteer)/task/[id].tsx`).
   - `expo-location` + `expo-task-manager`: task nền `MIO_VOLUNTEER_BACKGROUND_GPS` (`volunteerBackgroundGps.ts`) phải tự dừng khi hết nhiệm vụ; kiểm quyền `Always` trên iOS và foreground service Android 14+.
   - `react-native-webview`: `buildMapHtmlDocument` (`mapProvider.ts`) hiển thị marker với nền `openfreemap`, `postMessage` hai chiều.
   - `expo-notifications`: token đăng ký (`pushClient.ts`), deep link (`resolveDeepLinkRoute` cho cả `mio://` và `miopartner://`).
   - `expo-local-authentication`: `biometricGate.ts` mở ví (`(partner)/wallet.tsx`).
   - `react-native-qrcode-svg` + `react-native-svg`: màn QR offline (`offlineQrCache.ts`) và bộ icon 5 tab chuẩn Prototype v6.
3. Giai đoạn 3 — Tích hợp Sentry RN (`sendDefaultPii: false`), module analytics và chạy Maestro smoke flow trên EAS `staging` cho cả 2 biến thể.

**Tiêu chí xong:** `npx --prefix App tsc --noEmit` 0 lỗi; 62+ test pass (`npm run test:mobile`); build EAS `staging-buyer` & `staging-partner` thành công cả iOS lẫn Android; GPS nền tự tắt đúng quy ước.

**Rủi ro & rollback.** Rủi ro chính: WebView và module camera đổi API; GPS nền Android 14/15 siết foreground service; thư viện bên thứ ba (`react-native-qrcode-svg`) chưa hỗ trợ New Arch đầy đủ. Rollback: nhánh `main` giữ SDK 52 build được; `eas.json` có `channel` riêng nên bản `staging` SDK 55 không đụng người dùng `production`; nếu quá 3 tuần vẫn kẹt, dừng ở SDK 54 (bản cuối còn legacy) và hoãn native tabs sang Đợt B.

## 3. Kiến trúc 2 app, 1 codebase

`app.config.ts` chuyển từ hằng số sang hàm `({ config }) => ExpoConfig` đọc `APP_VARIANT` (mặc định `buyer`). Mọi khác biệt gom vào một bảng cấu hình, phần còn lại dùng chung.

| Hạng mục | `APP_VARIANT=buyer` (MIO) | `APP_VARIANT=partner` (MIO Partner) |
|---|---|---|
| `name` / `slug` | "MIO — FoodSave Việt Nam" / `mio-foodsave` | "MIO Partner" / `mio-partner` |
| Bundle id / package | `vn.mio.foodsave` (giữ nguyên) | `vn.mio.partner` |
| `scheme` | `mio` | `miopartner` |
| Icon / splash | logo xanh lá (`UI/brand/`) | logo nền đậm, chữ "Partner" |
| Quyền xin | Location when-in-use, camera (chụp khiếu nại), notifications, Face ID (ví MIO) | Thêm location always + `UIBackgroundModes: location`, `FOREGROUND_SERVICE_LOCATION`, `USE_BIOMETRIC` |
| Route group bật | `(auth)`, `(buyer)`, `(wholesale)` mới, `order/`, `product/`, `store/`, `account/` | `(partner)`, `(charity)` mới, `(volunteer)`, `order/[id]` (xem đơn) |
| Đăng nhập | Apple/Google/OTP SĐT/Email/FB | Email + OTP (có sẵn ở `(volunteer)/login.tsx`), mã mời tổ chức/chi nhánh |
| Universal Links | `makeitorganized.netlify.app/{orders,deals,app,payment}`, `mio.vn/{orders,deals}` | `makeitorganized.netlify.app/partner/*`, `mio.vn/partner/*`, `/tinh-nguyen/*` |
| Store listing | Danh mục Food & Drink | Danh mục Business |

**Cách chia sẻ code.** `src/services`, `src/theme`, `src/components`, `src/context` dùng chung 100%; chỉ `app/` khác nhau theo biến thể. `app/index.tsx` đọc `Constants.expoConfig.extra.appVariant` để chọn root group; các group không thuộc biến thể vẫn được bundle nhưng không có lối vào (tránh phải tách Metro config). `secureStorage.ts` thêm khóa `LAST_ROLE` cho role switcher của Partner và `BUYER_MODE` (lẻ/tổ chức) cho MIO.

**EAS profile mới** (`eas.json`): 6 profile = `{development, staging, production} × {buyer, partner}`, mỗi profile đặt `env.APP_VARIANT`, `channel` dạng `staging-buyer`/`production-partner` để EAS Update không bao giờ đẩy nhầm JS giữa 2 app. `submit` tách `production-buyer` và `production-partner` với `ascAppId` riêng.

**Deep link.** Thêm 2 app id vào `Web/FE/.well-known/apple-app-site-association` và `assetlinks.json` (cùng domain, khác `appID`/`package_name`, phân nhánh theo `paths`). Lưu ý: 2 tệp này hiện khai `vn.mio.app` (`apple-app-site-association:6`, `assetlinks.json:6`) trong khi app dùng `vn.mio.foodsave` — phải sửa về `vn.mio.foodsave` trước khi thêm id app Partner, nếu không Universal/App Links không xác minh được. `resolveDeepLinkRoute` (`pushClient.ts:269`) mở rộng nhận scheme `miopartner://` và các path `/partner/orders/:id`, `/tinh-nguyen/task/:id`, `/handoff/:token` (W3).

**Feature flags (23 cờ chuẩn hóa duy nhất toàn dự án).** `GET /app/config` (`Web/BE/src/services/appConfigService.ts`) hiện trả 5 cờ cố định (`push_enabled`, `momo_payment_enabled`, `fcm_push_enabled`, `apple_sign_in_enabled`, `account_deletion_enabled`). Bổ sung cờ theo đợt: `app_variant_partner`, `scan_autofill`, `photo_deal_ai`, `golden_hour`, `closing_push`, `stock_reservation`, `mystery_bag`, `gather_trips`, `nearby_addons`, `wholesale_mode`, `handoff_link`, `pickup_slots`, `streaks`, `trust_garden`, `ai_assistant`, `group_orders`, `live_activity`, `native_map`, `runner_mode`, `wallet_topup`, `multi_branch`, `pos_sync`, `esg_certificates`; nguồn giá trị từ env `FEATURE_<TÊN>=true` ở Nấc 1 và bảng `app_settings` ở Nấc 2. App cache phản hồi 5 phút (`Cache-Control: public, max-age=300`, `appRoutes.ts:14`) và đọc qua `AppConfigContext.tsx`.

## 4. Bản đồ & tuyến (Quyết định D8)

**Đợt A–B: giữ WebView MapLibre + mặc định `openfreemap` miễn phí 100%.** `buildMapHtmlDocument` (`mapProvider.ts:237`) mở rộng thêm tham số `route { line, stops, runner }` (polyline GeoJSON, marker số thứ tự, popup ETA) và kênh `postMessage` để RN cập nhật vị trí runner mà không nạp lại HTML.

**Đợt C: chuyển `@maplibre/maplibre-react-native`.** Tiêu chí chuyển: đo trên Android tầm trung với 20 marker live cập nhật mỗi 30 s mà WebView rớt dưới 45 fps hoặc chậm chạm > 150 ms.

**Nhà cung cấp bản đồ đã chốt (D8):**
- **Mặc định (`EXPO_PUBLIC_MAP_PROVIDER=openfreemap`):** Dùng style vector `https://tiles.openfreemap.org/styles/liberty` — **miễn phí 100%, không cần API key, không bao giờ lỗi hết hạn key, cho phép dùng thương mại**, trong khi vẫn giữ nguyên hàng rào `assertNoDirectOsmTiles` cấm gọi thẳng máy chủ cộng đồng `tile.openstreetmap.org`.
- **Cắm thêm linh hoạt (`vietmap` / `goong` / `mapbox`):** Khi cấu hình API key, hệ thống tự chuyển sang style/Matrix của VietMap (có 60.000 giao dịch miễn phí) hoặc Goong mà không phải sửa code UI.
- **Tuyến & Chỉ đường thực tế:** Tính ma trận mặc định bằng `travel_matrix_cache` + Haversine×1,35 (0đ, 0ms, dễ kiểm thử đơn vị 100%; cắm thêm OSRM/VietMap khi cần); khi tài xế/khách bắt đầu đi, bấm 1 chạm mở thẳng **Google Maps / Apple Maps** quen thuộc trên điện thoại.

**Ngân sách lượt gọi.** ≤ 1,5 giao dịch Matrix/đơn tổng, cache `travel_matrix_cache` 7 ngày cho cặp CH↔CH; trần 20.000 giao dịch/tháng ở pilot (≈ 1/3 hạn mức miễn phí VietMap). Tile: cache ảnh ở client, không tải lại khi chỉ đổi marker.

## 5. Backend cho mobile ở Nấc 1 (Netlify Functions)

Giới hạn: timeout 10 s, 125.000 lượt/tháng ≈ 4.100 lượt/ngày (Brief mục 1; `netlify.toml` đã dùng `*/15 * * * *` cho `automation-cron`, tức ~2.900 lượt/tháng chỉ cho cron).

**Ước tính lượt gọi/ngày cho 200 người dùng pilot** (giả định: 150 khách, 30 nhân viên cửa hàng, 20 TNV/charity; mỗi khách mở app 2 lần/ngày; số liệu là ước lượng nội bộ, cần đo lại bằng analytics sau 2 tuần).

| Màn hình / tác vụ | Lượt mỗi phiên | Phiên/ngày | Lượt/ngày | Cache / cách giảm |
|---|---|---|---|---|
| `/app/config` | 1 | 400 | 400 → **~80** | `max-age=300` + cache client 5 phút |
| Feed deals `/catalog` + gần tôi | 2 | 300 | 600 → **~150** | CDN `s-maxage=30, swr=60` đã có (`catalogController.ts:34`), chỉ miss khi hết hạn |
| Chi tiết sản phẩm/cửa hàng | 2 | 300 | 600 → **~200** | CDN cache công khai |
| Giỏ / checkout / MoMo | 3 | 60 đơn | 180 | Idempotency-Key, không retry mù |
| Theo dõi đơn & chuyến (poll 30 s × 20 phút) | 40 | 60 | **2.400** | **Điểm nóng** → push khi đổi trạng thái + Supabase Realtime `orders`/`gather_trips`, poll dự phòng 2 phút → ~300 |
| Partner đơn hôm nay / quét QR | 10 | 60 | 600 → **~250** | Realtime kênh `store_id`, push đơn mới |
| TNV GPS nền (1 lượt/55 s khi có nhiệm vụ) | 40 | 20 | 800 | Giữ; đã throttle 55 s/300 m |
| Push token, thông báo, hồ sơ | 2 | 400 | 800 → **~200** | Đăng ký token 1 lần/cài đặt, danh sách thông báo cache |
| Cron 15 phút (nhãn, đơn, Giờ vàng W2) | 96/ngày | – | 96 | Gộp vào `automation-cron.ts` |
| Matrix / nearby-addons (server gọi VietMap, không tính Netlify) | – | – | 0 | |
| **Tổng** | | | **6.476 thô (~6.500) → 2.256 sau tối ưu (~2.300)** | Trần 4.100/ngày |

**Điểm nóng** và cách xử lý: (1) polling theo dõi chuyến 30 s là nguồn lớn nhất → chuyển Supabase Realtime (≤ 200 kết nối ở Nấc 1, đủ cho pilot) và push; (2) job Giờ vàng chạy trong cron 15 phút có sẵn, không mở cron mới; (3) Matrix gọi từ server với cache DB, timeout 2,5 s để không chạm trần 10 s của Function.

**Điều kiện bắt buộc chuyển Nấc 2** (`Plan/TASKS.md` 5.1, dòng 140): > 80.000 lượt Function/tháng sau tối ưu, p95 > 1.200 ms, 504 > 0,5 %, DB > 350 MB, > 20 cửa hàng trả phí/bật MoMo thật, **hoặc chuẩn bị phát hành công khai App iOS/Android**. Với 200 người pilot ta ở ~68.000 lượt/tháng sau tối ưu (2.256 × 30), tức sát ngưỡng: Đợt C (public Store) bắt buộc chạy trên container Singapore `api.mio.vn` theo kế hoạch zero-downtime (TASKS.md 5.1, mục "Kế hoạch Di chuyển"). Ở Nấc 2 self-host VROOM bằng Docker (VROOM GitHub) làm bộ giải PDPTW cho batching > 10 điểm; adapter `GT-13` gọi VROOM qua HTTP nội bộ, fallback `splitBetweenTwo` khi VROOM lỗi.

## 6. Push, Live Activity, widget

Hạ tầng đã có: `Web/BE/src/services/fcmAdapter.ts` gửi FCM HTTP v1 (ký JWT RS256, token cache ~50 phút), payload `{title, body, url, tag, type}` cho cả Android lẫn iOS qua APNs của Firebase; app đăng ký token bằng `registerPushDevice` (`pushClient.ts:42`) và mở màn bằng `resolveDeepLinkRoute`.

**Payload chuẩn** (trường `data` của FCM, mọi giá trị là chuỗi):

| `type` | Khi nào | `url` (deep link) | Dữ liệu thêm |
|---|---|---|---|
| `order_ready` | Cửa hàng xác nhận sẵn sàng | `/orders/:id` | `pickup_deadline`, `store_name` |
| `order_cancelled` / `refund` | Hủy, hoàn tiền một phần | `/orders/:id` | `refund_cents`, `reason` |
| `trip_update` | Chuyến đổi ETA/stop | `/orders/groups/:id` | `plan_version`, `eta_end_at` |
| `golden_hour` (W2) | 60–90' trước đóng cửa, CH yêu thích | `/deals?golden=1&store=:id` | `discount_pct`, `ends_at` |
| `closing_nearby` (W11) | Geofence 1–2 km, ≤ 1/ngày | `/deals?near=1` | `store_id`, `distance_m` |
| `wholesale_proposals` (W5) | Có 3 đề xuất | `/wholesale/needs/:id` | `proposal_count` |
| `slot_bonus` (W8) | Slot ế trước 2 h | `miopartner://tinh-nguyen/slots/:id` | `bonus_multiplier` |
| `partner_new_order` | Đơn mới cho cửa hàng | `miopartner://partner/orders/:id` | `store_id`, `items_count` |
| `charity_inbox` | Quyên góp mới | `miopartner://charity/inbox/:id` | `donation_id` |
| `activity_token` (W10) | Cập nhật Live Activity | – | `activity_id`, `state` JSON |

Thêm `collapse_key`/`tag` = `order:<id>` để gộp thông báo cùng đơn; `apns-push-type: liveactivity` cho dòng cuối.

**Live Activity (iOS)** cần ActivityKit: viết config plugin tạo Widget Extension (Swift) trong `App/plugins/`, bundle id con `vn.mio.foodsave.activity`, nhận `push-to-start` token và gửi lên `POST /push/devices` cùng loại `activity`. Backend cần gửi trực tiếp APNs với topic `.push-type.liveactivity` — `fcmAdapter.ts` chưa làm được, nên bổ sung `apnsLiveActivityAdapter.ts` dùng token `.p8`. **Widget Android** qua Glance/AppWidget bằng module native nhỏ, dữ liệu lấy từ cache SQLite của đơn gần nhất. Giới hạn: thời lượng tối đa của Live Activity và chu kỳ làm mới tối thiểu của widget Android do hệ điều hành quy định — cần tra tài liệu Apple/Android khi làm C2; cả hai là L (Đợt C, C2).

## 7. Offline-first

Hiện có: `offlineQrCache.ts` (QR đơn lưu 48 giờ, `OFFLINE_QR_MAX_AGE_MS`), `volunteerProofQueue.ts` (hàng đợi ảnh tối đa 20, `flushProofPhotoQueue`), `secureStorage.ts` (`PENDING_CHECKOUT_IDEM` giữ Idempotency-Key của checkout dở).

Mở rộng theo 3 lớp:

| Dữ liệu | Nơi lưu | Chiến lược đồng bộ | Xung đột |
|---|---|---|---|
| `reference_products` (1.000 dòng từ scraper, 047) | `expo-sqlite` bảng `reference_products` + chỉ mục `barcode` | Tải gói JSON nén 1 lần/tuần theo `ETag`, mục tiêu quét → form đầy ≤ 1 s | Server thắng; bản local chỉ đọc |
| Giỏ nháp (nhiều cửa hàng) | AsyncStorage `mio_cart_draft_v1` qua `CartContext.tsx` | Ghi local tức thì, đẩy `POST /cart/items` + `PATCH /cart/items/:id` (`Web/BE/src/routes/cartRoutes.ts:13-14`) khi có mạng; checkout luôn kiểm tồn kho lại | Tồn kho server thắng; hiển thị "2 món vừa hết" trước khi thanh toán |
| Hàng đợi đăng sản phẩm (W6/W7) | `expo-sqlite` bảng `outbox_products` (ảnh nén WebP ≤ 60 KB trong `expo-file-system`) | Mỗi mục có `client_id` UUID + Idempotency-Key; flush theo thứ tự, retry lũy thừa, tối đa 50 mục | Trùng `client_id` → server trả bản đã tạo, không tạo đôi |
| QR đơn, token lấy hộ | `offlineQrCache.ts` hiện có | Giữ nguyên, thêm `handoff_token` | Không có |
| Ảnh minh chứng TNV | `volunteerProofQueue.ts` hiện có | Giữ nguyên | Không có |

Nguyên tắc: không chặn người dùng khi mất mạng, hiển thị dải "Đang chờ mạng · N mục" dùng chung; mọi ghi lên server có khóa idempotent; SQLite chỉ thêm khi nâng SDK xong (cùng đợt A3).

## 8. Quan sát & chất lượng

**Sentry RN** (`@sentry/react-native` qua config plugin): `sendDefaultPii: false`, không gửi tọa độ, mã hóa email trong breadcrumb, `tracesSampleRate` 0,2 ở production; dùng chung tài khoản Sentry của `P2-7`.

**Analytics** — `src/services/analytics.ts` bọc PostHog hoặc Amplitude, 18 sự kiện snake_case (brief 3.6), không gửi vị trí thô (chỉ `district`):

| Sự kiện | Thuộc tính chính | Màn |
|---|---|---|
| `deal_view` | `product_id`, `label`, `distance_bucket` | `product/[id]` |
| `deal_add_to_cart` | `product_id`, `store_id`, `qty` | `product/[id]`, `(buyer)/index` |
| `checkout_start` | `store_count`, `total_cents` | `(buyer)/cart` |
| `checkout_success` | `order_group_id`, `payment_method`, `store_count` | `(buyer)/cart` |
| `order_qr_open` | `order_id`, `offline` | `order/[id]` |
| `order_cancel` | `order_id`, `reason` | `order/[id]` |
| `mystery_bag_buy` | `bag_id`, `price_cents` | `product/[id]` |
| `golden_hour_view` | `store_id`, `minutes_left` | `(buyer)/index` |
| `handoff_link_create` | `order_id` | `order/[id]` |
| `group_order_join` | `group_id`, `member_count` | `group/[id]` (mới) |
| `wholesale_need_create` | `food_group`, `qty_unit`, `budget_bucket` | `(wholesale)/needs` |
| `wholesale_proposal_accept` | `need_id`, `proposal_rank` | `(wholesale)/needs/[id]` |
| `product_scan_barcode` | `has_barcode`, `duration_ms` | `(partner)/products` |
| `product_scan_autofill_hit` | `barcode_hash`, `hit` | `(partner)/products` |
| `product_photo_post` | `ai_latency_ms`, `fields_edited` | `(partner)/products` |
| `slot_claim` | `slot_id`, `recurring`, `bonus` | `(volunteer)/slots` (mới) |
| `streak_day` | `streak_len` | `(buyer)/profile` |
| `push_closing_tap` | `store_id`, `distance_m` | mở từ push |

**Kiểm thử:** Jest/`node --test` cho services (giữ 6 suite hiện có, thêm suite cho `analytics`, `travelMatrix`, `outbox`); **Maestro** 5 flow YAML trong `App/e2e/`: (1) đăng nhập + xem deal + thêm giỏ, (2) checkout MoMo giả lập + mở QR, (3) partner quét barcode → đăng 1 món, (4) TNV nhận slot → quét QR → gửi ảnh, (5) force-update gate khi `min_version` cao hơn; chạy bằng cờ `E2E_MODE=1` mock MoMo/OTP. **CI:** EAS Workflows: PR → typecheck + test; merge `main` → build `staging` 2 biến thể + Maestro trên EAS; tag → `production`.

**Quy trình phát hành.**

1. JS-only: `eas update --channel staging-<variant>` → QA 1 ngày → `production-<variant>`; luôn kèm `runtimeVersion` theo chính sách `appVersion` để không đẩy JS vào native cũ.
2. Native (đổi SDK, module, quyền): tăng `version`, build EAS, nộp Store; sau khi duyệt đặt `APP_MIN_VERSION_IOS/ANDROID` trên backend để `ForceUpdateGate.tsx` chặn bản cũ (banner khuyến nghị trước 7 ngày, bắt buộc sau).
3. Checklist Store: Sign in with Apple khi có đăng nhập bên thứ ba; màn xóa tài khoản (`account/delete.tsx`, cờ `account_deletion_enabled`); mô tả quyền tiếng Việt rõ mục đích (đã có trong `app.config.ts`); khai báo vị trí nền chỉ cho MIO Partner kèm video minh họa; Data Safety/Privacy Nutrition Label khớp với Sentry/analytics; link chính sách `privacyPolicyUrl`, `termsUrl` trong `extra`.

## 9. Bảo mật & quyền riêng tư

- **Token:** access/refresh lưu Keychain/Keystore qua `secureStorage.ts` (`STORAGE_KEYS`), làm mới tự động trong `apiClient.ts` (`refreshInFlight` chống gọi trùng); không ghi token vào log hay Sentry.
- **Sinh trắc ví:** `biometricGate.ts` bọc mọi thao tác xem số dư/rút tiền; fallback mã PIN thiết bị; không lưu kết quả xác thực quá 5 phút.
- **Vị trí:** chỉ bật GPS nền khi có nhiệm vụ (`startForDonation`) và tự dừng (`stopAndClear`); khách chỉ dùng when-in-use; hiển thị màn đồng ý riêng, có thể rút lại, theo Nghị định 13/2023 (vị trí là dữ liệu nhạy cảm); partner chỉ thấy ETA, không thấy tọa độ (`live_locations` 1 dòng/người).
- **Link lấy hộ (W3):** token 1 lần, hết hạn theo `pickup_deadline`, không lộ số điện thoại người đặt; mở bằng route public `GET /orders/handoff/:token`.
- **Idempotency-Key:** app sinh bằng `generateIdempotencyKey` (`apiClient.ts:65`), backend kiểm ở `Web/BE/src/middlewares/idempotency.ts`; mở rộng cho `POST /orders/groups`, `POST /catalog/products` (`Web/BE/src/routes/catalogRoutes.ts:30`, endpoint tạo sản phẩm hiện có), `POST /slots/:id/claim`.
- **Deep link:** `resolveDeepLinkRoute` chỉ nhận host tin cậy, chặn open-redirect; giữ khi thêm scheme `miopartner`.
- **Ảnh:** ảnh minh chứng/sản phẩm nén và xóa EXIF trước khi gửi (`expo-image-manipulator`).

## 10. Chi phí dự trù

| Khoản | Ước tính | Nguồn / ghi chú |
|---|---|---|
| Apple Developer Program | $99/năm | `Plan/mobile/90-LICH-SU-APP-1-6.md:20`; `Plan/TASKS.md:135` |
| Google Play Console | $25 một lần | `Plan/mobile/90-LICH-SU-APP-1-6.md:20`; `Plan/TASKS.md:135` |
| EAS Build/Update | Free 30 build/tháng → $19–99/tháng khi 2 app × 2 nền × nhiều build | `Plan/mobile/90-LICH-SU-APP-1-6.md:20` |
| VietMap Maps API | $0 trong 60.000 giao dịch; pilot dùng ≤ 20.000 | Trang chủ VietMap; mục 4 |
| Goong (dự phòng, geocoding) | Hạn mức miễn phí, cần xác minh tại console | Goong REST |
| Firebase FCM | $0 | `Plan/mobile/90-LICH-SU-APP-1-6.md:20` |
| Sentry | Gói miễn phí/Team dùng chung `P2-7` | `Plan/mobile/90-LICH-SU-APP-1-6.md:20` |
| Vision LLM cho W7 (1 ảnh = 1 deal) | = số ảnh/ngày × 30 × giá/ảnh; với 20 cửa hàng nhỏ × 10 ảnh/ngày = 6.000 ảnh/tháng. Giá/ảnh phải tra bảng giá nhà cung cấp lúc triển khai (chưa có nguồn trong Brief) | Giả định số ảnh; có cache theo hash ảnh để không gọi lại |
| Supabase Pro + container Singapore (Nấc 2) | Nằm trong khung $70–220/tháng của Nấc 2 | `Plan/TASKS.md` 5.1 |
| Tổng Nấc 1 (pilot) | $0–45/tháng + $124 phí tài khoản năm đầu | `Plan/TASKS.md` 5.1 |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `D:\MIO\App\package.json` | Nguồn phiên bản Expo/RN/thư viện cho bảng hiện trạng và kế hoạch nâng SDK |
| `D:\MIO\App\app.config.ts` | Chuyển sang hàm theo `APP_VARIANT`; giữ mô tả quyền tiếng Việt |
| `D:\MIO\App\eas.json` | Mở rộng 6 profile và `submit` theo biến thể |
| `D:\MIO\App\src\services\mapProvider.ts` | `buildMapHtmlDocument` mở rộng tham số route; `assertNoDirectOsmTiles` giữ làm hàng rào |
| `D:\MIO\App\src\services\volunteerBackgroundGps.ts` | GPS nền TNV, kiểm tra sau nâng SDK; nguyên tắc vị trí chỉ khi có nhiệm vụ |
| `D:\MIO\App\src\services\apiClient.ts` | `generateIdempotencyKey`, làm mới token, timeout mặc định |
| `D:\MIO\App\src\services\secureStorage.ts` | `STORAGE_KEYS`, thêm `LAST_ROLE`, `BUYER_MODE` |
| `D:\MIO\App\src\services\pushClient.ts` | `registerPushDevice`, `resolveDeepLinkRoute` mở rộng scheme `miopartner` |
| `D:\MIO\App\src\services\offlineQrCache.ts` | Cache QR offline, mở rộng cho token lấy hộ |
| `D:\MIO\App\src\services\volunteerProofQueue.ts` | Mẫu hàng đợi offline cho outbox đăng sản phẩm |
| `D:\MIO\App\src\services\biometricGate.ts` | Cổng sinh trắc ví |
| `D:\MIO\App\src\components\ForceUpdateGate.tsx` | Chặn bản native cũ theo `min_version` |
| `D:\MIO\App\src\components\NearbyMapView.tsx` | Nơi thay WebView bằng MapLibre native ở Đợt C |
| `D:\MIO\App\src\context\AppConfigContext.tsx`, `CartContext.tsx` | Đọc feature flags; giỏ nháp offline |
| `D:\MIO\App\src\theme\tokens.ts` | Dùng chung cho 2 biến thể |
| `D:\MIO\App\tests\*.test.mjs` | 6 suite hiện có, tiêu chí 62 test pass |
| `D:\MIO\Web\BE\src\services\appConfigService.ts` | Thêm cờ feature theo đợt |
| `D:\MIO\Web\BE\src\services\fcmAdapter.ts` | Gửi push FCM/APNs; bổ sung adapter Live Activity |
| `D:\MIO\Web\BE\src\controllers\catalogController.ts` | Header CDN cache công khai cho catalog |
| `D:\MIO\Web\BE\src\routes\appRoutes.ts` | `Cache-Control` 300 s cho `/app/config` |
| `D:\MIO\Web\BE\src\middlewares\idempotency.ts` | Idempotency-Key phía server |
| `D:\MIO\Web\BE\functions\automation-cron.ts` | Cron 15 phút gộp job Giờ vàng |
| `D:\MIO\Web\BE\src\core\routing\` (`order.ts`, `split.ts`, `links.ts`, `constants.ts`) | Engine tuyến dùng cho Chuyến gom, fallback khi VROOM chưa có |
| `D:\MIO\netlify.toml` | Lịch cron, redirect `/api/v1/*`, header `.well-known` |
| `D:\MIO\Web\FE\.well-known\apple-app-site-association`, `assetlinks.json` | Thêm app id thứ hai cho Universal/App Links |
| `D:\MIO\Plan\TASKS.md` (5.1, dòng 132–148) | Ngưỡng chuyển nấc, khung chi phí Nấc 1–2, kế hoạch di chuyển zero-downtime |
| `D:\MIO\Plan\mobile\90-LICH-SU-APP-1-6.md` (7.1, dòng 11–20) | Chi phí cố định Apple/Play/EAS/FCM, quy tắc cấm tile OSM |

## Nguồn tham khảo

- Expo SDK 54: https://expo.dev/changelog/sdk-54
- Expo SDK 55: https://expo.dev/changelog/sdk-55
- Expo New Architecture: https://docs.expo.dev/guides/new-architecture
- Expo Router v6: https://expo.dev/blog/expo-router-v6
- Expo SDK upgrade guide: https://expo.dev/blog/expo-sdk-upgrade-guide
- VietMap Maps API overview: https://maps.vietmap.vn/docs/map-api/overview
- VietMap TSP: https://maps.vietmap.vn/docs/map-api/tsp/
- VietMap Route v4: https://maps.vietmap.vn/docs/map-api/route-version/route-v4/
- VietMap request → transaction: https://maps.vietmap.vn/docs/map-api/console/request-to-transaction/
- VietMap trang chủ (60.000 giao dịch miễn phí): https://maps.vietmap.vn
- Goong REST API: https://docs.goong.io/rest/
- Google Distance Matrix pricing (so sánh): https://developers.google.com/maps/documentation/distance-matrix/usage-and-billing?authuser=8
- VROOM: https://github.com/vroom-project/vroom

