# UX và luồng màn hình Mobile App MIO

> Phiên bản: 2.1 · Ngày: 2026-12-01 · Trạng thái: Chuẩn hóa Bản sắc Độc bản MIO (Xanh Rừng #175D25 × Cam Trái Tim #FF9818 — Không trùng lặp Trade-Dress bên thứ ba) · Thuộc bộ: Plan/mobile/

Tệp này chuẩn hóa trải nghiệm cho 2 app (MIO và MIO Partner) trên 1 codebase Expo tại `App/`. Mọi nhận định về hiện trạng đều đối chiếu mã nguồn thật trong `App/app/**` và `App/src/**`; màn hình nào chưa có được ghi rõ là "mới".

## 1. Mục tiêu trải nghiệm: 8 nguyên tắc đo được

Khẩu hiệu "dễ sài, dễ dùng, dễ theo dõi, thân thiện" được diễn giải thành 8 nguyên tắc; mỗi nguyên tắc có cách kiểm tra và ngưỡng đạt để QA chấm trước mỗi bản TestFlight.

| # | Nguyên tắc | Cách kiểm tra | Ngưỡng đạt |
|---|---|---|---|
| P1 | Ít chạm: việc chính xong trong số chạm cố định | Đếm chạm trên Maestro flow (Brief 3.4) | Mua mới ≤5 chạm; Đặt lại ≤4; siêu thị đăng 1 món ≤3 |
| P2 | Nhìn là hiểu: mỗi màn có 1 hành động chính duy nhất | Soát mỗi màn: đúng 1 nút màu `COLORS.brand` nền đặc | 100% màn trong luồng 1–8 |
| P3 | Theo dõi được: trạng thái đơn/chuyến đọc 1 dòng + 1 nút | Kiểm tra bảng trạng thái mục 4.2 | Không trạng thái nào thiếu câu hoặc nút |
| P4 | Không bao giờ "chết" khi mất mạng | Bật Airplane mode ở 6 điểm (giỏ, QR, đăng SP, ảnh TNV, inbox, nhu cầu) | Mọi màn vẫn hiển thị dữ liệu cache + dải "Đang chờ mạng" |
| P5 | Nhanh: cảm giác tức thì | Cold start, feed, quét barcode (Brief 3.4) | Cold start ≤2 s có skeleton; feed ≤1,5 s; quét → form ≤1 s |
| P6 | Lỗi nào cũng có lối ra | Rà mọi `Alert.alert` / banner lỗi | 100% thông báo lỗi có nút sửa hoặc hướng dẫn 1 câu |
| P7 | Mọi người dùng được: cỡ chữ lớn, VoiceOver | Bật Dynamic Type 130% + VoiceOver/TalkBack chạy 8 luồng | Không chữ bị cắt, mọi nút có `accessibilityLabel`, vùng chạm ≥44 pt |
| P8 | Thân thiện: giọng MIO, không thuật ngữ | Rà bảng 15 câu mẫu mục 7 + grep từ cấm ("ghép đơn", "SKU", "matching") | 0 thuật ngữ nội bộ lộ ra người dùng |

Thứ tự ưu tiên khi xung đột: P4 (không chặn) > P6 (có lối ra) > P1 (ít chạm) > phần còn lại. Ví dụ: thêm 1 chạm xác nhận trước khi hủy đơn là chấp nhận được vì bảo vệ người dùng.

## 2. Hệ thống thiết kế kế thừa

### 2.1 Hệ Token Độc Bản MIO v6 (`App/src/theme/tokens.ts` — Theo `mio-logo-full.png`)

- `COLORS`: **Xanh Rừng Lá `brand` `#175D25`** (`brandDark` `#0F421A`, `brandLight` `#E9F5EC`), **Cam Trái Tim `amber` `#FF9818`** (`amberDeep` `#C96A00`, `amberLight` `#FFF5E6`), **Nền Kem Lá Hữu Cơ `canvasCream` `#F5F7F3`**, `surface` `#FFFFFF`, `border` `#E3EAE1`, `text` `#142618` / `textMuted` `#526356` / `textSubtle` `#7B8C7F`, cùng 6 màu nhãn độ tươi `labelGreenBg/Text`, `labelYellowBg/Text`, `labelRedBg/Text`.
- `SPACING` xs 4 → xxl 32; `RADIUS` bo mềm hữu cơ sm 10 / md 14 / lg 18 / full 9999.
- `FRESHNESS_META` (green/yellow/red): `🌿 Xanh` (tươi ≥ 3 ngày) · `⏳ Vàng` (còn 1–2 ngày) · `⚡ Đỏ` (cứu gấp tối nay, giảm sâu nhất).
- `formatVnd()` định dạng tiền tệ "đ" theo `vi-VN`.
- Component chuẩn v6: `App/src/components/ProductCard.tsx` (thẻ bo tròn `18pt`, ảnh `88pt` bo `14pt` kèm viên thuốc Nhãn tươi, huy hiệu `🌿 Đối tác Xanh`, chip tròn mềm `Ghé lấy 0đ ship`, nút `+` Xanh Rừng thêm nhanh vào Chuyến gom).

### 2.2 Token đề xuất mở rộng

| Token mới | Giá trị đề xuất | Dùng cho |
|---|---|---|
| `COLORS.goldenBg` / `goldenText` | #FFF4D6 / #7C4A03 (cùng họ `accent`) | Dải "Giờ vàng" (W2), chip countdown thêm % giảm |
| `COLORS.mysteryBg` / `mysteryText` | #EDE9FE / #4C1D95 | Thẻ "Túi bí mật" (W1): tím để khác hẳn 3 nhãn tươi |
| `TRIP_STATUS_META` | planned xám `textSubtle` · en_route `brand` · completed `labelGreenText` · split/cancelled `danger` | Thanh tiến độ "Chuyến của bạn", marker bản đồ (Brief 4.3) |
| `STOP_STATUS_META` | awaiting_confirm xám · ready xanh · picked tick · skipped/failed đỏ | Marker số 1-2-3 trên `buildMapHtmlDocument` |
| `SEMANTIC.info` / `infoLight` | #1D4ED8 / #DBEAFE | Dải ngoại tuyến, thông tin trung tính (không dùng `warning` cho tin trung tính) |
| `FONT_SCALE_MAX = 1.3` | hằng số | `maxFontSizeMultiplier` cho mọi `Text` trong card để không vỡ layout |
| Dark mode | Chưa làm ở Đợt A–B; chỉ chuẩn bị bằng cách gom mọi màu qua `COLORS`, không hard-code hex trong màn. Đợt C đánh giá lại theo số người dùng bật dark mode (analytics `theme_dark`) | — |

### 2.3 Quy tắc nhãn tươi

1. Nhãn luôn gồm 3 phần: icon hình dạng + chữ + thời gian còn lại. Xanh = lá, Vàng = đồng hồ, Đỏ = lửa. Không dùng màu làm tín hiệu duy nhất (người mù màu đỏ-lục).
2. Thời gian: "còn N ngày" với packaged; "còn N giờ" với fresh/cooked; Đỏ luôn hiển thị countdown `HH:MM` tính từ `effective_deadline_at`, cập nhật mỗi phút, không chạy mỗi giây để tiết kiệm pin.
3. Bảng mẫu: Xanh "🍃 Xanh · còn 5 ngày"; Vàng "⏱ Vàng · còn 1 ngày"; Đỏ "🔥 Đỏ · còn 02:40". Mở rộng `FRESHNESS_META` thêm trường `icon` và hàm `formatRemaining(deadline)` dùng chung FE/App.
4. Túi bí mật và Giờ vàng là chip phụ đứng cạnh nhãn, không thay thế nhãn.

### 2.4 Accessibility

- Cỡ chữ hệ thống tới 130%: mọi `Text` có `maxFontSizeMultiplier={1.3}`, card dùng `minHeight` thay vì `height`, nút cho phép xuống 2 dòng.
- Vùng chạm ≥44×44 pt: stepper `−`/`+` trong `App/app/(buyer)/cart.tsx`, nút "Xóa", chip lọc đều bọc `hitSlop` hoặc padding đủ.
- Contrast AA (4.5:1 chữ thường, 3:1 chữ ≥18 pt): kiểm bằng script trong `System/scripts/` (bổ sung) chạy trên bảng `COLORS`.
- VoiceOver/TalkBack câu mẫu: thẻ deal "Bánh mì thịt, Nhãn Đỏ, còn 2 giờ 40 phút, giảm 60%, 15.000 đồng, Co.op Quận 7 cách 1,2 km, nút"; nút QR "Mở mã QR nhận hàng, nút"; dải ngoại tuyến "Đang chờ mạng, 3 mục sẽ tự gửi khi có kết nối".
- Không dựa vào haptic hay animation để truyền thông tin; luôn có chữ tương đương.

## 3. Điều hướng

### 3.1 Bảng tab chuẩn theo 6 vai trò (Đã khóa theo Prototype v6)

| Vai trò | Tab chuẩn Prototype v6 | Trạng thái trong `App/` | Quy ước đồng bộ |
|---|---|---|---|
| Khách lẻ (`(buyer)`) | **`Khám phá · Chuyến gom · Quán quen · Tin báo · Hồ sơ xanh`** | Đã có đủ 5 tab SVG trong `App/app/(buyer)/_layout.tsx` (+ `map`, `cart` ẩn `href: null`) | Viên thuốc xanh nhạt ôm icon đang chọn + **Viên thuốc Lộ trình Chuyến gom nổi** cách đáy `8pt` |
| Khách tổ chức (`(wholesale)` mới) | **`Nhu cầu · Hàng hay mua · Chuyến gom · Lịch định kỳ · Hồ sơ tổ chức`** | Tạo mới ở Đợt B (`B3`) | Bật qua công tắc `Mua lẻ ↔ Mua cho Tổ chức`; áp tự động `wholesale_price_cents` hoặc `charity_price_cents` |
| Siêu thị & Cửa hàng nhỏ (`(partner)`) | **`Quầy QR · Tồn HSD · Xả 3 tầng · Ví & ESG`** | Mở rộng từ `App/app/(partner)/_layout.tsx` | Tối giản còn 4 tab đáy cho nhân viên ca tối bận tay + Bộ đổi chi nhánh (`store_members`) trên đỉnh + thẻ `Quyên tặng cuối ca` |
| Charity điều phối (`(charity)` mới) | **`Hộp thư 0đ · Đặt gom trợ giá · Chuyến · Đội TNV · Hồ sơ & ESG`** | Tạo mới ở Đợt A–B (`A5`, `B5`) | Tách rõ kênh nhận lô tặng `0đ` và kênh đặt mua gom trợ giá xã hội |
| Tình nguyện viên (`(volunteer)`) | **`Trực & Slot · Nhiệm vụ · Lịch sử · Hồ sơ TNV`** | Nâng cấp từ `Stack` sang `Tabs` ở Đợt B (`B5`) | Hiển thị rõ trạng thái GPS nền chỉ chạy khi có nhiệm vụ |

Quy tắc chung: tối đa 5 tab, nhãn ≤8 ký tự, icon vector (`@expo/vector-icons`) thay emoji để đổi màu theo `tabBarActiveTintColor` và scale cỡ chữ. Native tabs Router v6 (Brief 3.6) dùng cho mọi vai trò trừ Siêu thị (có nút nổi → JS tabs fallback).

### 3.2 Role switcher

- MIO Partner: nút "Đổi vai" ở header phải (thay nút "Về Người mua" hiện tại của `PartnerTabsLayout` và `VolunteerLayout`) mở bottom sheet liệt kê vai có quyền (`user_roles`, SQL 047); chọn xong lưu `lastRole` qua `App/src/services/secureStorage.ts` và `router.replace` sang group tương ứng. Lần mở sau vào thẳng `lastRole`.
- MIO: chip 2 trạng thái "Mua lẻ ↔ Mua cho tổ chức" ngay dưới header Khám phá; chỉ hiện khi tài khoản có `buyer_orgs`. Chuyển chip = đổi group `(buyer)` ↔ `(wholesale)`, giỏ hàng tách riêng.
- `PartnerRoleGate` hiện tại (chặn khi `role` không phải partner/admin) giữ nguyên logic, chỉ đổi văn bản theo giọng MIO (mục 7).

### 3.3 Onboarding theo 5 tệp (Brief 3.1), mỗi tệp ≤3 màn

| Tệp | Màn | Tiêu đề | 1 câu | Nút chính | Bỏ qua? |
|---|---|---|---|---|---|
| (a) Gia đình | 1 | Bạn muốn cứu món gì? | Chọn nhóm hàng để MIO gợi ý đúng gu. | Tiếp tục | Có (mặc định tất cả) |
| | 2 | Cho MIO biết bạn ở đâu | Chỉ dùng để tìm cửa hàng trong 5 km, không chia sẻ cho ai. | Cho phép vị trí | Có → nhập quận thủ công |
| | 3 | Xong rồi! | Deal gần bạn đang chờ. | Xem deal gần tôi | Không (là màn cuối) |
| (b) Tổ chức/từ thiện | 1 | Bạn mua cho tổ chức nào? | Nhập tên và mã số thuế hoặc chụp giấy phép, MIO tự đọc thông tin từ ảnh. | Chụp giấy phép | Có → nhập tay |
| | 2 | Hồ sơ đang được duyệt | Bạn xem giá sỉ ngay, đặt được sau khi duyệt (≤24 h). | Xem giá sỉ | Không |
| (c) Cửa hàng/quán mua lại | 1 | Quán của bạn ở đâu? | Vị trí để MIO ghép nguồn hàng gần. | Dùng vị trí hiện tại | Có → nhập địa chỉ |
| | 2 | Bạn hay cần gì? | Chọn 3 nhóm để tạo "Hàng hay mua". | Tạo nhu cầu đầu tiên | Có |
| (d) Siêu thị (nhân viên) | 1 | Nhập mã chi nhánh | Mã do quản lý cấp, ví dụ WM-Q7-01. | Vào quầy | Không |
| | 2 | Quét thử 1 món | Giơ barcode vào khung, MIO tự điền. | Quét ngay | Có |
| (e) Cửa hàng nhỏ | 1 | Chụp mặt tiền cửa hàng | 1 ảnh để khách nhận ra bạn. | Chụp ảnh | Có |
| | 2 | Giờ mở cửa & vị trí | MIO nhắc bạn tặng hàng dư trước giờ đóng. | Lưu | Không |
| | 3 | Đăng deal đầu tiên | Chụp 1 ảnh, MIO điền phần còn lại. | Đăng ảnh | Có |

Mọi onboarding có thanh tiến độ chấm ở trên, nút "Bỏ qua" chữ nhỏ góc phải (khi cho phép), và quay lại được bằng vuốt.

## 4. Mẫu màn hình chuẩn (pattern)

### 4.1 Thẻ deal

Kế thừa `ProductCard.tsx`: ảnh trái 116 pt, nhãn góc trên trái, `-N%` góc dưới trái. Chuẩn hóa thêm: dòng 1 tên cửa hàng + khoảng cách (giữ), dòng 2 tên món 2 dòng, dòng 3 giá bán đậm + giá gốc gạch, dòng 4 nhãn đầy đủ dạng "🔥 Đỏ · còn 02:40" + "Còn 3 phần". Chip phụ: "Túi bí mật" tím, "Giờ vàng −20%" vàng có countdown. Nút "+" thêm giỏ 44 pt ở góc dưới phải (hiện phải vào chi tiết mới thêm → giảm 1 chạm). Thẻ Túi bí mật không có ảnh món, thay bằng minh họa nhóm hàng + "5 món · bánh & sữa".

### 4.2 Trạng thái = 1 dòng + 1 hành động

Buyer (nguồn mã: `STATUS_LABELS` trong `App/app/order/[id]/index.tsx`):

| Trạng thái | Câu hiển thị | Nút chính |
|---|---|---|
| awaiting_payment | Chờ bạn thanh toán MoMo · còn 09:40 | Thanh toán ngay |
| pending | Đã trả tiền · cửa hàng sắp xác nhận | Xem QR |
| confirmed | Cửa hàng đang chuẩn bị · lấy từ 18:00 | Chỉ đường |
| ready | Sẵn sàng lấy đến 21:00 | Mở QR |
| completed | Đã nhận · bạn cứu 1,2 kg thực phẩm | Đánh giá |
| cancelled | Đã hủy · hoàn 45.000đ vào Ví MIO | Xem ví |
| no_show | Quá giờ nhận · xem cách tránh lần sau | Đặt lại |
| Chuyến (mới) planned/en_route | Chuyến 3 điểm · ETA về nhà 18:40 | Bắt đầu đi / Mở QR điểm 2 |

Partner (nguồn: `formatOrderStatusMeta` trong `App/app/(partner)/index.tsx`):

| Trạng thái | Câu | Nút |
|---|---|---|
| pending | Khách đã trả · xác nhận trong 10 phút | Nhận đơn |
| confirmed | Đang chuẩn bị · khách cách 1,5 km (ETA 8') | Sẵn sàng |
| ready | Chờ khách đến · hạn 21:00 | Quét QR |
| completed | Đã giao · +45.000đ vào ví | — |
| no_show | Khách không đến · hàng về kệ? | Đăng lại / Tặng |

TNV (nguồn: `App/app/(volunteer)/task/[id].tsx` các bước 1–4):

| Trạng thái | Câu | Nút |
|---|---|---|
| Có slot ế | Slot WinMart Q7 18:00 còn trống · thưởng x2 | Nhận slot |
| assigned | Nhiệm vụ 17:30 · 2 điểm · 4,1 km | Bắt đầu |
| en_route | Đang tới Co.op Q7 · ETA 12' | Mở chỉ đường |
| at_store | Đưa mã cho cửa hàng | Hiện QR / nhập mã 6 ký tự |
| picked | Đã lấy 12 kg · đến điểm phát | Tiếp tục |
| done | Hoàn tất · streak 4 ngày | Chia sẻ |

### 4.3 Dải ngoại tuyến

Một thanh 36 pt dưới header, nền `infoLight`, chữ "Đang chờ mạng · 3 mục" + nút "Xem". Nguồn hàng đợi: `App/src/services/offlineQrCache.ts` (QR đơn), `App/src/services/volunteerProofQueue.ts` (ảnh TNV), mở rộng cho giỏ nháp, sản phẩm đăng, nhu cầu sỉ. Hiện `App/app/(buyer)/orders.tsx` đã có `offlineBanner` riêng → gom thành component `OfflineBar` dùng chung. Không bao giờ hiện modal chặn vì mất mạng.

### 4.4 Skeleton

Mọi danh sách có skeleton 3 thẻ xám nhấp nháy nhẹ (opacity 0.4→0.8, 1 s) trong ≤1,5 s; quá 5 s chuyển sang "Mạng chậm · [Thử lại]". Không dùng `ActivityIndicator` toàn màn (hiện `PartnerRoleGate` và chi tiết đơn đang dùng).

### 4.5 Empty state có hành động

Mẫu: minh họa 96 pt + tiêu đề 1 dòng + 1 câu + 1 nút. Ví dụ giỏ trống (kế thừa `cart.tsx`): "Giỏ đang trống / Deal gần bạn đang chờ → [Khám phá gần tôi]". Nhiệm vụ TNV trống: "Chưa có nhiệm vụ / Nhận 1 slot để bắt đầu → [Xem slot gần tôi]". Inbox charity trống: "Chưa có quyên góp mới / Tạo nhu cầu để MIO tìm hàng cho bạn → [Tạo nhu cầu]".

### 4.6 Thông báo lỗi có cách sửa

Cấu trúc: chuyện gì xảy ra + làm gì tiếp. Dạng banner trong màn (không `Alert` trừ hành động phá hủy). Lỗi mạng: "Chưa gửi được · MIO sẽ tự gửi lại khi có mạng" + [Gửi lại ngay]. Lỗi tồn kho: "Món này chỉ còn 2 phần · đã giảm số lượng giúp bạn". Lỗi thanh toán: "MoMo chưa xác nhận · [Kiểm tra lại] hoặc [Mở MoMo]".

### 4.7 Bottom sheet xác nhận

Dùng cho hủy đơn, xóa giỏ, tặng còn lại, nhận slot lặp tuần, đổi vai. Cấu trúc: tiêu đề câu hỏi, 1 dòng hệ quả (tiền hoàn, số món), nút chính màu theo bản chất (`danger` nếu phá hủy), nút phụ "Giữ lại" nền trắng. Vuốt xuống = hủy. Thay dần `Alert.alert` 2 nút trong `cart.tsx` và `order/[id]/index.tsx`.

## 5. Tám luồng màn hình

Ký hiệu: [có] = màn đã tồn tại trong `App/app/**`; [mới] = cần tạo; [sửa] = tồn tại nhưng đổi cấu trúc. Số chạm đếm từ Home, không tính gõ chữ.

### 5.1 Khách lẻ mua 1 cửa hàng (chuẩn hóa, 5 chạm)

1. Khám phá `(buyer)/index.tsx` [có]: feed thẻ deal, chip lọc nhãn, "gần tôi 5 km". Hành động: chạm "+" trên thẻ (chạm 1) → toast "Đã thêm · [Xem giỏ]".
2. Giỏ `(buyer)/cart.tsx` [sửa]: nhóm theo cửa hàng (chuẩn bị cho 5.2), voucher tự áp (W12) thay ô nhập tay, ghi chú gập lại. Chạm tab Giỏ (2) → "Thanh toán MoMo" (3).
3. MoMo app → quay về `order/[id]/index.tsx` [có] qua deep link `mio://payment/return` (chạm 4 trong MoMo).
4. Chi tiết đơn: dòng trạng thái + nút "Mở QR" (chạm 5) → modal QR tăng sáng (đã có `createBrightnessBooster`).
5. Hoàn tất: partner quét → đơn `completed` → màn "Bạn vừa cứu 1,2 kg" + nút Đánh giá (đã có form review).

### 5.2 Giỏ nhiều cửa hàng + gợi ý + xem tuyến + "Chuyến của bạn" (7 chạm)

1. Giỏ [sửa]: các mục gom theo cửa hàng A; dưới cùng khối "Ghé thêm gần đó" từ `GET /catalog/nearby-addons`: 3 thẻ "Co.op Q7 · +8 phút · 5 món sắp hết hạn". Chạm 1 thẻ (1) → sheet 3 món nổi bật → "+" (2).
2. Giỏ cập nhật: 2 nhóm cửa hàng, tổng gộp, dòng "Tuyến gợi ý: A → B → nhà · 25 phút" + [Xem tuyến] (3).
3. Xem tuyến [mới] `trip/preview.tsx`: bản đồ WebView (`buildMapHtmlDocument` mở rộng, Brief 4.3) marker 1-2, thời gian từng chặng, quy tắc chuỗi lạnh "hàng nấu chín lấy sau cùng, giữ ≤45'" (xem `30-CHUYEN-GOM-THUAT-TOAN.md` mục 4 bước 2). Nút "Thanh toán tất cả" (4) → 1 MoMo gộp (5 trong MoMo).
4. "Chuyến của bạn" [mới] `trip/[id].tsx`: thanh tiến độ "0/2 điểm · ETA nhà 18:40", danh sách điểm theo thứ tự, mỗi điểm có nút QR riêng, nút "Mở Google Maps" (URL server dựng). Chạm "Bắt đầu đi" (6) → Live Activity bật (C2).
5. Tại điểm 1: "Mở QR điểm 1" (7) → quét xong tự chuyển điểm 2. Nếu 1 cửa hàng hủy: banner "Co.op Q7 hết hàng · hoàn 32.000đ vào ví · tuyến đã rút còn 1 điểm" (Brief 4.2.6).

### 5.3 Theo dõi chuyến có runner (3 chạm)

1. Đơn `(buyer)/orders.tsx` [sửa]: thẻ chuyến "TNV Minh đang lấy hàng · 2/3 điểm · ETA 18:50" (chạm 1).
2. Theo dõi [mới] `trip/[id]/track.tsx`: bản đồ polyline nét đứt chặng chưa đi, vị trí runner cập nhật mỗi 30 s qua `GET /trips/:id/track` (chỉ chủ đơn thấy), 3 marker trạng thái, "Gọi TNV" (2) qua số che.
3. Đến nơi: push "TNV đã đến · đưa mã 6 ký tự" → mở app, màn QR (3). Partner chỉ thấy `eta_arrive_at` trong `(partner)/index.tsx` [có, mở rộng ETA đã có `getPartnerOrderCustomerEta`].

### 5.4 Khách sỉ: nhu cầu → đề xuất → đặt → lịch tuần → đặt lại (tạo 6 chạm, đặt lại 3)

1. Khám phá chip "Mua cho tổ chức" (1) → group `(wholesale)` [mới], tab Nhu cầu.
2. Nhu cầu [mới] `(wholesale)/index.tsx`: nút "Tạo nhu cầu" (2) → form 1 màn: tiles nhóm hàng (chọn 1–3), số lượng thùng/kg stepper, ngày cần (chip hôm nay/mai/chọn), ngân sách slider, khu vực tự điền. "Gửi" (3). Câu: "MIO đang tìm hàng cho bạn · thường ≤2 giờ".
3. Push "3 đề xuất cho nhu cầu Rau củ 50 kg" → Đề xuất [mới] `(wholesale)/need/[id].tsx`: 3 thẻ so sánh (tổng tiền, số điểm lấy, giờ giao, nhãn tươi), chọn 1 (4) → sheet xác nhận thanh toán CK/ví/công nợ (5) → "Đặt" (6).
4. Lịch [mới] `(wholesale)/schedule.tsx`: lịch tuần, mỗi ô 1 chuyến; toggle "Lặp lại hàng tuần" → `recurring_pickups`.
5. Đặt lại: tab Hàng hay mua [mới] `(wholesale)/guide.tsx` → thẻ "Rau củ 50 kg · thứ Ba" → "Đặt lại" (1) → sheet xem lại giá (2) → "Xác nhận" (3). Đáp ứng P1 (≤4).

### 5.5 Nhân viên siêu thị đăng 10 món bằng barcode + OCR (3 chạm/món)

1. Tab Quét/Đăng `(partner)/products.tsx` [sửa, hiện có barcode] mở thẳng camera, khung quét liên tục, bộ đếm "Đã quét 0/10".
2. Quét barcode → tra `reference_products` cache SQLite → thẻ trượt lên đã điền tên/nhóm/giá gốc (≤1 s). Chạm "Chụp hạn" (1) → OCR on-device đọc ngày → nhãn tự tính + giá đề xuất. Sai thì chạm ô sửa.
3. "Tiếp" (2) → quay về camera, món vào hàng đợi (lưu offline). Lặp tới 10.
4. "Đăng 10 món" (3) → upload theo lô, màn tổng kết "10 món lên kệ · 3 Đỏ, 5 Vàng, 2 Xanh" + nút nổi "Tặng còn lại" cho món không bán kịp.
Không có barcode: nút "Không có mã" → chuyển sang luồng 5.6.

### 5.6 Chủ cửa hàng nhỏ: 1 ảnh = 1 deal + cuối ngày Tặng/Giờ vàng (3 chạm)

1. Tab Đăng ảnh [sửa cùng file `products.tsx`, nhánh `store.kind=small`]: nút to "Chụp ảnh" (1).
2. Sau ~2–3 s AI gợi ý (`POST /partner/products/suggest-from-image`): thẻ đã điền tên, nhóm, giá, hạn dạng chip hôm nay/mai/3 ngày. Skeleton trong lúc chờ, quá 5 s cho nhập tay. Sửa 1 ô nếu cần (2).
3. "Lên kệ" (3) → toast + haptic. Offline: xếp hàng, dải "Đang chờ mạng · 1 món".
4. Cuối ngày (60–90' trước `opening_schedule` đóng cửa): push "Còn 4 món chưa bán" → sheet [mới] `(partner)/end-of-day.tsx` 2 nút ngang: "Giờ vàng −30%" (tạo `store_golden_hours`, countdown trên thẻ khách) / "Tặng từ thiện" (tạo donation từ sản phẩm, API sẵn). Chọn 1 chạm, có thể chọn từng món.

### 5.7 TNV nhận slot → nhiệm vụ → bàn giao (nhận 2 chạm, hoàn tất 4)

1. Tab Slot [mới] `(volunteer)/slots.tsx`: danh sách theo ngày, gần trước, nhãn "Thưởng x2" cho slot ế <2 h. Chạm slot (1) → sheet: giờ, cửa hàng, khoảng cách, "Lặp hàng tuần?" toggle → "Nhận" (2).
2. Tab Nhiệm vụ [tách từ `(volunteer)/index.tsx` hiện có]: thẻ nhiệm vụ 1 dòng + nút. Nhắc trước 2 h bằng push, Live Activity "Nhiệm vụ kế 17:30".
3. Chi tiết `(volunteer)/task/[id].tsx` [có]: giữ 4 bước hiện tại (nhận → bàn giao mã 6 ký tự/QR → ảnh minh chứng → hoàn tất lấy/phát) nhưng hiển thị dạng stepper dọc, chỉ bước hiện tại nổi bật, GPS nền chỉ bật khi "Bắt đầu" (1) và tự tắt khi xong (đã có `volunteerBackgroundGps.ts`).
4. Tại cửa hàng: "Hiện QR" (2) → partner quét ở `(partner)/scan.tsx` [có] → "Chụp ảnh" (3, offline qua `volunteerProofQueue.ts`) → "Hoàn tất" (4) → confetti + "Streak 4 ngày".

### 5.8 Charity: inbox → ghép đơn → theo dõi chuyến/TNV live (5 chạm)

1. Tab Inbox [mới] `(charity)/index.tsx`: thẻ quyên góp mới "WinMart Q7 tặng 12 kg rau · lấy 18:00–19:00 · còn 3 h", 2 nút "Nhận"/"Từ chối" ngay trên thẻ (1). Push khi có món mới trong `service_radius_km`.
2. Tab Nhu cầu [mới] `(charity)/needs.tsx`: form như 5.4 nhưng ngôn ngữ "nhận" thay "mua"; sau khi gửi: "MIO đang tìm hàng cho bạn". Đề xuất về → chọn 1 (2) → "Xác nhận" (3). Thuật ngữ "ghép đơn" không xuất hiện.
3. Tab Chuyến [mới] `(charity)/trips.tsx`: danh sách chuyến đang chạy "TNV Minh · 2/3 điểm · ETA 18:50"; chạm (4) → bản đồ theo dõi dùng chung component với 5.3 (vị trí TNV live chỉ khi đang có nhiệm vụ, Nghị định 13: consent đã lấy ở phía TNV).
4. Tab TNV [mới] `(charity)/volunteers.tsx`: ai đang trực, số chuyến hôm nay; nút "Mở slot" (5) → tạo `pickup_slots` cho tuần.
5. Tôi: thẻ ESG tóm tắt 1 thẻ, link web cho báo cáo đầy đủ.

## 6. Vi mô "wow" (dùng tiết chế)

- Haptic: `expo-haptics` nhẹ (`impactLight`) khi thêm giỏ, nhận slot, quét barcode trúng; `notificationSuccess` khi đơn hoàn tất. Không rung khi lỗi mạng lặp lại; tắt được trong Cài đặt.
- Animation countdown: số Đỏ nhấp nhẹ 1 lần khi còn <30 phút, không chạy liên tục; tôn trọng `reduceMotion` của hệ thống.
- Confetti: chỉ khi hoàn tất đơn đầu tiên trong ngày, hoàn tất nhiệm vụ TNV, và mốc streak 7/30; tối đa 1 lần/ngày/vai, 1,5 s, không chặn thao tác.
- Thẻ chia sẻ Impact: ảnh 1080×1920 "Tôi đã cứu 12 kg · 30 kg CO₂ cùng MIO" sinh on-device từ dữ liệu `/eco-impact`; chỉ gợi ý sau mốc, không pop-up sau mỗi đơn.
- Live Activity / widget (Đợt C): trạng thái đơn + QR + đếm ngược trên lock screen; TNV thấy nhiệm vụ kế. Chỉ bật cho đơn đang hoạt động, tự gỡ sau `completed` 10 phút.
- Push "cận hạn gần bạn": ≤1/ngày, chỉ cửa hàng yêu thích, tắt 1 chạm trong chính thông báo.

## 7. Bản địa hóa & giọng văn

Quy tắc: xưng "bạn", động từ đầu câu, không thuật ngữ, không dấu chấm than dồn dập, số liệu cụ thể thay tính từ.

| # | Tình huống | Câu mẫu MIO |
|---|---|---|
| 1 | Đơn sẵn sàng (trạng thái) | Sẵn sàng lấy đến 21:00 |
| 2 | Đang chuẩn bị | Cửa hàng đang chuẩn bị · lấy từ 18:00 |
| 3 | Hoàn tất | Bạn vừa cứu 1,2 kg thực phẩm. Cảm ơn bạn! |
| 4 | Chuyến nhiều điểm | Chuyến 3 điểm · ETA về nhà 18:40 |
| 5 | Lỗi mạng | Chưa gửi được. MIO sẽ tự gửi lại khi có mạng. |
| 6 | Hết hàng lúc thanh toán | Bánh mì thịt vừa hết. Đã bỏ khỏi giỏ, bạn xem món tương tự nhé. |
| 7 | Thanh toán chưa xác nhận | MoMo chưa báo lại. Kiểm tra lại sau 10 giây hoặc mở MoMo. |
| 8 | Hủy đơn (sheet) | Hủy đơn này? Bạn được hoàn 45.000đ vào Ví MIO trong 24 giờ. |
| 9 | Quá giờ nhận | Bạn chưa đến lấy kịp 21:00. Lần sau MIO nhắc trước 15 phút nhé. |
| 10 | Push Giờ vàng | Co.op Q7 đang Giờ vàng: 6 món giảm thêm 30% đến 21:00. |
| 11 | Push cận hạn gần bạn | 3 món Đỏ cách bạn 800 m, hết hạn trong 2 giờ. |
| 12 | Push đề xuất khách sỉ | MIO tìm được 3 nguồn cho Rau củ 50 kg. Chọn trước 17:00. |
| 13 | Push TNV slot ế | Slot WinMart Q7 18:00 còn trống, thưởng x2. Nhận trong 30 phút. |
| 14 | Push partner cuối ngày | Còn 4 món chưa bán. Tặng hoặc mở Giờ vàng? |
| 15 | Từ chối quyền vị trí | Không có vị trí, MIO hiện deal theo quận bạn chọn. Đổi lúc nào cũng được. |

Từ cấm ngoài giao diện: ghép đơn, matching, SKU, batching, no-show, dispatch, OCR (viết "đọc hạn từ ảnh"), effective deadline (viết "hạn lấy").

## 8. Checklist UX review trước mỗi bản TestFlight

1. Đếm chạm 8 luồng mục 5 bằng Maestro, không vượt ngưỡng P1.
2. Mỗi màn đúng 1 nút chính nền `brand`.
3. Mọi trạng thái đơn/chuyến/nhiệm vụ có câu + nút theo bảng 4.2.
4. Airplane mode ở 6 điểm P4: không modal chặn, dải ngoại tuyến hiện đúng số mục, tự gửi lại khi có mạng.
5. Cold start ≤2 s, feed ≤1,5 s, quét barcode → form ≤1 s trên máy Android tầm trung.
6. Dynamic Type 130%: không chữ cắt, không nút tràn.
7. VoiceOver/TalkBack đọc đủ 8 luồng, câu nhãn đúng mẫu 2.4.
8. Contrast AA toàn bộ `COLORS` (chạy script).
9. Nhãn tươi luôn có icon + thời gian còn lại; Đỏ có countdown.
10. Mọi lỗi có lối ra (nút hoặc câu hướng dẫn), không `Alert` trống.
11. Empty state có nút hành động ở mọi tab.
12. Grep từ cấm mục 7 trong `App/` = 0 kết quả.
13. Haptic/confetti tôn trọng `reduceMotion` và tần suất giới hạn.
14. Role switcher: đổi vai ≤2 chạm, lần mở sau vào đúng `lastRole`.
15. Onboarding mỗi tệp ≤3 màn, bỏ qua được đúng bảng 3.3, consent vị trí có câu giải thích.

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `App/src/theme/tokens.ts` | Nguồn `COLORS`, `SPACING`, `RADIUS`, `FRESHNESS_META`, `formatVnd`; mở rộng token mục 2.2 |
| `App/src/components/FreshnessBadge.tsx` | Nền cho nhãn icon + thời gian còn lại |
| `App/src/components/ProductCard.tsx` | Thẻ deal chuẩn, thêm nút "+" và chip Túi bí mật/Giờ vàng |
| `App/src/components/NearbyMapView.tsx` | WebView bản đồ dùng cho tuyến và theo dõi chuyến |
| `App/src/components/ForceUpdateGate.tsx` | Giữ nguyên khi thêm EAS Update |
| `App/app/(buyer)/_layout.tsx` | Tab khách lẻ, đổi nhãn tab, thay emoji bằng icon vector |
| `App/app/(partner)/_layout.tsx` | Tab partner + `PartnerRoleGate`; thêm nút nổi, role switcher |
| `App/app/(volunteer)/_layout.tsx` | Chuyển Stack → Tabs cho TNV |
| `App/app/(buyer)/index.tsx`, `map.tsx`, `profile.tsx` | Feed, bản đồ, chip "Mua cho tổ chức" |
| `App/app/(buyer)/cart.tsx` | Gom theo cửa hàng, gợi ý thêm cửa hàng, xem tuyến |
| `App/app/(buyer)/orders.tsx` | Dải ngoại tuyến mẫu, thẻ chuyến |
| `App/app/order/[id]/index.tsx` | `STATUS_LABELS`, QR tăng sáng, sheet hủy, form đánh giá |
| `App/app/order/[id]/chat.tsx`, `complaint.tsx` | Chat và khiếu nại giữ nguyên |
| `App/app/product/[id].tsx`, `App/app/store/[id].tsx` | Chi tiết món và cửa hàng |
| `App/app/(auth)/login.tsx`, `register.tsx` | Đăng nhập, gắn onboarding 5 tệp |
| `App/app/(partner)/index.tsx` | `formatOrderStatusMeta`, ETA khách, thẻ đơn 1 dòng + 1 nút |
| `App/app/(partner)/products.tsx` | Nền luồng 5.5 (barcode) và 5.6 (ảnh) |
| `App/app/(partner)/scan.tsx` | Quét QR khách/TNV |
| `App/app/(partner)/wallet.tsx`, `complaints.tsx` | Ví sinh trắc, khiếu nại dời vào Tôi |
| `App/app/(volunteer)/index.tsx`, `login.tsx`, `task/[id].tsx` | Trực, OTP, 4 bước nhiệm vụ |
| `App/src/services/offlineQrCache.ts`, `volunteerProofQueue.ts` | Hàng đợi ngoại tuyến, mở rộng cho giỏ/đăng SP/nhu cầu |
| `App/src/services/secureStorage.ts` | Lưu `lastRole`, consent |
| `App/src/services/mapProvider.ts` | `buildMapHtmlDocument` mở rộng route/stops/runner |
| `App/src/services/volunteerBackgroundGps.ts`, `biometricGate.ts`, `pushClient.ts` | GPS nền, ví, push |
| `Web/BE/src/core/labels/index.ts` | Nguồn ngưỡng nhãn để tính "còn N ngày/giờ" thống nhất với web |
| `Web/BE/src/core/routing/order.ts`, `Web/BE/src/core/matching/score.ts` | Engine tuyến và điểm ghép dùng cho 5.2, 5.4, 5.8 |

## 9. Đối chuẩn UI/UX GrabFood · ShopeeFood · beFood · TGTG · GrabMerchant (Clone · Phát triển thêm · Lược bỏ)

Để giao diện không bị thưa, đơn điệu như wireframe mà mang đúng cảm giác quen tay, giàu thao tác (actions) như các siêu ứng dụng hàng đầu tại Việt Nam, MIO áp dụng ma trận 3 nhóm dưới đây trên toàn bộ 6 vai trò:

### 9.1. Nhóm CLONE & CHUẨN HÓA (Người dùng Việt nhìn là biết bấm ngay)

| Nền tảng gốc | Thành phần & Action mang vào MIO | Áp dụng ở màn nào |
|---|---|---|
| **GrabFood / GrabMart** | **Header Địa chỉ / Cung đường về nhà** (bấm mở Bottom Sheet đổi vị trí: *Nhà · Công ty · Cung đường Q.1 → Bình Thạnh*) + **Thanh Tìm kiếm thông minh** (từ khóa nóng, quét mã nhanh) + **Chuông thông báo & Chat badge** | Đỉnh tab Khám phá (`MIO`) |
| **GrabFood & ShopeeFood** | **Grid Danh mục 2×4 icon trực quan** (*Túi Bí Mật · Giờ Vàng · Cơm Nóng · Thịt Cá · Rau Quả · Bánh Sữa · Hàng Khô · Mua Tổ Chức*) + **Dải "Quán Quen Đặt Lại 1 Chạm"** + nút thả tim `❤️` lưu quán | Tab Khám phá & Chi tiết quán |
| **ShopeeFood** | **Thanh Flash Sale Giờ Vàng theo khung giờ** (*Đang mở 19:30 · Sắp mở 20:30 · Xả cuối 21:00*) kèm thanh tiến độ tồn kho màu cam (`Đã cứu 8/10 phần`) + **Kho Voucher săn mã 1 chạm** + **Nút Đặt Nhóm (Group Order)** chia tiền cùng phòng | Tab Khám phá, Bottom Sheet Kho Voucher, Chi tiết quán |
| **GrabFood & beFood** | **Bottom Sheet Chi tiết Món nhiều tuỳ chọn**: chọn ghi chú nhanh (*Không lấy muỗng nhựa 🌱 · Lấy lúc 20:15 · Ít cay*), xem đánh giá sao, cộng/trừ số lượng và thêm giỏ ngay không rời màn hình; **Tự áp combo Voucher Cửa hàng + Voucher Sàn + Ví MIO lợi nhất** lúc thanh toán | Mọi thẻ món & Màn Thanh toán |
| **Too Good To Go & Flashfood** | **Ảnh thực tế Túi Bí Mật khách trước đã nhận** (xóa tâm lý ngại mua mù) + khung giờ lấy nổi bật (`Hôm nay 19:30 – 21:10`) + **Nút chuyển nhanh Bản đồ ↔ Danh sách nổi** + **Thanh trượt xác nhận nhận túi tại quầy + QR tăng sáng 100%** | Thẻ Túi Bí Mật, Bản đồ, Màn Đơn đang lấy |
| **GrabFood Tracking** | **Split-Map Tracking + Quick-Reply Chat 1 chạm**: nửa trên bản đồ lộ trình động 1→2→3 + nút `Mở Google Maps`; nửa dưới milestone stepper + nút chat nhanh (*"Mình đang tới 5 phút nữa"*, *"Nhờ quán để sẵn ở quầy"*) + gọi hotline + khiếu nại hoàn tiền kèm ảnh | Màn Chi tiết Đơn / Chuyến gom |
| **GrabMerchant & ShopeePartner** | **Thanh Trạng thái Quán 3 chế độ** (*🟢 Mở bán · 🟡 Đông khách · 🔴 Tạm nghỉ*) + **4 Sub-tab Đơn hàng** (*Mới có đếm ngược SLA 10' · Đang chuẩn bị kèm ETA khách cách bao xa · Chờ lấy/Quét QR · Khiếu nại*) + **Nút Báo hết 1 món & hoàn tiền lẻ** + **Công tắc gạt Còn hàng/Tạm hết 1 chạm** trên thực đơn + **Tạo Voucher quán & Flash Giờ vàng** | App `MIO Partner` (Siêu thị & Quán nhỏ) |
| **GrabDriver** | **Công tắc Bật nhận chuyến trực** + **Thẻ Ping nhiệm vụ mới** (hiện rõ tổng kg, yêu cầu túi giữ nhiệt, quãng đường, điểm thưởng x2) + Stepper từng chặng (*Mở Google Maps → Quét QR nhận lô → Chụp ảnh minh chứng → Ký bàn giao bếp*) | App `MIO Partner` (Tình nguyện viên & Từ thiện) |

### 9.2. Nhóm PHÁT TRIỂN THÊM ĐỘC QUYỀN CHO MIO (Vượt trên Grab / ShopeeFood)

1. **Dải "Ghé Thêm Tiệm Cùng Đường +0đ Phí Nền Tảng" (GrabMore × Chuyến gom MIO):** Ngay trên giỏ hàng 1 tiệm, tự động gợi ý các tiệm chỉ lệch ≤ 5–8 phút lái xe trên đường về nhà, gộp chung 1 giao dịch MoMo và **chỉ thu đúng 1 lần phí nền tảng `2.000đ` cho cả chuyến**.
2. **Khoá An Toàn Chuỗi Lạnh Tự Động (`Cooked-Last`):** Lộ trình tự động đẩy quán **Đồ chín nóng (`≤ 45 phút`)** xuống điểm dừng cuối cùng và hiển thị đồng hồ an toàn thực phẩm trên từng chặng.
3. **Uỷ Quyền "Nhờ Bạn Lấy Hộ 1 Chạm qua Zalo" (`W3`):** Sinh thẻ Web QR dùng 1 lần có thời hạn để nhờ người thân/bạn cùng phòng ghé lấy khi bận đột xuất mà không cần cài app.
4. **Chế độ Kép "Mua Lẻ ↔ Mua Cho Tổ Chức (Sỉ & Từ Thiện Trợ Giá)" (`D4`):** Bật chip trên đỉnh màn hình sang chế độ Tổ chức để đặt gom 20–100 kg theo **3 Phương án (Rẻ nhất / Nhanh nhất / Ít điểm dừng nhất)**; Tổ chức từ thiện mua trả tiền được áp tự động **bậc Giá trợ giá xã hội (`charity_price_cents` rẻ hơn giá sỉ/lẻ + miễn phí nền tảng `0đ`)**, chạy song song với kênh nhận lô tặng `0đ` cuối ngày.
5. **Chuỗi Xả Kho Tự Động 3 Tầng Cuối Ngày cho Cửa hàng:** *19:30 tự bật Giờ vàng −30% → 20:15 gom tồn vào Túi Bí Mật → 21:15 tự chuyển phần còn dư thành Lô tặng Từ thiện* — cam kết thu hồi tối đa doanh thu và 0 kg thực phẩm bị vứt bỏ.

### 9.3. Nhóm LƯỢC BỎ THẲNG TAY (Chống rối mắt & chống bỏ giỏ)

1. **Bỏ sạch dịch vụ ngoài lề (Super-app bloat):** Không gọi xe thương mại, không nạp thẻ ĐT, không vay tiền, không game quay thưởng rác hay livestream — 100% diện tích dành cho cứu thực phẩm ngon giá tốt.
2. **Bỏ ma trận "Phí chồng phí" lúc Checkout:** Không có *phí đơn nhỏ, phí thời tiết, phí cao điểm*. Phí hiển thị minh bạch ngay từ thanh giỏ (0đ phí giao khi tự lấy, đúng 1 lần `2.000đ` phí nền tảng/chuyến).
3. **Bỏ Pop-up quảng cáo toàn màn hình khi mở app:** Khách mở app lúc 19:45 cận giờ đóng cửa thấy ngay món gần nhất trong ≤ 1,5 giây, không bị bất kỳ banner che mặt nào cản trở.

## 10. Quy chuẩn Thiết kế Chống Rối Mắt & Bộ Mẫu Tham Chiếu Chính Thức (v1.3)

Để giữ đủ 56 tính năng mà giao diện vẫn **thoáng mắt, nhìn 2 giây hiểu ngay app làm gì, thao tác không nhầm lẫn**, mọi màn hình Mobile và Web Dashboard bắt buộc tuân thủ 4 kỷ luật thị giác sau:

1. **Tỷ lệ màu `90 - 8 - 2`:**
   - **90% Nền trung tính dịu mắt:** Trắng `#FFFFFF`, xám sáng `#F8F9FB` (Mobile) hoặc `#F6F6F7` (Web Dashboard), chữ đen than `#101828` và xám phụ `#667085`.
   - **8% Xanh MIO (`#0B6E4F`):** Chỉ dành cho **1 nút hành động chính duy nhất trên mỗi màn**, giá ưu đãi và thanh giỏ nổi.
   - **2% Đỏ/Cam cận hạn (`#D92D20` / `#B54708`):** Chỉ xuất hiện trên chip **Nhãn Đỏ cứu gấp (`≤ 3 phần` hoặc hạn trong tối nay)** — cấm tô màu sặc sỡ tràn lan lên các nút phụ.
2. **100% Icon nét mảnh đồng bộ (Zero-Emoji Chrome):**
   - Toàn bộ thanh điều hướng đáy, thanh tìm kiếm, thông báo và danh sách cài đặt dùng **SVG line icon nét `1.75–1.8px` đơn sắc** (`@expo/vector-icons` / Lucide / Feather). Tuyệt đối không rải emoji nhiều màu vào nút bấm hay tab bar gây nhiễu thị giác.
3. **Giải phẫu Thẻ Món chuẩn Wolt × Too Good To Go (Tối đa 4 dữ kiện):**
   - Mỗi thẻ món ngoài trang chủ chỉ hiển thị đúng **4 thông tin quyết định mua**: *(1) Khung giờ lấy + Nhãn độ tươi trên ảnh bìa lớn `124pt`, (2) Tên món đậm `15pt`, (3) Giá giảm màu xanh cạnh giá gốc gạch ngang, (4) Tên cửa hàng • Quãng đường + đúng 1 nút tròn `+`*. Mọi chi tiết phụ (mô tả, đánh giá, chia sẻ, ghi chú) đưa vào Bottom Sheet khi chạm.
4. **Phân tầng 3 lớp (Progressive Disclosure) cho 56 tính năng:**
   - **Lớp 1 (Màn chính — dùng mỗi ngày):** Banner giải thích giá trị 1 câu + 5 chip lọc ngang + Danh sách thẻ lớn + Thanh giỏ nổi + 4 tab đáy (`Khám phá · Bản đồ · Chuyến gom · Tài khoản`).
   - **Lớp 2 (Bottom Sheet trượt êm — dùng theo ngữ cảnh):** Chi tiết món, Đổi khu vực/cung đường, Tìm kiếm tức thời, Trợ lý AI dựng giỏ theo ngân sách, Đặt gom Tổ chức/Từ thiện trợ giá, Nhờ bạn lấy hộ qua Zalo, Chat nhanh & Khiếu nại.
   - **Lớp 3 (Menu Tài khoản gom nhóm sạch sẽ):** Vườn cây Uy tín & ESG, Ví hoàn tiền MIO, Kho ưu đãi & Giới thiệu bạn bè, Phương thức thanh toán, Câu hỏi thường gặp & Chính sách.

### Hệ Ngôn Ngữ Thiết Kế Độc Bản MIO (v2.1 — Chống Trùng Lặp Nhận Diện Bên Thứ Ba)

Kế thừa độ tiện dụng 5 tab đáy đã kiểm chứng nhưng **chuyển hóa 100% thành DNA thị giác và nghiệp vụ riêng của MIO** (theo bộ nhận diện gốc `UI/brand/mio-logo-full.png` & `mio-brand.css`):

| Hạng mục | Quy tắc Độc bản MIO (`App/` & Prototype v6) | Nghiêm cấm sao chép (Tránh rủi ro Trade-Dress) |
|---|---|---|
| **Bảng màu thương hiệu** | **Xanh Rừng Lá `#175D25`** (chủ đạo) + **Cam Trái Tim `#FF9818`** (nhấn ấm áp) trên **nền kem lá hữu cơ `#F5F7F3`**, bo góc mềm `14–22pt` (`App/src/theme/tokens.ts`) | Cấm dùng màu đỏ gạch `#EE4D2D`, hộp xanh tím than + nhãn vàng vuông góc cạnh, hoặc khung viền đỏ mảnh `1px` kiểu sàn TMĐT |
| **Header đỉnh trang chủ** | Header Xanh Rừng bo cong đáy `22pt`, nút **`🛣️ Cung đường về hôm nay`**, huy hiệu **`🌱 Hộ chiếu xanh`** và ô tìm kiếm **viên thuốc (`999pt`)** tích hợp nút nhanh Bản đồ / AI (`App/app/(buyer)/index.tsx`) | Cấm dùng khối cam phẳng vuông + câu mồi giao hàng đêm kiểu ứng dụng gọi đồ ăn |
| **Khối đầu trang chủ** | **Thanh 3 Nhãn Độ Tươi Độc Quyền (`⚡ Nhãn Đỏ · ⏳ Nhãn Vàng · 🌿 Nhãn Xanh`)** + **Bento Đá Cuội 2×4 (8 lối tắt bo mềm `15pt`)** | Cấm dùng lưới 2×5 10 icon nhỏ kèm thanh gạch trang `━━ ──` đặc trưng Shopee |
| **Khối nổi bật & Cấp bách** | Hộp Rừng Sâu **`Túi Bất Ngờ Cuối Ngày`** + khối **`Khung Giờ Cứu Gấp (Đóng quầy sau HH:MM:SS)`** kèm thanh tiến độ xanh–hổ phách *Còn N phần chờ cứu* | Cấm dùng tên tiếng Anh *Must Try / Save up to 50%* hoặc chữ nghiêng đỏ *FLASH SALE / ĐANG BÁN CHẠY* |
| **Thẻ món & Thanh giỏ nổi** | Thẻ trắng bo tròn `18pt` nổi trên nền kem, huy hiệu **`🌿 Đối tác Xanh`**, chip tròn mềm `Ghé lấy 0đ ship`, và **Viên thuốc Lộ trình Chuyến gom nổi** cách đáy `8pt` (`App/src/components/ProductCard.tsx`) | Cấm dùng khiên cam chữ V, ruy-băng góc nhọn đỏ hoặc thanh thanh toán trắng dính liền đáy |
| **5 Tab điều hướng & Cá nhân** | **`Khám phá · Chuyến gom · Quán quen · Tin báo · Hồ sơ xanh`** với viên thuốc xanh nhạt ôm icon đang chọn (`App/app/(buyer)/_layout.tsx`); trang cá nhân là **Hộ Chiếu Xanh ESG & Vườn Cây Uy Tín** + lối mở **Cổng Cửa Hàng (`MIO Partner`)** | Cấm giữ tên menu đặc thù đối thủ (*Trùm Deal, Xu, Freeship Xtra*) |

## Nguồn tham khảo

- GrabMore (gợi ý quán gần, 1 tài xế lấy cả 2): https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/
- DoorDash DoubleDash (thêm cửa hàng gần sau checkout): https://about.doordash.com/en-us/news/introducing-doubledash-a-new-way-to-shop-multiple-stores-in-one-order
- Flashfood for Partners (nhân viên quét barcode ≤30 s, 10 món/lượt): https://flashfood.com/en/press/Flashfood-Launches-Flashfood-For-Partners-a-New-App-for-Grocers
- Olio Food Waste Heroes (slot thu gom định kỳ): https://help.olioapp.com/article/476-food-waste-heroes-start-or-stop-collecting-food-from-a-business
- Too Good To Go cách nhận hàng (Surprise Bag, lấy hộ): https://toogoodtogo.com/how-to-collect-too-good-to-go
- Choco (order guide, đặt lại cho nhà hàng): https://choco.com/restaurants
- Expo Router v6 (native tabs): https://expo.dev/blog/expo-router-v6
