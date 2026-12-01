# Tổng quan bộ plan Mobile App MIO

> Phiên bản: 2.0 · Ngày: 2026-12-01 · Trạng thái: Đã chốt Prototype v6 & Kiến trúc toàn hệ thống (D1–D9, 56 tính năng) · Thuộc bộ: Plan/mobile/

Tài liệu cửa ngõ của bộ plan mobile. Để xem ma trận truy vết đủ **56/56 tính năng → Màn hình → API → SQL → Task**, hãy đọc tiếp tệp [01-KE-HOACH-TONG-THE-HE-THONG-APP.md](file:///D:/MIO/Plan/mobile/01-KE-HOACH-TONG-THE-HE-THONG-APP.md). Mọi số liệu đều ghi nguồn; mọi đường dẫn mã nguồn đã được kiểm tra tồn tại trong `D:\MIO` ngày 2026-12-01.

## 1. Tầm nhìn và lý do làm app

**Tầm nhìn:** MIO là ứng dụng để mọi siêu thị, cửa hàng ở Việt Nam bán hết thực phẩm cận hạn với giá rẻ trong ngày, phần dư tặng đúng tổ chức từ thiện, và khách hàng, tình nguyện viên gom được hàng từ nhiều cửa hàng trong một chuyến ngắn nhất.

Vì sao phải làm app thay vì chỉ web (PWA):

- Việt Nam thải bỏ hơn 8 triệu tấn thực phẩm mỗi năm (VnBusiness), trong khi riêng Bách Hóa Xanh đã có khoảng 4.300 cửa hàng (Tiền Phong) và WinMart mở thêm 764 cửa hàng trong năm (VnExpress). Việc xả hàng cuối ngày cần camera, quét barcode và push "giờ vàng" theo vị trí, những thứ PWA làm kém.
- Mạng lưới Food Bank Việt Nam đã có 25 thành viên (Vietnam News, Hải Phòng là thành viên thứ 25) nhưng chưa có ứng dụng điều phối nhận, ghép đơn, chuyến gom trên điện thoại; việc điều phối hiện vẫn chạy trên web `Web/FE/FOODSAVE_CHARITY.html`.
- Trong các nguồn đã tra (xem `10-NGHIEN-CUU-THI-TRUONG.md`), chưa ghi nhận ứng dụng Việt Nam bán hàng cận hạn siêu thị theo mô hình Too Good To Go/Flashfood; người dùng đang "săn cận date" thủ công tại quầy (SGGP). Khoảng trống thị trường này là lý do ưu tiên tệp khách lẻ và siêu thị trong Đợt A.

## 2. Sáu nhóm người dùng

| Nhóm                                             | Nhu cầu chính                                         | Nỗi đau hiện tại                                                              | App                          | 3 tính năng đinh                                                         |
| ------------------------------------------------ | ----------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| Khách lẻ (gia đình, văn phòng)                   | Mua rẻ, gần, lấy nhanh trong ngày                     | Không biết cửa hàng nào đang giảm; mỗi đơn chỉ 1 cửa hàng, phải tự tính đường | MIO                          | Giờ vàng (W2), Chuyến gom nhiều cửa hàng, Túi bí mật (W1)                |
| Khách sỉ: tổ chức từ thiện mua trợ giá / nhận lô | Gom đủ số lượng theo nhu cầu, giá trợ giá ưu đãi xã hội, chứng từ | Phải gọi từng cửa hàng; web cũ chỉ ghép donation 0đ | MIO (chip "Mua cho tổ chức") | Đặt sỉ giá trợ giá từ thiện (W5), Lịch tuần 1 chạm, Thanh toán gộp Ví/MoMo |
| Khách sỉ: cửa hàng, quán ăn, tạp hóa mua lại     | Nhập nguyên liệu giá thùng, đặt lại nhanh             | Không có kênh B2B cận hạn; chuyển khoản thủ công                              | MIO (chip "Mua cho tổ chức") | Order guide, Đặt lại ≤4 chạm, Công nợ/ví MIO (W12)                       |
| Siêu thị lớn (nhân viên quầy, quản lý chi nhánh) | Đăng 10 món trong 5 phút, xả hàng cuối ngày, đối soát | Nhập tay từng SKU; hàng ế bỏ                                                  | MIO Partner                  | Quét là xong (W6), Nút "Tặng phần còn lại", Giờ vàng + ví                |
| Cửa hàng nhỏ, tiệm bánh, quán                    | Đăng deal bằng 1 ảnh, không cần barcode               | Không có SKU, không rảnh nhập liệu                                            | MIO Partner                  | 1 ảnh = 1 deal (W7), Túi bí mật, Push cuối ngày "Tặng/Giờ vàng"          |
| TNV và charity điều phối                         | Nhận slot gần nhà, biết tuyến, nộp ảnh bàn giao       | Slot ế, mất GPS, điều phối bằng chat                                          | MIO Partner                  | Slot thu gom định kỳ (W8), Màn Chuyến + TNV live, Inbox quyên góp        |

## 3. Kiến trúc 2 app, 1 codebase

Giữ nguyên một codebase Expo tại `App/`, build ra hai app bằng biến `APP_VARIANT=buyer|partner` đọc trong `App/app.config.ts` (`extra.appVariant`). Bản đồ mặc định dùng `openfreemap` (`tiles.openfreemap.org`, vector MapLibre miễn phí 100%, không cần API key, vẫn giữ hàng rào cấm `tile.openstreetmap.org` trong `App/src/services/mapProvider.ts`), đồng thời hỗ trợ cắm thêm `vietmap|goong|mapbox` qua `EXPO_PUBLIC_MAP_PROVIDER`.

|                           | MIO (khách)                                                    | MIO Partner (đối tác)                                                            |
| ------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Vai trò                   | Khách lẻ, khách sỉ (từ thiện mua trợ giá; quán ăn, tạp hóa)    | Siêu thị, cửa hàng nhỏ, charity điều phối, TNV                                   |
| Bundle / scheme (đã chốt) | `vn.mio.foodsave` / `mio`                                      | `vn.mio.partner` / `miopartner`                                                  |
| Route group bật           | `(buyer)`, `(wholesale)` mới                                   | `(partner)`, `(charity)` mới, `(volunteer)`                                      |
| Đăng nhập                 | Apple/Google/OTP SĐT/Email/FB                                  | Email+OTP (có sẵn cho TNV), mã mời `store_members` / tổ chức                     |
| Đổi vai                   | Chip "Mua lẻ ↔ Mua cho tổ chức" trên Home                      | Bottom sheet "Đổi vai", lưu `lastRole` trong `App/src/services/secureStorage.ts` |

Lý do tách 2 app: Apple Guideline 4.2/4.3 (app bọc web, trộn vai trò); app đối tác cần camera, GPS nền, sinh trắc còn app khách cần push và thanh toán; tách giúp mỗi app xin đúng quyền. Charity có 2 mặt: mua/nhận (MIO) và điều phối (Partner), dùng chung tài khoản.

Cây route group sau khi mở rộng (dấu `*` là mới):

```text
App/app/
├── _layout.tsx                 # ForceUpdateGate, chọn group theo APP_VARIANT
├── index.tsx                   # điều hướng theo vai trò đã lưu
├── (auth)/{login,register}.tsx
├── (buyer)/{_layout,index,orders,likes,notifications,profile,map,cart}.tsx
├── (wholesale)/*               # Nhu cầu · Hàng hay mua · Chuyến gom · Lịch · Hồ sơ tổ chức
├── (partner)/{_layout,index,products,scan,complaints,wallet}.tsx + rules/donate*
├── (charity)/*                 # Hộp thư 0đ · Đặt gom trợ giá · Chuyến · Đội TNV · Hồ sơ & ESG
├── (volunteer)/{_layout,login,index}.tsx + task/[id].tsx + slots*
├── product/[id].tsx · store/[id].tsx
├── order/[id]/{_layout,index,chat,complaint}.tsx
└── account/delete.tsx
```

Cách `APP_VARIANT` hoạt động: `app.config.ts` đọc `process.env.APP_VARIANT`, trả `name`, `bundleIdentifier`/`package`, `scheme`, icon và `extra.appVariant`; `_layout.tsx` đọc `extra.appVariant` để chỉ đăng ký route group của variant đó. `App/eas.json` nhân thành 6 profile theo variant (`{development,staging,production} × {buyer,partner}`).

## 4. Hiện trạng kế thừa từ `App/` — không đập đi làm lại

Đếm thực tế bằng Glob ngày 2026-12-01:

| Hạng mục                        | Số lượng                                                      | Chi tiết                                                                                                                                                                                                                                                                                     |
| ------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tệp màn hình `App/app/**/*.tsx` | 29 tệp (24 màn hình + 5 `_layout`)                            | Buyer 5 tab chuẩn v6 (`Khám phá, Chuyến gom, Quán quen, Tin báo, Hồ sơ xanh`) + `map, cart` + product/store/order(3)/account; Partner 5; Volunteer 3; Auth 2; `index.tsx` gốc |
| Service `App/src/services/*.ts` | 17                                                            | `apiClient, appConfigClient, authClient, biometricGate, buyerEngagementClient, cartOrderClient, catalogClient, complaintClient, customerLocationClient, mapProvider, offlineQrCache, partnerClient, pushClient, secureStorage, volunteerBackgroundGps, volunteerClient, volunteerProofQueue` |
| Test `App/tests/*.test.mjs`     | 6 suite, 62 test                                              | Chạy bằng `npm run test:mobile`                                                                                                                                                                                                                                                              |
| Nền tảng                        | Expo SDK 52, Expo Router 4, RN 0.76.5, `newArchEnabled: true` | `App/package.json`, `App/app.config.ts`                                                                                                                                                                                                                                                      |

Những phần giữ nguyên và chỉ mở rộng: giỏ MoMo + Idempotency-Key + QR offline (`(buyer)/cart.tsx`, `offlineQrCache.ts`), GPS nền tự tắt (`volunteerBackgroundGps.ts`), hàng đợi ảnh (`volunteerProofQueue.ts`), bản đồ WebView MapLibre (`mapProvider.ts` với `assertNoDirectOsmTiles`), `ForceUpdateGate` (`App/src/components/ForceUpdateGate.tsx`), theme `App/src/theme/tokens.ts`. Backend không viết lại: tái dùng engine tuyến `Web/BE/src/core/routing/` và ghép đơn `Web/BE/src/core/matching/`.

Web có mà app chưa có (phải mang xuống): Partner tặng từ thiện, voucher riêng, thống kê, OCR giấy tờ; toàn bộ Charity; Buyer địa chỉ, ví hoàn tiền, cài đặt thông báo/ngôn ngữ, impact report, FB login. Chi tiết trong `20-TINH-NANG-WEB-XUONG-APP.md`.

## 5. Nguyên tắc an toàn và ràng buộc

| Ràng buộc                    | Cách tuân thủ                                                                                                                                                                                                                      |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL migration từ 047 trở đi  | Idempotent (`IF NOT EXISTS`), bọc `BEGIN…COMMIT` + `SET LOCAL lock_timeout='5s'`; mẫu `System/database/User/046_volunteer_sessions_and_account_deletion.sql`; không chạy lên production `idhpydhlgnxjjtyrgfkj` khi chưa có yêu cầu |
| Không đụng web live          | Chỉ thêm bảng/cột nullable và API mới; đơn lẻ cũ (`orders.group_id IS NULL`) chạy như trước; giữ tên tệp `Web/FE/FOODSAVE_*.html`                                                                                                  |
| Feature flag                 | Mọi tính năng mới bật qua `feature_flags` trong `GET /app/config` (`Web/BE/src/services/appConfigService.ts`), app đọc qua `appConfigClient.ts`                                                                                    |
| Nghị định 13/2023            | Vị trí là dữ liệu nhạy cảm: consent rõ từng lần, GPS nền chỉ khi có nhiệm vụ, `live_locations` 1 dòng/người, không gửi vị trí thô vào analytics, Sentry tắt `sendDefaultPii`                                                       |
| Nấc 2 trước khi public Store | Netlify free (timeout 10 s, 125k lượt/tháng) chỉ đủ TestFlight và Internal Testing; Đợt C yêu cầu API đã lên container + Supabase Pro + Redis (`Plan/TASKS.md` mục 5.1)                                                            |
| Bản đồ                       | Cấm `tile.openstreetmap.org` trực tiếp (`assertNoDirectOsmTiles`); mặc định dùng `openfreemap` (`tiles.openfreemap.org` miễn phí 100%, 0 API key) + hỗ trợ cắm `vietmap`/`goong`; chỉ đường 1 chạm Google/Apple Maps; Matrix dùng Haversine×1,35 + cache DB (tùy chọn VietMap ≤1,5 lượt/đơn tổng) |
| Không push remote            | Mọi nhánh mobile chờ chủ dự án yêu cầu mới đẩy lên `origin`/`mio`                                                                                                                                                                  |

## 6. Sơ đồ tab theo vai trò (Chuẩn Prototype v6 Độc bản MIO)

| Vai trò      | App     | Tab điều hướng đáy (trái → phải)                                        | Thành phần nổi đặc trưng                    |
| ------------ | ------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| Khách lẻ     | MIO     | `Khám phá · Chuyến gom · Quán quen · Tin báo · Hồ sơ xanh`              | Viên thuốc Lộ trình Chuyến gom nổi          |
| Khách tổ chức| MIO     | `Nhu cầu · Hàng hay mua · Chuyến gom · Lịch định kỳ · Hồ sơ tổ chức`    | Công tắc `Mua lẻ ↔ Mua Tổ chức` trên Header |
| Siêu thị/Quán| Partner | `Quầy QR · Tồn HSD · Xả 3 tầng · Ví & ESG`                              | Thẻ nhanh `Quyên tặng cuối ca`              |
| Charity      | Partner | `Hộp thư 0đ · Đặt gom trợ giá · Chuyến · Đội TNV · Hồ sơ & ESG`         | —                                           |
| TNV          | Partner | `Trực & Slot · Nhiệm vụ · Lịch sử · Hồ sơ TNV`                          | Dải trạng thái GPS nền đang bật             |

Quy ước chung (Prototype v6): Bảng màu gốc `Xanh Rừng #175D25 × Cam Trái Tim #FF9818` trên nền `Kem Lá #F5F7F3`; thanh 3 Nhãn Độ Tươi (`⚡ Đỏ · ⏳ Vàng · 🌿 Xanh`); mỗi trạng thái đơn = 1 dòng + 1 nút chính; ngoại tuyến không chặn; vùng chạm ≥44 pt, contrast AA. Chi tiết tại `40-UX-VA-LUONG-MAN-HINH.md`.

## 7. Lộ trình 3 đợt và mốc phát hành

| Đợt (6–8 tuần) | Tên                             | Nội dung chính                                                                                                                                                                                                                                    | SQL                          | Mốc phát hành                                          |
| -------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------ |
| A              | Nền Độc bản v6 + Bán nhanh + Giữ chỗ | A1 Nền SDK ổn định (`D9`) + Sentry + analytics + EAS 6 profile · A2 2 variant (`D1`) + `store_members` (`D7`) + onboarding + SOP · A3 Quét 1.000 SKU (`D5`) · A4 1 ảnh = 1 deal · A5 Tặng phần còn lại + Charity inbox + Push Charity · A6 UI v6 + Ví MIO (`D2`) · A7 Giờ vàng + Push cận hạn · **A8 Giữ hàng có thời hạn 10 phút** | 047, 050, 055, 056, 058 (phần giữ chỗ) | TestFlight nội bộ: MIO v2.0 + Partner v1.0             |
| B              | Chuyến gom + Mua Trợ giá + AI + Vườn cây | B1 Túi Bất Ngờ (`D6`) · B2 Giỏ đa CH + `order_groups` (`D3`) + `openfreemap` (`D8`) (GT-01..06, GT-08) · B3 Đặt sỉ & Mua trợ giá từ thiện (`D4`, GT-14) · B4 Nhờ bạn lấy hộ · B5 Slot TNV + live · B6 (+B9) Streak, Giới thiệu & **Vườn cây Uy tín** · B7 Maestro E2E · **B8 Trợ lý AI ngôn ngữ tự nhiên & AI Đối tác/Điều phối** | 048, 049, 052, 053, 054, 057, 059 (phần AI log) | Internal Testing: 200 khách + 20 cửa hàng TP.HCM       |
| C              | Chuỗi POS + Đơn nhóm + Chứng nhận ESG + Store | Hạ tầng Nấc 2 (`api.mio.vn` Singapore + Supabase Pro + Redis) · C1 Đơn nhóm · C2 Live Activity/Widget · C3 MapLibre Native + Batching TNV (GT-11..15) · C4 OCR KYB/Voucher quán/FB login · C5 Tự áp Voucher tối ưu + Nạp Ví · C6 Tổng hợp Đa chi nhánh · **C7 Đồng bộ POS định kỳ 15 phút** · **C8 Biên nhận quyên tặng & Chứng nhận ESG chuẩn GRI** | 051, 056 mở rộng, 058 (POS), 059 (ESG) | Public App Store + Google Play (sau khi API lên Nấc 2) |

Bảng SQL 047–059 và 35 API mới được chốt ở `61-SQL-VA-API-MOI.md`; không tự đặt số khác.

## 8. KPI tổng

| Nhóm                             | Chỉ số                            | Mục tiêu                                        |
| -------------------------------- | --------------------------------- | ----------------------------------------------- |
| Chuyến gom (pilot 8 tuần TP.HCM) | km/đơn con                        | Giảm ≥30%                                       |
|                                  | Đặt → nhận (mode self)            | p50 ≤60 phút, p90 ≤120 phút                     |
|                                  | Tuyến khả thi / tách chuyến       | ≥92% / ≤8%                                      |
|                                  | Đơn ≥2 cửa hàng                   | ≥15% tổng đơn                                   |
|                                  | Sai số ETA p50 / cooked giao ≤45' | ≤6 phút / ≥95%                                  |
|                                  | Matrix API                        | ≤1,5 lượt/đơn tổng                              |
| Funnel                           | Đặt lại                           | ≤4 chạm (mua mới 5; siêu thị đăng 1 món 3 chạm) |
| Chất lượng                       | Crash-free session                | ≥99% (Sentry)                                   |
| Gắn bó                           | D7 retention                      | +10% so với PWA hiện tại                        |
| Hiệu năng                        | Cold start / feed / quét barcode  | ≤2 s / ≤1,5 s / ≤1 s form đầy                   |

## 9. Chín quyết định kiến trúc đã chủ dự án chốt (2026-12-01)

| Mã | Hạng mục | Quyết định chính thức đã chốt | Lý do kỹ thuật & vận hành |
|---|---|---|---|
| **D1** | **2 App, 1 Codebase & Bundle ID** | Build 2 app từ `App/`: `MIO` (`vn.mio.foodsave`, `mio://`) và `MIO Partner` (`vn.mio.partner`, `miopartner://`), đồng bộ `.well-known/*` và `extra.appVariant`. | Nhẹ quyền từng app, tránh Apple 4.2/4.3, khách lẻ không bị hỏi quyền GPS nền/quét kho. |
| **D2** | **Hoàn tiền & Ví MIO (W12)** | Hợp nhất Ví khách vào **sổ cái kép sẵn có (`public.wallets` + `fs_post_ledger`, `owner_type='customer'`)**, hoàn mặc định vào Ví MIO tức thì (`escrow -> customer_wallet`, không gọi trùng hoàn MoMo ở nhánh này), cho phép khách rút/hoàn về MoMo khi cần. | Một nguồn sự thật duy nhất cho tiền, 0% nguy cơ hoàn tiền 2 lần, dễ trace bug và đối soát lệch 0đ. |
| **D3** | **Phí nền tảng & Voucher trên Chuyến gom** | Thu phí nền tảng **1 lần `2.000đ` cho cả `order_groups`** (không nhân N cửa hàng), phân bổ phí và voucher toàn sàn theo tỷ lệ `subtotal_cents` xuống các đơn con (làm tròn phần dư lớn nhất). | Không phạt người dùng khi gom nhiều tiệm; mỗi đơn con tự cân bằng tiền để hủy lẻ 1 tiệm hoàn đúng từng đồng. |
| **D4** | **Đặt sỉ & Mua trợ giá từ thiện (W5)** | Tách bảng `wholesale_needs` ghép trên **`public.products` thương mại** (không đụng `donations` 0đ). **Cả khách sỉ thương mại lẫn Tổ chức từ thiện mua số lượng lớn đều trả tiền qua `order_groups`**, trong đó Tổ chức từ thiện hưởng **giá trợ giá xã hội (`charity_price_cents` rẻ hơn giá sỉ/lẻ vài ngàn đồng)**. Song song vẫn giữ kênh nhận lô tặng 0đ (`donations`) cuối ngày. Đợt B nhận qua `self`/`hub` (+ TNV nội bộ của Charity), Đợt C mở `runner`. | Cùng 1 động cơ đặt sỉ minh bạch, dễ mở rộng, dễ debug, bền vững tài chính cho cửa hàng và rõ chứng từ. |
| **D5** | **Danh mục 1.000 SKU (`047` / `products.csv`)** | Cho phép `reference_products.barcode` **nullable** (`UNIQUE WHERE barcode IS NOT NULL`) + giữ `variant_name` (Thùng/Gói lẻ) để nạp đủ 1.000 dòng CSV: 383 mã quét tức thì cho WinMart/GO! + tìm nhanh theo tên cho Co.op/MM Mega. | Khớp 100% dữ liệu thật `products.csv`, không vướng rào cản thiếu mã vạch của Co.op/MM Mega ở Đợt A. |
| **D6** | **Túi bí mật (`049_mystery_bags`)** | Thêm `products.listing_kind = 'standard' \| 'mystery_bag'` (mặc định `'standard'`); Web cũ chỉ lọc `'standard'`, còn RPC giữ kho `fs_reserve_order_stock` (`041`) dùng chung nguyên vẹn. | Không ảnh hưởng web đang chạy thật, không bị lệch 2 kho riêng. |
| **D7** | **Đa chi nhánh & Nhân viên quầy (`047`)** | Hợp nhất về **`organizations → stores → store_members (owner / manager / cashier_qr)`** theo `Plan/TASKS.md` E-1 (bỏ `branches + user_roles` trùng lặp); nhân viên nhập mã mời vào thẳng quầy đã duyệt. | Một mô hình quyền duy nhất xuyên suốt Web Admin, Backend và Partner App. |
| **D8** | **Nền tảng Bản đồ & Tuyến** | Mặc định **`openfreemap`** (`tiles.openfreemap.org`, miễn phí 100%, 0 API key, vector MapLibre) + Matrix Haversine×1,35/cache DB + chỉ đường 1 chạm Google/Apple Maps; giữ `vietmap`/`goong` làm adapter cắm thêm. | 0đ chi phí, không bao giờ lỗi hết hạn API key, người dùng Việt quen Google/Apple Maps 100%. |
| **D9** | **Phiên bản Expo SDK (Task A1)** | Ưu tiên ổn định thực chiến trên **Expo SDK 52 / nâng có kiểm soát lên SDK 54 LTS** (React 18, tương thích 100% camera, GPS nền, SecureStore, MapLibre), chưa ép lên React 19/SDK 55 khi chưa cần. | Tránh rủi ro vỡ peer-dependency làm trễ toàn bộ đường găng Đợt A–B. |

## 10. Mục lục bộ plan

| Tệp                             | Nội dung                                                                                                                                |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `00-TONG-QUAN.md`               | Tệp này: tầm nhìn, người dùng, kiến trúc, lộ trình, KPI, 9 quyết định D1–D9                             |
| `01-KE-HOACH-TONG-THE-HE-THONG-APP.md` | **Master Plan toàn hệ thống:** Kiến trúc E2E, Ma trận truy vết đủ **56/56 tính năng**, lộ trình `047–059` & quản trị Sprint |
| `10-NGHIEN-CUU-THI-TRUONG.md`   | Đối thủ (Too Good To Go, Flashfood, Olio, Karma, Choco, VinShop/Telio), gom đơn (Grab, DoorDash, Instacart), thị trường VN và Food Bank |
| `20-TINH-NANG-WEB-XUONG-APP.md` | Ma trận tính năng web → app theo vai trò, quyết định mang xuống/chỉ web, ưu tiên P0–P2                                                  |
| `21-TINH-NANG-WOW.md`           | 12 tính năng W1–W12: mô tả, tệp khách, backend/SQL, độ khó, tác động                                                                    |
| `30-CHUYEN-GOM-THUAT-TOAN.md`   | Mô hình 3 lớp `order_groups`/`orders`/`gather_trips`, 4 mode, thuật toán gợi ý, tuyến, batching, Matrix API, sự cố                      |
| `40-UX-VA-LUONG-MAN-HINH.md`    | Tab theo vai trò, onboarding 5 tệp, luồng A–E, nhãn, offline, accessibility, số chạm                                                    |
| `50-KY-THUAT-VA-HA-TANG.md`     | SDK 52→55, native tabs, bản đồ, EAS Update, Sentry, analytics 18 sự kiện, test Maestro/Jest, Nấc hạ tầng                                |
| `60-BACKLOG-3-DOT.md`           | Task A1–A7, B1–B7, C1–C6, GT-01→24 với effort, phụ thuộc, tiêu chí pass                                                                 |
| `61-SQL-VA-API-MOI.md`          | Bảng 047–057 và danh sách endpoint mới, mẫu migration idempotent                                                                        |
| `70-QA-CHECKLIST.md`            | Checklist QA theo vai trò, Store review, quyền riêng tư, offline, hiệu năng                                                             |
| `90-LICH-SU-APP-1-6.md`         | Lịch sử 6 giai đoạn app đã làm (app1–app6) và bài học                                                                                   |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn                                                                                   | Dùng để làm gì                                                        |
| ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `App/app.config.ts`                                                                         | Thêm nhánh `APP_VARIANT`, bundle/scheme/icon theo variant             |
| `App/app/_layout.tsx`                                                                       | Chọn route group theo variant, giữ `ForceUpdateGate`                  |
| `App/app/(buyer)/cart.tsx`                                                                  | Mở rộng thành giỏ nhiều cửa hàng, "Thanh toán tất cả"                 |
| `App/app/(partner)/scan.tsx`                                                                | Nền cho Quét là xong (W6)                                             |
| `App/app/(volunteer)/index.tsx`                                                             | Thêm tab Slot và nhiệm vụ theo chuyến                                 |
| `App/src/services/mapProvider.ts`                                                           | Thêm `route` (polyline, marker số, ETA) vào `buildMapHtmlDocument`    |
| `App/src/services/offlineQrCache.ts`, `volunteerProofQueue.ts`                              | Mở rộng hàng đợi offline cho giỏ nháp, đăng sản phẩm                  |
| `App/src/services/secureStorage.ts`                                                         | Lưu `lastRole`, token theo variant                                    |
| `App/src/services/appConfigClient.ts`                                                       | Đọc `feature_flags`, `min_version`                                    |
| `App/src/theme/tokens.ts`                                                                   | `COLORS`, `FRESHNESS_META`, `RADIUS`, `SPACING` dùng chung 2 app      |
| `App/src/components/ForceUpdateGate.tsx`                                                    | Ép cập nhật, tôn trọng khi dùng EAS Update                            |
| `App/eas.json`, `App/package.json`                                                          | Nhân profile theo variant, nâng SDK                                   |
| `App/tests/*.test.mjs`                                                                      | 6 suite/62 test hiện có, nền cho Jest services                        |
| `Web/BE/src/routes/index.ts`                                                                | Đăng ký route mới `/orders/groups`, `/trips`, `/wholesale`, `/slots`  |
| `Web/BE/src/services/orderService.ts`                                                       | `createGroup` gọi lại hàm tạo đơn 1 cửa hàng N lần                    |
| `Web/BE/src/services/ledgerService.ts`                                                      | Hoàn tiền một phần khi đơn con hủy                                    |
| `Web/BE/src/services/matchingService.ts`                                                    | Mở rộng ghép đơn cho khách sỉ                                         |
| `Web/BE/src/services/appConfigService.ts`                                                   | Khai báo feature flag mới                                             |
| `Web/BE/src/services/fcmAdapter.ts`, `pushService.ts`                                       | Push Giờ vàng, slot ế, Live Activity token                            |
| `Web/BE/src/core/routing/{order,split,constants,links,distance}.ts`                         | Tuyến chuyến gom, tách 2 TNV, link Google/Apple Maps                  |
| `Web/BE/src/core/matching/{score,propose,candidates}.ts`                                    | Điểm gợi ý thêm cửa hàng, đề xuất cho nhu cầu sỉ                      |
| `Web/BE/src/core/labels/index.ts`                                                           | Ngưỡng nhãn tươi dùng cho countdown                                   |
| `Web/BE/src/core/geo/service-area.ts`                                                       | Vùng phục vụ TP.HCM pilot                                             |
| `Web/BE/functions/automation-cron.ts`                                                       | Job 15 phút cho Giờ vàng, `gather_batch`                              |
| `System/database/User/001_foodsave_schema.sql`                                              | Schema gốc `orders`, `stores`, `products`                             |
| `System/database/User/046_volunteer_sessions_and_account_deletion.sql`                      | Mẫu migration idempotent cho 047+                                     |
| `System/database/Charity/023_team_assignments_photos.sql`, `027_charity_needs_matching.sql` | `donation_assignments`, `charity_needs` tái dùng cho slot và khách sỉ |
| `System/data-scraper/data/bulk-1000-20261116-v2/products.csv`                               | Nguồn ETL `reference_products` (1.000 dòng)                           |
| `System/api-contract/openapi.json`                                                          | Sinh lại sau khi thêm endpoint                                        |
| `Plan/TASKS.md`, `Plan/specs/2026-11-22-live-location-design.md`                            | Lộ trình Nấc 1–3 và thiết kế live location                            |

## Nguồn tham khảo

- VnBusiness, hơn 8 triệu tấn thực phẩm thừa: https://vnbusiness.vn/loay-hoay-voi-kho-vang-thuc-an-thua.html
- Tiền Phong, Bách Hóa Xanh ~4.300 cửa hàng: https://tienphong.vn/cuoc-chien-ban-le-cuoi-nam-cua-hang-tien-loi-ap-sat-tiem-tap-hoa-post1890549.tpo
- VnExpress, WinMart +764 cửa hàng: https://vnexpress.net/sieu-thi-mini-mo-rong-lua-chon-mua-sam-dip-tet-5039527.html
- Vietnam News, Food Bank Việt Nam 10 năm: https://vietnamnews.vn/society/1801706/food-bank-vietnam-marks-decade-of-impact-unveils-new-food-security-roadmap.html
- Vietnam News, Hải Phòng thành viên thứ 25: https://vietnamnews.vn/society/1732705/hai-phong-becomes-25th-member-of-vietnam-food-bank-network.html
- SGGP, săn hàng cận date: https://www.sggp.org.vn/luu-y-khi-san-hang-can-date-post867280.html
- Too Good To Go press: https://www.toogoodtogo.com/en-us/press
- Flashfood grocers: https://flashfood.com/grocers
- Expo SDK 55: https://expo.dev/changelog/sdk-55
- Expo Router v6: https://expo.dev/blog/expo-router-v6
