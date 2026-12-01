# QA Checklist Mobile App MIO

> Phiên bản: 1.1 · Ngày: 2026-12-01 · Trạng thái: Đã đồng bộ Prototype v6, D1–D9 & Danh mục 56 tính năng · Thuộc bộ: Plan/mobile/

Checklist nghiệm thu cho App MIO (khách) và MIO Partner (đối tác) qua 3 đợt A/B/C. Giọng văn theo `Plan/guides/HUONG_DAN_THU_PWA_WEB.md` (trước là `HUONG_DAN_THU_APP_NGUOI_MUA.md`): đánh dấu từng dòng, làm trên Android thật và iPhone thật. Mục có nhãn `[A]`, `[B]`, `[C]` chỉ cần thử khi đợt đó đã phát hành.

## 1. Chuẩn bị môi trường thử

- [ ] Build EAS profile internal (`App/eas.json`) cho cả hai biến thể `APP_VARIANT=buyer` và `APP_VARIANT=partner`; cài qua TestFlight nội bộ (iPhone) và Internal Testing (Android).
- [ ] Máy thật: ít nhất 1 Android (Android 11+; một máy RAM ≤3 GB để đo hiệu năng — ngưỡng đề xuất) và 1 iPhone (iOS 16.4+, có Face ID). Không dùng giả lập cho GPS nền, sinh trắc, camera, push.
- [ ] Môi trường Staging: API và Supabase tách khỏi production (`idhpydhlgnxjjtyrgfkj`). Tuyệt đối không chạy SQL lên production, không thử trên web live.
- [ ] Cờ `E2E_MODE` bật chỉ ở build test: mock MoMo và OTP; kiểm tra build store KHÔNG chứa cờ này.
- [ ] `/app/config` trả đúng `min_version`, `feature_flags`, `enabled_payment_methods` của Staging.
- [ ] Dữ liệu mẫu: 5 cửa hàng gần nhau ở TP.HCM, đủ nhãn Đỏ/Vàng/Xanh, có cooked, fresh, packaged; 1 siêu thị có mã chi nhánh; 1 tổ chức từ thiện.
- [ ] 6 tài khoản test, mỗi tài khoản một vai trò:

| Vai trò | Biến thể app | Đăng nhập | Việc cần có sẵn |
|---|---|---|---|
| Khách lẻ | MIO | Apple/Google/OTP SĐT/Email/FB | địa chỉ nhà, ví có số dư |
| Khách sỉ | MIO | Email + chip "Mua cho tổ chức" | tổ chức đã duyệt |
| Siêu thị (nhân viên quầy) | Partner | Email + OTP, mã chi nhánh | chi nhánh, danh mục `reference_products` |
| Cửa hàng nhỏ | Partner | Email + OTP | 1 cửa hàng, giờ mở cửa |
| Charity (điều phối) | Partner | Email + OTP, mã mời | hồ sơ + bán kính phục vụ |
| TNV | Partner | Email + OTP | thuộc tổ chức ở trên |

- [ ] Quyền hệ điều hành: thử cả hai trạng thái "cho phép" và "từ chối" cho Vị trí (khi dùng / luôn luôn), Camera, Thông báo, Ảnh, Sinh trắc. App phải dùng được khi từ chối.
- [ ] Ghi lại phiên bản build, hệ điều hành, model máy ở đầu mỗi phiếu lỗi.

## 2. Checklist theo vai trò và đợt

### 2.1 Khách lẻ (app MIO)

- [ ] [A] Đăng nhập 4 cách: Apple, Google, OTP SĐT, Email + OTP. Mỗi cách quay lại app đúng (`mio://`), token chỉ nằm trong secure storage. "Gửi lại" OTP chỉ bấm được sau 60 giây (đề xuất — mã hiện tại chưa có cooldown, thêm ở A1).
- [ ] [C] Đăng nhập Facebook (task C4) quay lại app đúng và tạo đúng hồ sơ khách.
- [ ] [A] Deals: lọc nhãn, gần tôi 5 km, sắp Đỏ trước; nhãn luôn có icon + "còn N ngày", Đỏ có countdown.
- [ ] [A] Bản đồ: ghim đúng, chạm ghim mở cửa hàng, tắt mạng hiện thông báo (không trắng), không có tile OSM.
- [ ] [A] Giỏ 1 cửa hàng: thanh toán MoMo, đồng hồ theo hạn server, QR hiện đúng; tắt mạng vẫn mở được QR đã lưu (`offlineQrCache.ts`).
- [ ] [B] Giỏ nhiều cửa hàng: nhóm theo cửa hàng, "Thanh toán tất cả" tạo N đơn con + 1 thanh toán gộp.
- [ ] [B] Gợi ý cửa hàng gần: tối đa 3 gợi ý, ghi rõ "+N phút", không gợi ý cửa hàng sắp đóng cửa.
- [ ] [B] Xem tuyến và màn "Chuyến của bạn": thứ tự điểm, ETA, QR từng đơn, trạng thái từng điểm.
- [ ] [B] Túi bí mật: chỉ hiện nhóm hàng + số món, giá ≤½; túi ế lúc đóng cửa chuyển tặng từ thiện.
- [ ] [A] Giờ vàng: dải "Đang Giờ vàng gần bạn", countdown chạy đúng, giá giảm thêm cập nhật sau ≤15 phút.
- [ ] [B] Lấy hộ: tạo link/QR, người nhận mở không cần đăng nhập, QR dùng 1 lần.
- [ ] [C] Đơn nhóm: chủ nhóm chia link, thành viên trả riêng, hết giờ chốt tự gộp, 1 người đi lấy.
- [ ] [A/C] Ví và voucher: hoàn tiền vào ví đúng số; [C] voucher tự áp ghi "Bạn tiết kiệm N đ".
- [ ] [A] Push giờ đóng cửa: tối đa 1/ngày, tắt được ở Cài đặt thông báo, bấm mở đúng màn.
- [ ] [C] Live Activity (iOS) và widget (Android): trạng thái đơn, QR, đếm ngược cập nhật khi khóa màn hình.
- [ ] [B] Streak: 1 hành động/ngày tăng streak; bỏ 1 ngày thì về 0 đúng quy tắc; thử thách tuần ghi nhận.
- [ ] [A] **Giữ hàng có thời hạn 10 phút (`A8`):** mở 2 thiết bị cùng bấm thanh toán chiếc Túi Bất Ngờ cuối cùng → đúng 1 máy giữ chỗ thành công (`10:00`), máy kia nhận thông báo hết suất tạm thời; tắt thanh toán hoặc chờ quá 10 phút kho tự hoàn trả.
- [ ] [B] **Vườn cây Uy tín & Hộ Chiếu Xanh (`B6/B9`):** nhận đơn đúng hẹn cộng Giọt Xanh, tưới cây tăng cấp 1→4 và không cho thu hoạch trùng trong cùng 1 ngày.
- [ ] [B] **Trợ lý AI ngôn ngữ tự nhiên (`B8`):** nhập *"60k tối nay cho 2 người"* → mọi món trong giỏ gợi ý đều tồn tại thật và `stock_quantity > 0` (`0%` món ảo); ngắt kết nối AI provider thì app tự chuyển về bộ lọc thông minh không báo lỗi trắng.
- [ ] [C] **Đồng bộ POS 15 phút & Chứng nhận ESG (`C7, C8`):** gửi webhook POS sai chữ ký HMAC bị chặn `401`; gửi trùng payload không nhân đôi sản phẩm; tải Chứng nhận ESG kiểm tra mã QR khớp `sha256_digest`.
- [ ] [A] **Kiểm định Bản sắc Độc bản MIO v6:** rà toàn bộ màn hình xác nhận dùng đúng bảng màu `Xanh Rừng #175D25 × Cam Trái Tim #FF9818` trên nền `Kem Lá #F5F7F3`, không còn bất kỳ thành phần hay thuật ngữ sao chép ứng dụng bên thứ ba.
- [ ] [A] Xóa tài khoản trong app (`App/app/account/delete.tsx`): hiện điều kiện chặn nếu còn đơn mở, xóa xong bị đăng xuất, token bị xóa.

### 2.2 Khách sỉ (app MIO)

- [ ] [B] Chip "Mua lẻ ↔ Mua cho tổ chức" chuyển ngay, tab đổi theo vai trò, nhớ lựa chọn lần sau.
- [ ] [B] Tạo nhu cầu: nhóm hàng, số lượng thùng/kg, ngày, ngân sách, khu vực; nhận push "3 đề xuất"; chọn đề xuất tạo đơn.
- [ ] [B] Order guide: tự thêm món sau mỗi đơn xong.
- [ ] [B] Đặt lại tối đa 4 chạm tính từ Home (đếm chạm thật bằng quay màn hình).
- [ ] [B] Lịch tuần: "Lặp lại hàng tuần" tạo lịch D+1, hiện đúng ngày giờ.
- [ ] [B] Chuyển khoản, ví, công nợ: số dư và công nợ khớp sổ cái; thử chuyển khoản trùng không ghi nợ hai lần.

### 2.3 Siêu thị (Partner)

- [ ] [A] Nhập mã chi nhánh khi onboarding: mã sai báo lỗi có cách sửa, mã đúng vào đúng chi nhánh.
- [ ] [A] Quét 10 món trong một lượt, mỗi món ≤30 giây; thẻ trượt lên đã điền.
- [ ] [A] Autofill từ `reference_products` đạt ≥70% trên bộ 50 barcode thật (cỡ mẫu đề xuất; 4 chuỗi: WinMart, Co.op, GO!, MM Mega Market); form đầy ≤1 giây.
- [ ] [A] OCR hạn dùng: thử 20 ảnh (đủ sáng, thiếu sáng, in mờ); đúng ≥90% với ảnh đủ sáng (ngưỡng đề xuất, chủ dự án chốt); luôn cho sửa tay.
- [ ] [A] Offline: tắt mạng, quét và đăng 5 món, dải "Đang chờ mạng · 5 mục" hiện; bật mạng tự gửi, không trùng.
- [ ] [A] "Tặng còn lại" (nút nổi): 1 nút cuối ngày tạo quyên góp, Charity nhận được trong inbox.
- [ ] [A] Giờ vàng: bật cho cửa hàng, giá đổi đúng khung 60–90 phút trước đóng cửa.

### 2.4 Cửa hàng nhỏ (Partner)

- [ ] [A] 1 ảnh = 1 deal: từ mở tab "Đăng ảnh" đến "Lên kệ" ≤3 chạm.
- [ ] [A] Gợi ý tên/nhóm/giá/hạn trả về ≤4 giây (đo trên 4G); lỗi mạng hiện nhập tay.
- [ ] [A] Cuối ngày nhận push "Còn N món", bấm [Tặng] hoặc [Giờ vàng] chạy đúng.

### 2.5 Charity (Partner)

- [ ] [A] Inbox: nhận và từ chối quyên góp, có push, trạng thái cập nhật hai phía.
- [ ] [B] Tạo nhu cầu, duyệt đề xuất ghép đơn.
- [ ] [B] Màn Chuyến: danh sách chuyến đang chạy, trạng thái từng điểm.
- [ ] [B] TNV live: Charity chỉ thấy vị trí TNV của tổ chức mình, và chỉ khi TNV có nhiệm vụ.

### 2.6 TNV (Partner)

- [ ] [B] Slot: hiện theo ngày, gần trước; nhận slot; nhắc trước 2 giờ.
- [ ] [B] Slot ế trước 2 giờ: có nhãn "Thưởng x2" và push.
- [ ] [A] GPS nền: gửi mỗi 60 giây hoặc 300 m, không dưới 55 giây; tự dừng khi hết nhiệm vụ hoặc phiên hết hạn (không hao pin vô hạn).
- [ ] [A] Bàn giao: quét QR đơn hoặc nhập mã 6 ký tự, mã sai bị từ chối.
- [ ] [A] Ảnh minh chứng offline: chụp khi mất mạng, hàng đợi tối đa 20 ảnh, bật mạng gửi đủ, không gửi trùng.

## 3. Chuyến gom (thuật toán)

- [ ] Kịch bản 2 điểm: tuyến tối ưu bằng đối chiếu tay với Google Maps (chênh lệch tổng thời gian ≤10% — ngưỡng đề xuất).
- [ ] Kịch bản 4 điểm: kết quả khớp lời giải vét cạn (≤5 điểm là chính xác).
- [ ] Kịch bản 7 điểm: chạy <1 giây, không có điểm nào quá hạn nếu tồn tại thứ tự khả thi.
- [ ] Đơn cooked được đẩy về cuối tuyến (chuỗi lạnh: cooked ≤45 phút).
- [ ] Cửa hàng không xác nhận trong 10 phút: điểm chuyển `failed`, đơn con hủy, hoàn đúng phần tiền của cửa hàng đó, tuyến tính lại, khách nhận push.
- [ ] Tuyến không khả thi: chuyến tách đôi, thông báo rõ lý do, tổng tiền không đổi.
- [ ] Mất mạng khi đang đi: app giữ tuyến và QR đã tải, ghi dải "Đang chờ mạng", khi có mạng đồng bộ trạng thái.
- [ ] Partner chỉ thấy ETA dự kiến đến của khách, không thấy tọa độ (kiểm cả phản hồi API bằng công cụ proxy).
- [ ] Nút "Mở Google Maps": mở đúng thứ tự điểm, đúng điểm đầu và cuối, trên Android và iPhone (Apple Maps dự phòng).
- [ ] Không có khóa bản đồ: hiện danh sách thứ tự thay vì bản đồ trắng.

## 4. Checklist KPI

| KPI | Cách đo | Nguồn số liệu | Người chốt |
|---|---|---|---|
| km/đơn con giảm ≥30% | so với tổng km nếu mỗi đơn đi riêng | `trip_metrics` (057) | Chủ dự án + dev backend |
| Đặt→nhận (self) p50 ≤60', p90 ≤120' | thời điểm tạo đơn đến `picked_at` | `trip_metrics`, `orders` | Vận hành |
| Tuyến khả thi ≥92% | tỷ lệ chuyến `feasible` lúc lập tuyến | `gather_trips.plan` | Dev backend |
| Tách chuyến ≤8% | số chuyến `split` / tổng | `gather_trips.status` | Dev backend |
| Đơn ≥2 cửa hàng ≥15% tổng đơn | đơn tổng có ≥2 đơn con | `order_groups` | Sản phẩm |
| Matrix ≤1,5 lượt/đơn tổng | số giao dịch Matrix / đơn tổng | `travel_matrix_cache` + nhật ký nhà cung cấp | Dev backend |
| Sai số ETA p50 ≤6' | `eta_arrive_at` so với `picked_at` | `gather_trip_stops` | Dev backend |
| Cooked giao ≤45' ≥95% | thời gian từ ra lò đến nhận | `gather_trip_stops` | Vận hành |

- [ ] Funnel mua hàng ≤4 chạm cho đặt lại (đếm trên bản ghi màn hình, 10 lượt, lấy trung vị). Sự kiện đo: `deal_view`, `deal_add_to_cart`, `checkout_start`, `checkout_success`. Chốt: Sản phẩm.
- [ ] Crash-free ≥99% trên mỗi bản (Sentry RN; cửa sổ 7 ngày và tối thiểu 200 phiên là ngưỡng đề xuất). Chốt: Dev mobile.
- [ ] Retention D7 tăng +10% so với nhóm đối chứng (analytics, nhóm có streak so với nhóm không; ngưỡng đề xuất theo `00-TONG-QUAN.md`). Chốt: Sản phẩm + chủ dự án.
- [ ] Mỗi KPI có ngày chốt, người ký, ảnh chụp bảng số liệu lưu vào báo cáo pilot.

## 5. Tuân thủ Store

- [ ] Apple 4.2 (chức năng tối thiểu) và 4.3 (spam): 2 app có chức năng riêng, không bọc web, dùng camera/GPS/sinh trắc thật; ghi chú review mô tả khác biệt giữa MIO và MIO Partner.
- [ ] Sign in with Apple có mặt khi có đăng nhập bên thứ ba; nonce SHA-256, hỗ trợ Private Relay.
- [ ] Xóa tài khoản ngay trong app, thực hiện được hoàn toàn không cần liên hệ hỗ trợ.
- [ ] Mô tả quyền bằng tiếng Việt, rõ lý do (`NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, camera, ảnh) trong `App/app.config.ts`.
- [ ] Không dùng tile `tile.openstreetmap.org` trực tiếp (`assertNoDirectOsmTiles`); bản đồ mặc định dùng vector `openfreemap` (`tiles.openfreemap.org` miễn phí 100%, 0 API key) hoặc adapter `vietmap`/`goong`/`mapbox`.
- [ ] Privacy manifest (iOS) khai báo đúng API lý do bắt buộc; Data safety (Google Play) khớp thực tế thu thập (vị trí, ảnh, email, số điện thoại).
- [ ] Live Activity: có thể tắt, không chứa dữ liệu nhạy cảm trên màn hình khóa.
- [ ] Vị trí nền: giải trình rõ chỉ TNV khi có nhiệm vụ, có video demo cho review, có biểu tượng/thông báo đang theo dõi.
- [ ] Đã chốt cách khai báo thanh toán: chỉ MoMo cho hàng hóa vật lý, không dùng IAP.

## 6. Bảo mật và riêng tư

- [ ] Token (JWT, refresh) chỉ ở secure storage, không có trong nhật ký, không có trong URL.
- [ ] Link lấy hộ hết hạn ngay sau khi quét; mở lại link báo "Đã dùng" và không lộ thông tin đơn.
- [ ] Vị trí chỉ gửi khi có nhiệm vụ, tối thiểu 55 giây giữa hai lần; hết nhiệm vụ thì ngừng và xóa.
- [ ] Idempotency: thử bấm thanh toán, tạo khiếu nại, rút ví khi mạng lỗi/timeout; retry không tạo đơn hoặc giao dịch trùng.
- [ ] Ví sinh trắc fail-closed: hủy, thiếu phần cứng, chưa đăng ký sinh trắc đều KHÔNG mở được ví.
- [ ] Thông tin vị trí không đưa vào sự kiện analytics; Sentry tắt `sendDefaultPii`.
- [ ] Deep link không mở được địa chỉ ngoài danh sách tin cậy (không có open redirect).
- [ ] Phân quyền: tài khoản Charity A không đọc được dữ liệu TNV của Charity B (thử trực tiếp bằng API).
- [ ] Nghị định 13/2023: màn xin đồng ý vị trí rõ, có đường rút lại.

## 7. Hiệu năng và accessibility

- [ ] Cold start ≤2 giây có skeleton, đo trên máy RAM thấp, 5 lần lấy trung vị.
- [ ] Feed deals ≤1,5 giây (hiện dữ liệu cũ trước, làm mới sau), thumbnail WebP ≤60 KB.
- [ ] Quét barcode đến form đầy ≤1 giây.
- [ ] Cỡ chữ hệ thống 130%: không cắt chữ, nút bấm không bị che trên mọi màn chính.
- [ ] VoiceOver và TalkBack: đọc "Nhãn Đỏ, còn 1 ngày, giảm 60%"; thứ tự đọc hợp lý; mọi nút có nhãn.
- [ ] Vùng chạm ≥44 pt cho mọi nút, chip, tab.
- [ ] Contrast AA; không dùng màu làm tín hiệu duy nhất.
- [ ] Pin: 1 giờ GPS nền không quá 10% pin trên máy thử (ngưỡng đề xuất).

## 8. Ánh xạ checklist sang test tự động

Suite `node:test` hiện có (chạy `npm test` trong `D:\MIO\App`): 6 tệp trong `D:\MIO\App\tests\`.

| Mục checklist | Test tự động hiện có (tên thật) | Maestro đề xuất | Chỉ thử tay |
|---|---|---|---|
| Đăng nhập Apple/Google/Email/SĐT, xóa tài khoản | `auth-api-config.test.mjs`: `authClient — email, phone, Google, Apple Private Relay, logout & account deletion` | `login_buyer.yaml` | Facebook, Apple thật trên máy |
| Idempotency, header, refresh 401, cờ cập nhật | `auth-api-config.test.mjs`: `apiClient — headers, 401 refresh/retry, Idempotency-Key`; `appConfigClient — force-update, maintenance & payment method compliance` | | |
| Giỏ, MoMo, QR offline, hủy đơn | `cart-order-qr.test.mjs` (7 test: checkoutWithMomo, parseMomoReturnUrl, offlineQrCache, brightness) | `checkout_momo_qr.yaml` (E2E_MODE) | MoMo thật |
| Deals, sắp xếp khẩn cấp, bản đồ, không OSM | `catalog-map.test.mjs`: `catalogClient`, `mapProvider (SLA-backed, zero OSM tiles)` | `deals_map.yaml` | Hiển thị bản đồ thật |
| Push, deep link, khiếu nại, vị trí 55 giây | `push-complaint-engagement.test.mjs` (9 test) | `push_deeplink.yaml` | Nhận push thật |
| GPS nền TNV, mã 6 ký tự, hàng đợi ảnh | `volunteer-gps-queue.test.mjs` (4 nhóm: OTP, verifyPickupCodeOrQr, volunteerBackgroundGps, volunteerProofQueue) | `volunteer_task_proof.yaml` | GPS nền khi khóa màn hình, pin |
| Quầy đối tác, QR, ví sinh trắc fail-closed | `partner-counter-biometric.test.mjs`: `partnerClient`, `parsePartnerHandoffQr`, `requireBiometricAuth` | `partner_scan_complete.yaml` | Face ID/vân tay thật |
| Túi bí mật, Giờ vàng, Chuyến gom, Khách sỉ, Slot, Streak, Quét là xong, 1 ảnh = 1 deal | CHƯA có (cần viết khi làm từng tính năng) | `multi_store_trip.yaml`, `wholesale_reorder.yaml`, `scan_10_items.yaml` | Ghi chú: OCR, AI gợi ý ảnh, thuật toán tuyến cần đối chiếu tay |
| Live Activity, widget | không | không | Chỉ thử tay (iOS/Android) |
| Hiệu năng, accessibility, cỡ chữ 130% | không | không | Chỉ thử tay bằng công cụ hệ điều hành |
| Tuân thủ Store | không | không | Chỉ thử tay + rà hồ sơ |
| Thuật toán tuyến (core engine) | Chưa có test cho `Web/BE/src/core/routing/` trong `System/tests/unit/`; cần viết mới bằng `node:test` (ca 2/4/7 điểm, cooked về cuối) | | Đối chiếu Google Maps bằng tay |

- [ ] Mỗi tính năng mới của đợt B/C phải có ít nhất 1 test Jest cho service và 1 flow Maestro trước khi đóng sprint.
- [ ] Cổng phát hành: `npm test` và `npm run typecheck` trong `D:\MIO\App` xanh, 100% mục `[A]` được đánh dấu trên cả Android và iPhone.

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `D:\MIO\Plan\guides\HUONG_DAN_THU_PWA_WEB.md` | Mẫu giọng văn checklist PWA web (đã đổi tên từ `HUONG_DAN_THU_APP_NGUOI_MUA.md`) |
| `D:\MIO\App\tests\auth-api-config.test.mjs` | Test apiClient, appConfigClient, authClient |
| `D:\MIO\App\tests\cart-order-qr.test.mjs` | Test thanh toán MoMo, QR offline |
| `D:\MIO\App\tests\catalog-map.test.mjs` | Test catalog, mapProvider, cấm OSM |
| `D:\MIO\App\tests\push-complaint-engagement.test.mjs` | Test push, deep link, khiếu nại, vị trí |
| `D:\MIO\App\tests\volunteer-gps-queue.test.mjs` | Test TNV, GPS nền, hàng đợi ảnh |
| `D:\MIO\App\tests\partner-counter-biometric.test.mjs` | Test partner, QR, sinh trắc |
| `D:\MIO\App\package.json` | Script `npm test`, `typecheck` |
| `D:\MIO\App\app.config.ts` | Mô tả quyền iOS, scheme, map provider |
| `D:\MIO\App\eas.json` | Profile build thử |
| `D:\MIO\App\src\services\offlineQrCache.ts` | QR offline |
| `D:\MIO\App\src\services\biometricGate.ts` | Ví sinh trắc |
| `D:\MIO\App\src\services\volunteerBackgroundGps.ts` | GPS nền |
| `D:\MIO\App\src\services\volunteerProofQueue.ts` | Hàng đợi ảnh |
| `D:\MIO\Web\BE\src\core\routing\` | Engine tuyến (order, split, links) |
| `D:\MIO\Web\BE\src\core\labels\index.ts` | Ngưỡng nhãn Đỏ/Vàng |
| `D:\MIO\Plan\specs\2026-11-22-live-location-design.md` | Thiết kế vị trí trực tiếp |

## Nguồn tham khảo

- Không dùng URL ngoài. Căn cứ: Brief v1 mục 0, 1, 3.3, 3.4, 3.5, 4.4, 5 và mã nguồn trong `D:\MIO`.
