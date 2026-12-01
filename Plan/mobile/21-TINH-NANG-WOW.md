# 21 · 17 Mô-đun Đột Phá ("Wow") Cho App MIO & MIO Partner

> Phiên bản: 2.0 · Ngày: 2026-12-01 · Trạng thái: Đã đồng bộ Quyết định D1–D9, Prototype v6 & Danh mục 56 Tính năng · Thuộc bộ: Plan/mobile/

12 tính năng dưới đây là điểm khác biệt của app so với web và so với đối thủ, chốt theo Brief 3.3. Mỗi tính năng ghi rõ dữ liệu/SQL mới (số migration theo Brief mục 6), API mới, mã hiện có tái dùng, độ khó (S ≤1 tuần · M 1–3 tuần · L >3 tuần cho 1 dev), đợt (A/B/C theo Brief mục 5) và tiêu chí nghiệm thu đo được. Quy ước: mọi SQL mới đặt tại `System/database/` theo nhóm nghiệp vụ, idempotent, có `SET LOCAL lock_timeout='5s'`, mẫu `System/database/User/046_volunteer_sessions_and_account_deletion.sql`.

## W1 · Túi bí mật (Mystery Bag)

- **Câu wow:** "Túi 49.000đ, bên trong ít nhất 3 món giá gốc 120.000đ — bạn sẽ biết khi mở."
- **Mô tả:** Cửa hàng đóng túi giá cố định ≤½ giá gốc, chỉ khai nhóm hàng (cooked/fresh/packaged) + số món + giá trị tối thiểu, không cần SKU từng món. Giải quyết đúng nỗi đau hàng lẻ cuối ngày của cửa hàng nhỏ: không có barcode, không muốn đăng từng món. Khách mua như sản phẩm thường, nhận bằng QR. Túi ế lúc đóng cửa tự chuyển thành donation cho tổ chức từ thiện gần nhất. Khách có thể đánh dấu "không ăn" (chay, dị ứng) để cửa hàng lưu ý.
- **Tệp người dùng:** Khách lẻ; mọi cửa hàng (ưu tiên CH nhỏ, quán ăn).
- **Luồng:** 1) Partner: Tôi → "Tạo túi bí mật" → chọn nhóm hàng, số túi, giá, giờ nhận (3 chạm). 2) Khách thấy thẻ "Túi bí mật" đầu feed với nhãn nhóm hàng + countdown. 3) Thêm giỏ → thanh toán MoMo như thường. 4) Đến quầy quét QR. 5) 30 phút trước giờ đóng, túi còn lại → push cho Partner "[Tặng]" hoặc tự tặng nếu đã bật "tự tặng khi ế".
- **SQL mới (`D6`):** `049_mystery_bags` — thêm cột `products.listing_kind = 'standard' | 'mystery_bag'` (mặc định `'standard'`, Web cũ chỉ lọc `'standard'`, còn RPC giữ kho nguyên tử `041` dùng chung nguyên vẹn) + bảng `mystery_bags` (`product_id` UNIQUE FK `products`, `store_id`, `food_group`, `item_count_min`, `min_original_value_cents`, `price_cents`, `pickup_until`, `auto_donate`, `status`).
- **API mới:** `POST /partner/mystery-bags`; feed khách tái dùng `GET /catalog/products?listing_kind=mystery_bag`.
- **Tái dùng:** `Web/BE/src/services/catalogService.ts`, `cartService.ts`, `orderService.ts` (đường tạo đơn 1 CH); `POST /donations/from-product` ở `Web/BE/src/routes/donationRoutes.ts` cho tự tặng; cron `Web/BE/functions/automation-cron.ts` (job 15 phút) kiểm tra túi ế; app `App/src/components/ProductCard.tsx`, `App/app/(buyer)/cart.tsx`.
- **Độ khó:** M · **Đợt:** B (B1).
- **Nghiệm thu:** Partner tạo túi ≤3 chạm; túi xuất hiện trong feed ≤5 s; giá túi bị từ chối nếu > 50% `value_min_cents`; túi ế lúc `pickup_until` chuyển donation trong ≤15 phút (1 chu kỳ cron); unit test cho `item_type` trong giỏ và ledger không đổi.
- **Rủi ro/phụ thuộc:** khiếu nại "túi ít hơn cam kết" → tái dùng luồng khiếu nại `POST /orders/complaints` với lý do mới; phụ thuộc Partner app v1.0 (Đợt A).
- **Cảm hứng:** Too Good To Go Surprise Bag — https://www.toogoodtogo.com/en-us/press ; https://toogoodtogo.com/how-to-collect-too-good-to-go

## W2 · Giờ vàng (Golden Hour)

- **Câu wow:** "Còn 47 phút Giờ vàng ở 3 cửa hàng quanh bạn — nhãn Đỏ giảm thêm 30%."
- **Mô tả:** Cửa hàng đặt khung 60–90 phút trước giờ đóng cửa; trong khung đó mọi sản phẩm nhãn Đỏ giảm thêm X% (mặc định 30%). Home của khách có dải "Đang Giờ vàng gần bạn" với countdown. Cửa hàng chỉ cần bật một lần, hệ thống tự áp dụng theo `opening_schedule`. Khác marketing thủ công trên web: đây là cơ chế xả hàng tự động hàng ngày, đo được.
- **Tệp người dùng:** Khách lẻ; Partner (siêu thị, CH nhỏ).
- **Luồng:** 1) Partner: Tôi → Giờ vàng → bật, chọn 60/90 phút, % giảm. 2) Cron 15 phút tính `effective_price` cho SP Đỏ của CH đang trong khung. 3) Khách mở Home thấy dải Giờ vàng (lọc gần tôi 5 km). 4) Mua như thường, giá hiển thị gạch 2 lần (gốc → giảm → Giờ vàng). 5) Hết khung, giá trả về.
- **SQL mới:** `050_store_golden_hours` — `store_golden_hours` (store_id, minutes_before_close, extra_discount_pct, enabled, weekdays[]); `products.effective_price` nullable + index theo `store_id, effective_price`.
- **API mới:** `PATCH /partner/golden-hours`; feed tái dùng `GET /catalog/products?golden=1`.
- **Tái dùng:** `Web/BE/src/core/labels/index.ts` (ngưỡng nhãn Đỏ), `Web/BE/src/services/labelAutomationService.ts` + `Web/BE/functions/automation-cron.ts` (thêm bước tính giá), `stores.opening_schedule` (`System/database/Product/016_product_labels_pricing.sql`), index geo `System/database/User/007_store_geo_nearby_deals.sql` + lọc bounding box trong `Web/BE/src/services/catalogService.ts` (không có RPC geo); app `App/src/theme/tokens.ts` (`FRESHNESS_META`), `App/app/(buyer)/index.tsx`.
- **Độ khó:** M · **Đợt:** A (A7).
- **Nghiệm thu:** giá Giờ vàng xuất hiện ≤15 phút sau khi vào khung và biến mất ≤15 phút sau khung; countdown lệch ≤60 s so với server; sự kiện `golden_hour_view` ghi analytics; tỷ lệ SP Đỏ bán được trong khung tăng ≥20% so với 2 tuần trước (đo pilot).
- **Rủi ro/phụ thuộc:** cron Netlify 15 phút nên lệch tối đa 15 phút — chấp nhận ở Nấc 1; phụ thuộc `opening_schedule` đầy đủ cho CH.
- **Cảm hứng:** Flashfood (giảm ~50%, xả hàng cuối ngày) — https://flashfood.com/grocers ; Bách Hóa Xanh combo giờ xả — https://baohatinh.vn/tv/cach-san-combo-hang-thung-gia-si-tai-bach-hoa-xanh-tu-ngay-2905-den-3105-46668.html

## W3 · Lấy hộ (Handoff)

- **Câu wow:** "Bận họp? Gửi link cho đồng nghiệp, họ mở là có QR lấy hàng — không cần cài app."
- **Mô tả:** Sau khi đặt, khách bấm "Nhờ lấy hộ" tạo link/QR một lần. Người nhận mở link trên trình duyệt, thấy tên cửa hàng, giờ lấy, QR; không cần đăng nhập. Token chỉ dùng 1 lần và hết hạn theo `pickup_deadline`. Cửa hàng quét như QR thường, hệ thống ghi tên người lấy hộ vào `receiver_name`. Đây là mode `friend` của Chuyến gom (Brief 4.1).
- **Tệp người dùng:** Khách lẻ (văn phòng, gia đình).
- **Luồng:** 1) Màn đơn → "Nhờ lấy hộ" → nhập tên/SĐT (tùy chọn). 2) App tạo link `/handoff/<token>` trên web live + nút chia sẻ hệ thống. 3) Người nhận mở trang công khai → QR. 4) Cửa hàng quét → đơn hoàn thành, chủ đơn nhận push "Minh đã lấy hàng".
- **SQL mới:** không tạo bảng mới; thêm cột `orders.handoff_token_hash`, `handoff_expires_at`, `handoff_used_at`. Giả định: gộp các cột này vào `048_gather_trips` phần mode friend vì Brief mục 6 không cấp số SQL riêng cho W3 và tái dùng `receiver_name/phone` từ `System/database/User/020_order_receiver.sql`.
- **API mới:** `POST /orders/:id/handoff-link`, `GET /orders/handoff/:token` (public, rate-limit).
- **Tái dùng:** `Web/BE/src/services/orderService.ts` (QR, trạng thái), `App/src/services/offlineQrCache.ts` (cache QR cho người lấy hộ nếu họ có app), `Web/BE/src/services/pushService.ts`.
- **Độ khó:** S · **Đợt:** B (B4 = GT-07).
- **Nghiệm thu:** link mở ≤2 s không cần đăng nhập; token dùng lần 2 trả 410; link hết hạn đúng `pickup_deadline`; quét thành công ghi `receiver_name`; sự kiện `handoff_link_create`.
- **Rủi ro/phụ thuộc:** lộ link = lộ quyền lấy hàng → token 32 byte, hash trong DB, hiển thị 4 số cuối SĐT chủ đơn để cửa hàng đối chiếu.
- **Cảm hứng:** Too Good To Go Ask-a-Friend — https://toogoodtogo.com/how-to-collect-too-good-to-go

## W4 · Đơn nhóm (Group Order)

- **Câu wow:** "Cả phòng góp đơn ở một siêu thị, mỗi người tự trả, một người đi lấy."
- **Mô tả:** Chủ nhóm chọn cửa hàng, đặt giờ chốt, chia link. Mỗi thành viên thêm món và trả riêng bằng MoMo; khi hết giờ chốt hoặc chủ nhóm bấm "Chốt", hệ thống gộp thành một đơn cửa hàng với danh sách món theo người. Một người đi lấy bằng QR của đơn gộp; cửa hàng thấy phân chia từng người để đóng gói. Phù hợp văn phòng, chung cư — tệp khách tiết kiệm nhất của hàng cận hạn.
- **Tệp người dùng:** Khách lẻ (văn phòng/chung cư).
- **Luồng:** 1) Giỏ → "Tạo đơn nhóm" → chọn CH, giờ chốt. 2) Chia link `mio://group/<id>` (deep-link) hoặc web. 3) Thành viên tham gia, thêm món, trả riêng (`pay`). 4) Chốt → tạo đơn gộp, giữ `payment_ref` từng người. 5) Người lấy mở QR; thành viên nhận push "Đã lấy".
- **SQL mới:** `051_group_orders` — `group_orders` (owner_id, store_id, close_at, status, order_id nullable), `group_order_members` (group_id, user_id, items jsonb, paid_cents, payment_ref).
- **API mới:** `POST /group-orders`, `POST /group-orders/:id/join|pay|close`.
- **Tái dùng:** `Web/BE/src/services/momoPaymentService.ts`, `idempotencyService.ts` (`System/database/Orders/045_mobile_devices_and_auth.sql` bảng `idempotency_keys`), `orderService.ts` (tạo đơn gộp), `orderChatService.ts` (chat nhóm = chat đơn), `App/app/(buyer)/cart.tsx`, `App/src/context/CartContext.tsx`.
- **Độ khó:** L · **Đợt:** C (C1).
- **Nghiệm thu:** 5 thành viên trả riêng thành công trong 1 nhóm; chốt tạo đúng 1 đơn với tổng = tổng thành viên; thành viên chưa trả lúc chốt bị loại và không bị trừ tiền; hoàn tiền từng người khi CH hủy; test đồng thời 20 join không trùng.
- **Rủi ro/phụ thuộc:** cần Nấc 2 (Redis/BullMQ cho job chốt đúng giờ); hạn Netlify 10 s khi gộp nhiều người → chốt bất đồng bộ.
- **Cảm hứng:** ShopeeFood đơn nhóm — https://www.sapo.vn/blog/don-nhom-shopee-food ; GrabMore — https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/

## W5 · Chế độ Khách sỉ (Wholesale)

- **Câu wow:** "Bếp ăn 200 suất: nói MIO cần gì, sáng mai có 3 đề xuất từ các siêu thị quanh bạn."
- **Mô tả:** Chip "Mua cho tổ chức" trên Home chuyển app sang giá thùng/kg. Tổ chức (từ thiện, bếp ăn, quán, tạp hóa) tạo Nhu cầu: nhóm hàng, số lượng, ngân sách, ngày, khu vực. Engine ghép đơn hiện có (`charity_needs` + `propose`) được mở rộng cho người mua trả tiền, trả 3 phương án; chọn → đặt → trả bằng CK/ví/công nợ. Order guide ghi nhớ mặt hàng hay mua, "Đặt lại 1 chạm" và "Lặp lại hàng tuần" biến nhu cầu thành lịch. Tầng giá trị cao nhất của MIO vì gom lượng lớn một lần.
- **Tệp người dùng:** Khách sỉ (tổ chức từ thiện mua/nhận, bếp ăn, quán, tạp hóa).
- **Luồng:** 1) Chip "Mua cho tổ chức" → onboarding MST/giấy phép (OCR), xem giá sỉ ngay khi chờ duyệt. 2) Nhu cầu → tạo (tiles nhóm hàng, số thùng/kg, ngày, ngân sách). 3) Push "3 đề xuất" → so sánh → chọn. 4) Thanh toán CK/ví/công nợ → đơn con theo CH (Chuyến gom). 5) Lịch tuần: "Lặp lại hàng tuần", tự thêm vào Order guide.
- **SQL mới (`D4`):** `052_wholesale` — tách riêng `buyer_orgs` (`kind IN ('charity','restaurant','grocery','company')`, `charity_id` nullable) và **`wholesale_needs` ghép trên `public.products` thương mại** (tuyệt đối không chiếm kho `donations` 0đ); thêm 2 bậc giá `products.wholesale_price_cents` và **`products.charity_price_cents` (giá trợ giá xã hội rẻ hơn giá sỉ/lẻ vài ngàn đồng + miễn phí nền tảng `0đ` cho Tổ chức từ thiện mua trả tiền)**, cùng `order_guides` và `recurring_pickups`.
- **API mới:** `POST|GET /wholesale/needs`, `GET /wholesale/needs/:id/proposals`, `POST /wholesale/needs/:id/accept`; thanh toán gộp qua `POST /orders/groups` (048).
- **Tái dùng:** `System/database/Charity/027_charity_needs_matching.sql`, `Web/BE/src/core/matching/{score,propose,candidates}.ts`, `Web/BE/src/services/matchingService.ts`, `candidateBuilder.ts`, `matchingCategories.ts`; `GET /matching/needs/:id/plans` làm mẫu payload; `products.estimated_weight_kg/servings_count` (`System/database/User/006_eco_impact_tracker.sql`).
- **Độ khó:** L · **Đợt:** B (B3 = GT-14).
- **Nghiệm thu:** tạo nhu cầu ≤5 chạm; hai chỉ số tách riêng: (a) đề xuất tức thì ≤10 phút khi đã có ứng viên phù hợp; (b) đợt ghép định kỳ D+1 06:00 (Brief 4.2) trả ≥1 phương án khi có ≥3 CH phù hợp trong 12 km; Đặt lại ≤4 chạm; đơn sỉ có `buyer_org_id`; test `propose` với `owner_kind='business'` không làm đổi kết quả cho charity.
- **Rủi ro/phụ thuộc:** công nợ cần quy trình duyệt tay ở admin; giá sỉ chưa có trong `products` → Đợt B dùng giảm % theo số lượng, giá thùng thật Đợt C; phụ thuộc 048 (Chuyến gom).
- **Cảm hứng:** Too Good To Go Parcels — https://www.toogoodtogo.com/en-gb/surplus-food-parcels ; Choco order guide — https://choco.com/restaurants ; VinShop/OneShop — https://kr-asia.com/vingroup-app-digitizes-mom-and-pop-shops-in-vietnam

## W6 · Quét là xong (Scan-to-List)

- **Câu wow:** "Quét barcode, chụp hạn — 10 món lên kệ trong 5 phút, không gõ chữ."
- **Mô tả:** Nhân viên siêu thị quét barcode; app tra `reference_products` (1.000 SP từ bộ cào WinMart/Co.op/GO!/MM) để điền tên, nhóm hàng, ảnh, giá gốc. Chụp nhãn hạn dùng → OCR on-device (ML Kit) → nhãn Đỏ/Vàng và giá đề xuất theo chính sách nhãn. Chế độ quét liên tục 10 món/lượt, mỗi món ≤30 s; mất mạng vẫn xếp hàng và đẩy sau. Đây là tính năng quyết định siêu thị có dùng MIO hàng ngày hay không.
- **Tệp người dùng:** Siêu thị (nhân viên quầy, quản lý chi nhánh).
- **Luồng:** 1) Tab Quét/Đăng → quét liên tục. 2) Thẻ trượt lên đã điền từ reference. 3) Chụp hạn → OCR → nhãn + giá. 4) Tiếp (món sau) hoặc sửa 1 ô. 5) "Đăng 10 món" → `POST /catalog/products` hàng loạt.
- **SQL mới (`D5`, `D7`):** `047_reference_products_and_store_members` — `reference_products` (`barcode` **nullable** với partial UNIQUE `WHERE barcode IS NOT NULL` + giữ `variant_name` Thùng/Gói lẻ để nạp trọn vẹn 1.000 dòng `products.csv`: 383 mã quét tức thì cho WinMart/GO! + tìm tên nhanh cho Co.op/MM Mega), cùng mô hình đa chi nhánh thống nhất `organizations → stores → store_members (owner / manager / cashier_qr)`.
- **API mới:** `GET /catalog/reference?barcode=`; gói cache SQLite tải về qua `GET /catalog/reference?since=`.
- **Tái dùng:** `App/app/(partner)/scan.tsx` (quét barcode/QR sẵn), `App/app/(partner)/products.tsx`, `App/src/services/partnerClient.ts`; `Web/BE/src/core/labels/index.ts` (tính nhãn từ `expires_at`), `POST /partner/product-images/upload-url`; hàng đợi offline theo mẫu `App/src/services/volunteerProofQueue.ts`.
- **Độ khó:** M · **Đợt:** A (A3).
- **Nghiệm thu:** barcode có trong reference → form đầy ≤1 s (cache local); tỷ lệ `product_scan_autofill_hit` ≥60% với hàng 4 chuỗi; OCR hạn đúng ≥85% trên 50 nhãn mẫu; 10 món ≤5 phút trên máy tầm trung; offline 10 món → đồng bộ đủ khi có mạng.
- **Rủi ro/phụ thuộc:** 1.000 SP chưa đủ bao phủ → fallback nhập tay + tự học (lưu SP mới vào reference sau khi duyệt); OCR ngày định dạng VN (dd/mm/yyyy, "HSD", "NSX") cần bộ regex riêng; cần `branches` (047) để gán nhân viên.
- **Cảm hứng:** Flashfood + Scandit quét ≤30 s — https://www.scandit.com/resources/case-studies/flashfood/ ; https://hub.flashfood.com/hubfs/ShrinkLessGrowMore_1Pager-a02.pdf?hsLang=en

## W7 · 1 ảnh = 1 deal (Photo-to-Deal)

- **Câu wow:** "Chụp hộp cơm, 2 giây sau có tên, giá, hạn — bấm Lên kệ."
- **Mô tả:** Dành cho cửa hàng nhỏ, quán ăn không có barcode. Chụp 1 ảnh → Vision LLM gợi ý tên, nhóm hàng (cooked/fresh/packaged), giá gốc ước lượng, chip hạn (hôm nay/mai/3 ngày). Chủ quán sửa tối đa 1 ô rồi Lên kệ: 3 chạm. Cuối ngày push "Còn 4 món → [Tặng] / [Giờ vàng]". Giảm rào cản đăng deal từ phút xuống giây cho tệp CH nhỏ.
- **Tệp người dùng:** Cửa hàng nhỏ, quán ăn.
- **Luồng:** 1) Tab Đăng ảnh → chụp. 2) Gọi `suggest-from-image` (~3 s, có skeleton). 3) Sửa 1 ô nếu cần. 4) Lên kệ. 5) Cuối ngày nhận push xử lý hàng còn.
- **SQL mới:** không; lưu gợi ý AI vào `products.metadata` hiện có nếu cần đo độ chính xác.
- **API mới:** `POST /partner/products/suggest-from-image` (nhận URL ảnh đã upload, trả JSON tên/nhóm/giá/hạn/độ tin cậy).
- **Tái dùng:** `POST /partner/product-images/upload-url` (`Web/BE/src/routes/partnerRoutes.ts`), hạ tầng AI marketing `Web/BE/src/services/marketingService.ts` và `System/database/Product/026_ai_agent.sql` (cấu hình nhà cung cấp AI), `Web/BE/src/core/labels/index.ts`, `App/app/(partner)/products.tsx`.
- **Độ khó:** M · **Đợt:** A (A4).
- **Nghiệm thu:** p50 phản hồi ≤3 s, p90 ≤6 s (dưới timeout Netlify 10 s); nhóm hàng đúng ≥85% trên 100 ảnh mẫu; ≥70% deal lên kệ với ≤1 ô sửa; chi phí AI ≤200đ/ảnh (đo trên provider).
- **Rủi ro/phụ thuộc:** giá ước lượng sai → luôn hiển thị là "gợi ý", bắt buộc chủ quán xác nhận; ảnh thực phẩm chín cần tuân nhãn cooked <4 h; timeout Netlify → gọi provider nhanh, ảnh resize ≤1024 px trước khi gửi.
- **Cảm hứng:** Olio Food Waste Heroes (đăng nhanh phần dư) — https://help.olioapp.com/article/476-food-waste-heroes-start-or-stop-collecting-food-from-a-business

## W8 · Slot thu gom định kỳ (Recurring Pickup Slot)

- **Câu wow:** "Thứ Ba 18:00 WinMart Q7 là của bạn mỗi tuần — slot ế thưởng x2."
- **Mô tả:** Cửa hàng hoặc tổ chức từ thiện mở slot thu gom (địa điểm, khung giờ, lặp tuần). TNV trong bán kính nhận slot một lần hoặc cố định hàng tuần, có thể bỏ/đổi. Slot chưa ai nhận trước 2 giờ → thưởng điểm x2 + push cho TNV gần. Biến điều phối thủ công trên web Charity thành lịch tự chạy, giảm tải điều phối viên.
- **Tệp người dùng:** TNV; Charity (điều phối); Partner (mở slot).
- **Luồng:** 1) Charity/Partner tạo slot (địa điểm, T3 18:00–19:00, lặp tuần). 2) TNV tab Slot thấy slot gần (theo `volunteers.zones`), "Thưởng x2" nổi bật. 3) Nhận → chọn "lặp tuần?". 4) Nhắc trước 2 giờ; đến nơi quét QR, chụp ảnh. 5) Xong → streak +1 (W9).
- **SQL mới:** `053_pickup_slots` — `pickup_slots` (owner_kind store|charity, owner_id, lat/lng, starts_at, ends_at, rrule text, capacity, bonus_multiplier), `slot_claims` (slot_id, volunteer_id, recurring bool, status, occurrence_date).
- **API mới:** `GET|POST /slots`, `POST /slots/:id/claim`.
- **Tái dùng:** `volunteers.zones/active_on` (`System/database/User/001_foodsave_schema.sql`), `Web/BE/src/services/volunteerService.ts`, `volunteerReminderService.ts` (nhắc trước giờ), `donation_assignments` (`System/database/Charity/023_team_assignments_photos.sql`), app `App/app/(volunteer)/index.tsx`, `task/[id].tsx`, `App/src/services/volunteerProofQueue.ts`.
- **Độ khó:** M · **Đợt:** B (B5).
- **Nghiệm thu:** slot lặp tuần sinh đúng occurrence 4 tuần liên tiếp; slot ế trước 2 giờ đẩy push ≤5 phút tới TNV trong zone; tỷ lệ slot có người nhận ≥80% ở pilot; nhận slot ≤3 chạm; sự kiện `slot_claim`.
- **Rủi ro/phụ thuộc:** TNV nhận rồi bỏ → giới hạn 2 lần bỏ/tháng; RRULE chỉ hỗ trợ WEEKLY ở Nấc 1.
- **Cảm hứng:** Olio Tesco slots — https://help.olioapp.com/article/369-how-to-claim-a-tesco-collection ; Save Me — https://olio.helpscoutdocs.com/article/756-save-me-collections

## W9 · Streak & Thử thách tuần (Streak & Challenges)

- **Câu wow:** "Ngày thứ 12 liên tiếp cứu thực phẩm — bạn đã giữ 8,4 kg CO₂ không bay lên trời."
- **Mô tả:** Streak ngưỡng thấp: 1 hành động/ngày (mở app xem deal cũng tính ở mức nhẹ; mua/tặng/giao tính mức đầy). Thử thách tuần kiểu "cứu 3 món Đỏ", "giao 2 slot". Badge và Impact dashboard (đ tiết kiệm / kg / CO₂) nâng cấp màn "Vườn cây & tác động" của web thành thẻ chia sẻ lên mạng xã hội. Mục tiêu: tăng tần suất mở app, không gây áp lực mua.
- **Tệp người dùng:** Khách lẻ; TNV.
- **Luồng:** 1) Hoàn tất hành động → toast "Streak 12 🔥". 2) Tab Tôi: thẻ Impact + streak + thử thách tuần. 3) Bấm "Chia sẻ" → ảnh thẻ (view-shot) ra Zalo/FB. 4) Mất streak → 1 lần "đóng băng" mỗi tháng.
- **SQL mới:** `054_streaks_challenges` — `streaks` (user_id, kind buyer|volunteer, current, longest, last_day, freeze_left), `challenges` (code, title, rule jsonb, week_start), `user_badges` (user_id, badge_code, earned_at).
- **API mới:** `GET /engagement/streak` (trả streak + thử thách + tiến độ).
- **Tái dùng:** `eco_impact_events/factors` (`System/database/User/006_eco_impact_tracker.sql`), `GET /eco-impact/me`, `Web/BE/src/services/ecoImpactService.ts`; app `App/src/services/buyerEngagementClient.ts`, `App/app/(buyer)/profile.tsx`.
- **Độ khó:** M · **Đợt:** B (B6).
- **Nghiệm thu:** streak tính theo múi giờ VN, không tăng 2 lần/ngày; thẻ chia sẻ sinh ≤1 s; D7 retention nhóm có streak cao hơn nhóm không ≥10% (A/B qua feature flag `/app/config`); sự kiện `streak_day`.
- **Rủi ro/phụ thuộc:** gamification quá đà gây mua thừa → thử thách chỉ đếm món Đỏ/Vàng và hành động tặng/giao; không thưởng tiền.
- **Cảm hứng:** SaveFresh streak — https://apps.apple.com/us/app/savefresh/id6760625129 ; luận văn gamification — https://cartlann.iadt.ie/archive/evaluation-impact-gamification-and-digital-nudges-household-food-waste-reduction

## W10 · Live Activity / Widget

- **Câu wow:** "Không mở app: QR và đếm ngược 'Lấy trước 21:00' nằm ngay màn hình khóa."
- **Mô tả:** iOS Live Activity (Dynamic Island + lock screen) và Android widget/ongoing notification hiển thị trạng thái đơn, QR, countdown; TNV thấy nhiệm vụ kế tiếp và ETA. Cập nhật qua push payload có `activity_token`. Không cần SQL. Tạo cảm giác "app thật" rõ nhất và giảm bỏ lỡ giờ lấy.
- **Tệp người dùng:** Khách lẻ; TNV.
- **Luồng:** 1) Thanh toán xong → app start Live Activity. 2) Server push cập nhật trạng thái (Đã nhận → Sẵn sàng → countdown). 3) Chạm → mở `mio://order/<id>`. 4) Hoàn thành/hết hạn → tự kết thúc.
- **SQL mới:** không. `activity_token` chỉ đi trong payload push và lưu trên thiết bị (`secureStorage.ts`), không ghi vào DB; thiết bị đăng ký qua `mobile_push_tokens` hiện có (`System/database/Orders/045_mobile_devices_and_auth.sql`).
- **API mới:** không; mở rộng payload push hiện có (`type`, `order_id`, `activity_token`).
- **Tái dùng:** `Web/BE/src/services/fcmAdapter.ts`, `pushService.ts`, `mobilePushTokenService.ts`; app `App/src/services/pushClient.ts`, `offlineQrCache.ts` (QR trong widget khi offline), `App/app/order/[id]/index.tsx`.
- **Độ khó:** L · **Đợt:** C (C2).
- **Nghiệm thu:** Live Activity cập nhật ≤10 s sau đổi trạng thái; chạy được trên iOS 16.1+ và Android 12+ widget; tỷ lệ đơn quá hạn lấy giảm ≥15% so với nhóm không bật; không gửi vị trí trong payload.
- **Rủi ro/phụ thuộc (`D9`):** Viết Expo Config Plugin cho ActivityKit (Swift Widget Extension) trên nền SDK 52 / SDK 54 LTS ổn định + `apnsLiveActivityAdapter.ts` ký `.p8` gửi thẳng APNs `apns-push-type: liveactivity`; Android fallback sang ongoing notification khi thiết bị không hỗ trợ Glance widget.
- **Cảm hứng:** Expo SDK 55 — https://expo.dev/changelog/sdk-55 ; IGD app beyond loyalty — https://www.igd.com/articles/how-retailers-are-taking-their-apps-beyond-loyalty-discounts/73720

## W11 · Push "cận hạn gần bạn" (Closing-soon Nearby)

- **Câu wow:** "Bạn đang cách Co.op Q3 800 m, họ đóng cửa sau 1 giờ và còn 6 món Đỏ giảm 60%."
- **Mô tả:** Mỗi ngày tối đa 1 push, gửi khi người dùng ở trong 1–2 km quanh cửa hàng yêu thích/hay mua và cửa hàng sắp đóng cửa (khớp Giờ vàng W2). Dựa trên vị trí thô lần cuối có consent, không theo dõi nền liên tục. Tắt được trong Cài đặt thông báo. Đơn giản nhưng là nguồn mở app có chuyển đổi cao nhất của đối thủ.
- **Tệp người dùng:** Khách lẻ.
- **Luồng:** 1) Khách bật "Nhắc cận hạn gần tôi" + consent vị trí. 2) Cron 15 phút chọn CH sắp đóng trong 90 phút có ≥3 SP Đỏ. 3) Lọc user có vị trí gần/yêu thích CH, chưa nhận push hôm nay. 4) Gửi push → chạm mở `mio://store/<id>`.
- **SQL mới:** `055_notification_prefs` — `notification_prefs` (user_id, closing_nearby bool, radius_km, quiet_hours, last_sent_day).
- **API mới:** không; mở rộng `PATCH /profile/me` để lưu prefs (hoặc `POST /push/devices` metadata).
- **Tái dùng:** `Web/BE/src/services/notificationPrefs.ts` (nhóm `promo`), `pushService.ts`, `fcmAdapter.ts`, `Web/BE/functions/automation-cron.ts` (job push-reminders hiện có ở `adminRoutes.ts` `/automation/:job/run`), `customers/favorites` (`Web/BE/src/routes/customerRoutes.ts`), `location_consents` (`System/database/User/039_live_location.sql`), index geo `007_store_geo_nearby_deals.sql` + bounding box `catalogService.ts` (không có RPC geo); app `App/src/services/customerLocationClient.ts`.
- **Độ khó:** S · **Đợt:** A (A7).
- **Nghiệm thu:** ≤1 push/user/ngày (test cron chạy 4 lần không gửi trùng); CTR ≥8% (`push_closing_tap`/gửi); tắt trong cài đặt có hiệu lực ngay; không gửi ngoài 7:00–21:00.
- **Rủi ro/phụ thuộc:** Nghị định 13/2023 — vị trí là dữ liệu nhạy cảm → consent riêng, lưu vị trí làm tròn 3 chữ số; phụ thuộc W2 để có nội dung giảm thêm.
- **Cảm hứng:** Too Good To Go (nhắc theo cửa hàng yêu thích) — https://www.toogoodtogo.com/en-us/press ; Olio chỉ hiện trong bán kính — https://www.igd.com/articles/olios-food-waste-heroes-programme

## W12 · Ví MIO & voucher tự áp (Wallet & Auto-voucher)

- **Câu wow:** "Hủy đơn, tiền về Ví MIO ngay; lần sau thanh toán app tự chọn voucher lợi nhất: 'Bạn tiết kiệm 23.000đ'."
- **Mô tả:** Nâng "Ví hoàn tiền" của web thành Ví MIO: hoàn tiền khi hủy/CH hủy vào ví, nạp từ MoMo, dùng ví trả đơn (kể cả đơn sỉ). Checkout tự so sánh voucher của cửa hàng và nền tảng, áp cái lợi nhất, hiện số tiền tiết kiệm. Sổ cái idempotent theo `order_id+reason` để không hoàn 2 lần.
- **Tệp người dùng:** Khách lẻ; khách sỉ.
- **Luồng:** 1) Hủy đơn trong hạn → ledger ghi `refund` vào ví khách → push "Đã hoàn 45.000đ vào Ví MIO". 2) Checkout: app gọi preview → chọn voucher tốt nhất + gợi ý dùng ví. 3) Xác nhận → MoMo phần còn lại. 4) Tab Tôi → Ví: số dư, lịch sử, nạp.
- **SQL mới (`D2`):** `056_customer_wallet` — hợp nhất Ví khách vào **sổ cái kép sẵn có `public.wallets` (`owner_type='customer'`) + `public.ledger_entries` + `fs_post_ledger`** (không tạo bảng rời `customer_wallet_ledger`); bút toán hoàn tiền `escrow -> customer_wallet` với `idempotency_key = 'refund:' || order_id`, triệt tiêu 100% lỗi hoàn tiền 2 lần.
- **API mới:** `GET /wallet/me`, `POST /orders/voucher-preview`; checkout tái dùng `POST /orders` và `POST /orders/groups` với `use_wallet_cents` + `voucher_code`.
- **Tái dùng:** `Web/BE/src/services/ledgerService.ts`, `System/database/Orders/030_wallet_ledger.sql`, `041_atomic_order_ledger_rpcs.sql`, `momoPaymentService.ts`, `GET /catalog/vouchers`; app `App/app/(buyer)/cart.tsx`, `App/src/services/cartOrderClient.ts`.
- **Độ khó:** M · **Đợt:** A (A6 ví cốt lõi) → C (C5 voucher tự áp + nạp).
- **Nghiệm thu:** hoàn tiền vào ví ≤5 s sau hủy; chạy hủy 2 lần không nhân đôi (test idempotency); voucher tự chọn đúng tối ưu trên 20 ca thử; tổng ví = tổng ledger (đối soát lệch 0đ); sự kiện `checkout_success` có `wallet_used`.
- **Rủi ro/phụ thuộc:** ví tiền thật chịu quy định trung gian thanh toán → Nấc 1 chỉ nhận tiền hoàn đơn + chi mua hàng trong MIO; nạp MoMo bật sau bằng feature flag `wallet_topup`.
- **Cảm hứng:** Flashfood thanh toán trong app + loyalty — https://flashfood.com/grocers ; Karma phí giao dịch — https://techcrunch.com/?p=1690409

## W13 · Giữ hàng có thời hạn 10 phút (Stock Reservation Hold)

- **Câu wow:** "Chỉ còn 2 Túi Bất Ngờ cuối ngày — MIO giữ chắc suất của bạn trong 10 phút lúc bạn mở MoMo thanh toán."
- **Mô tả:** Khi người mua bấm sang bước xác nhận thanh toán cho món hiếm (`Nhãn Đỏ` / `Túi Bất Ngờ`), hệ thống tạo bản ghi giữ chỗ tạm có TTL `10 phút` để người khác không giành mất giữa chừng; nếu thanh toán thành công thì chuyển thành trừ kho chính thức, nếu hủy hoặc hết 10 phút tự động nhả kho ngay.
- **SQL & API mới:** `058_stock_reservations_and_pos_sync` (`stock_reservations`: `user_id`, `product_id`, `quantity`, `expires_at`, `status`); `POST /cart/reservations`, `DELETE /cart/reservations/:id`.
- **Độ khó:** S · **Đợt:** A (`A8`).
- **Nghiệm thu:** 2 khách cùng giữ chiếc túi cuối cùng → đúng 1 người nhận `200`, người thứ 2 nhận `409 Hết suất tạm thời` (0 oversell); quá 10 phút kho tự trả lại 100%.

## W14 · Vườn cây Uy tín (Trust Garden)

- **Câu wow:** "Nhận túi đúng khung giờ đã hẹn — tưới lớn Cây Cổ Thụ Uy Tín để mở quyền đặt sớm Túi Bất Ngờ và mã giảm xanh."
- **Mô tả:** Gắn kết trực tiếp **Điểm Uy Tín nhận hàng đúng hẹn** với **Tác động ESG cá nhân**: mỗi đơn hoàn tất đúng giờ và mỗi kg CO₂e giảm được sinh ra "Giọt Xanh" nuôi cây qua 4 cấp (*Hạt mầm → Cây non → Cây trưởng thành → Cây cổ thụ*), mở khóa huy hiệu trên **Hộ Chiếu Xanh MIO** và mã ưu đãi xanh.
- **SQL & API mới:** Mở rộng `054_streaks_and_trust_garden` thêm bảng `trust_gardens` + `referral_codes`; `GET /engagement/garden`, `POST /engagement/garden/water`.
- **Độ khó:** M · **Đợt:** B (`B6` / `B9`).

## W15 · Trợ lý AI Ngôn ngữ Tự nhiên & AI Nghiệp vụ Đa Vai Trò (Grounded AI)

- **Câu wow:** "Hỏi MIO: *'60k tối nay trên đường Nguyễn Thị Thập về có món gì đủ rau và đạm cho 2 người?'* — 2 giây sau có sẵn Chuyến gom 2 chặng!"
- **Mô tả:** (1) Với Người mua (`✨ Hỏi AI` trên thanh tìm kiếm): phân tích ngân sách, khẩu phần, chế độ ăn và cung đường → truy vấn **chỉ các sản phẩm đang còn tồn kho thật** → dựng sẵn giỏ Chuyến gom có xếp món nóng lấy cuối; (2) Với Cửa hàng & Điều phối viên Từ thiện: hỏi đáp quy trình SOP và gợi ý mức xả kệ / ghép ca TNV.
- **SQL & API mới:** Kế thừa cấu hình `026_ai_agent.sql` + nhật ký `ai_assistant_logs` trong `059`; `POST /ai/buyer-assistant`, `POST /ai/ops-assistant`, `POST /ai/chat`.
- **Độ khó:** M · **Đợt:** B (`B8`).
- **Nghiệm thu:** `0%` gợi ý món ảo/hết hàng (mọi `product_id` trả về bắt buộc đối chiếu DB `stock_quantity > 0`); p90 ≤ 3,5 s; tự fallback về bộ lọc thông minh khi AI timeout.

## W16 · Đồng bộ Tồn kho Định kỳ POS / ERP / CSV 15 Phút

- **Câu wow:** "Siêu thị không cần nhập tay — cứ 15 phút tồn cận hạn từ POS tự động lên kệ MIO và tự ngắt khi quầy bán hết."
- **Mô tả:** Cho phép chuỗi siêu thị (`WinMart+`, `Co.op`, `FamilyMart`) đẩy tồn kho qua Webhook ký HMAC hoặc lịch kéo CSV/REST định kỳ 15 phút, tự khớp `reference_products.barcode` / `external_sku` và tự tính nhãn Xanh/Vàng/Đỏ theo hạn dùng.
- **SQL & API mới:** `058_stock_reservations_and_pos_sync` (`pos_sync_configs`, `pos_sync_runs`); `GET|PUT /partner/pos-sync/config`, `POST /partner/pos-sync/trigger`, `POST /webhooks/pos-inventory`.
- **Độ khó:** L · **Đợt:** C (`C7`).

## W17 · Biên nhận Quyên tặng Điện tử & Chứng nhận Tác động ESG Chuẩn GRI

- **Câu wow:** "Mỗi lô tặng cuối ngày có biên nhận 3 bên ký số; cuối quý đối tác tải ngay Chứng nhận ESG chuẩn GRI có mã QR xác thực."
- **Mô tả:** Chuẩn hóa chứng từ pháp lý & CSR cho doanh nghiệp và tổ chức từ thiện: tự sinh Biên nhận bàn giao điện tử ngay khi TNV/Bếp xác nhận nhận lô kèm ảnh, và tổng hợp cả hai kênh (*Bán trợ giá xã hội + Quyên tặng 0đ*) thành Chứng nhận ESG PDF có mã băm SHA-256 kiểm chứng công khai.
- **SQL & API mới:** `059_donation_receipts_and_esg_certificates` (`donation_receipts`, `esg_certificates`); `POST|GET /donations/:id/receipt`, `POST /esg/certificates/generate`, `GET /esg/certificates/:id`.
- **Độ khó:** M · **Đợt:** C (`C8`).

## Bảng tổng hợp

| Mã | Tên | Tệp | Đợt | SQL | Effort | Tác động |
|---|---|---|---|---|---|---|
| W1 | Túi bí mật | Khách lẻ, mọi CH | B | 049 | M | Cao |
| W2 | Giờ vàng | Khách lẻ, Partner | A | 050 | M | Cao |
| W3 | Lấy hộ | Khách lẻ | B | 048 (cột) + 020 | S | Vừa |
| W4 | Đơn nhóm | Khách lẻ văn phòng | C | 051 | L | Cao |
| W5 | Chế độ Khách sỉ | Khách sỉ | B | 052 (+027) | L | Rất cao |
| W6 | Quét là xong | Siêu thị | A | 047 | M | Rất cao |
| W7 | 1 ảnh = 1 deal | CH nhỏ | A | — | M | Cao |
| W8 | Slot thu gom định kỳ | TNV, Charity, Partner | B | 053 | M | Cao |
| W9 | Streak & Thử thách | Khách lẻ, TNV | B | 054 | M | Vừa–cao |
| W10 | Live Activity / Widget | Khách lẻ, TNV | C | — | L | Cao (wow) |
| W11 | Push cận hạn gần bạn | Khách lẻ | A | 055 | S | Cao |
| W12 | Ví MIO & voucher tự áp | Khách lẻ, sỉ | A → C | 056 (`wallets` `D2`) | M | Cao |
| W13 | Giữ hàng có thời hạn 10 phút | Khách lẻ, sỉ | A (`A8`) | 058 | S | Cao |
| W14 | Vườn cây Uy tín | Khách lẻ | B (`B6/B9`) | 054 | M | Cao |
| W15 | Trợ lý AI ngôn ngữ tự nhiên & AI Nghiệp vụ | Khách lẻ, Partner, Charity | B (`B8`) | 059 (+026) | M | Rất cao |
| W16 | Đồng bộ tồn kho POS định kỳ 15 phút | Chuỗi siêu thị | C (`C7`) | 058 | L | Rất cao |
| W17 | Biên nhận quyên tặng & Chứng nhận ESG chuẩn GRI | Partner, Charity | C (`C8`) | 059 | M | Cao |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `System/database/User/020_order_receiver.sql` | `receiver_name/phone/email` cho Lấy hộ (W3) |
| `System/database/Charity/027_charity_needs_matching.sql` | `charity_needs` mở rộng cho Khách sỉ (W5) |
| `System/database/Charity/023_team_assignments_photos.sql` | `donation_assignments` cho slot (W8) |
| `System/database/User/006_eco_impact_tracker.sql` | `eco_impact_events/factors` cho Impact/streak (W9) |
| `System/database/User/007_store_geo_nearby_deals.sql` | Index geo (chỉ index, không có RPC) dùng cùng bounding box `catalogService.ts` cho Giờ vàng, push cận hạn (W2, W11) |
| `System/database/Product/016_product_labels_pricing.sql` | `opening_schedule`, nhãn/giá (W2) |
| `System/database/Product/026_ai_agent.sql` | Cấu hình AI cho gợi ý ảnh (W7) |
| `System/database/Orders/030_wallet_ledger.sql`, `041_atomic_order_ledger_rpcs.sql` | Ví/ledger (W12) |
| `System/database/Orders/045_mobile_devices_and_auth.sql` | `mobile_push_tokens`, `idempotency_keys` (W4, W10) |
| `System/database/User/039_live_location.sql` | `location_consents` (W11) |
| `System/database/User/046_volunteer_sessions_and_account_deletion.sql` | Mẫu migration idempotent |
| `System/data-scraper/data/bulk-1000-20261116-v2/products.csv` | ETL `reference_products` (W6) |
| `Web/BE/src/core/labels/index.ts` | Tính nhãn Đỏ/Vàng (W2, W6, W7) |
| `Web/BE/src/core/matching/{score,propose,candidates}.ts`, `Web/BE/src/services/matchingService.ts`, `candidateBuilder.ts`, `matchingCategories.ts` | Ghép đơn cho Khách sỉ (W5) |
| `Web/BE/src/services/{catalogService,cartService,orderService,orderChatService}.ts` | Túi bí mật, đơn nhóm (W1, W4) |
| `Web/BE/src/services/{ledgerService,momoPaymentService,idempotencyService,voucherAnnounceService}.ts` | Ví, thanh toán, voucher (W4, W12) |
| `Web/BE/src/services/{pushService,fcmAdapter,mobilePushTokenService,notificationPrefs,volunteerReminderService}.ts` | Push, Live Activity, nhắc slot (W8, W10, W11) |
| `Web/BE/src/services/{labelAutomationService,marketingService,volunteerService,ecoImpactService}.ts` | Cron giá, AI, TNV, impact |
| `Web/BE/functions/automation-cron.ts` | Job 15 phút cho W1, W2, W11 |
| `Web/BE/src/routes/{donation,partner,customer,catalog,admin}Routes.ts` | Endpoint sẵn nêu trong từng mục |
| `App/app/(partner)/{scan,products}.tsx`, `App/app/(buyer)/{cart,index,profile}.tsx`, `App/app/(volunteer)/{index,task/[id]}.tsx`, `App/app/order/[id]/index.tsx` | Màn app mở rộng |
| `App/src/services/{offlineQrCache,volunteerProofQueue,pushClient,customerLocationClient,buyerEngagementClient,cartOrderClient,partnerClient}.ts`, `App/src/context/CartContext.tsx`, `App/src/components/ProductCard.tsx`, `App/src/theme/tokens.ts` | Client, offline, UI tái dùng |

## Nguồn tham khảo

- https://www.toogoodtogo.com/en-us/press
- https://toogoodtogo.com/how-to-collect-too-good-to-go
- https://www.toogoodtogo.com/en-gb/surplus-food-parcels
- https://flashfood.com/grocers
- https://www.scandit.com/resources/case-studies/flashfood/
- https://hub.flashfood.com/hubfs/ShrinkLessGrowMore_1Pager-a02.pdf?hsLang=en
- https://help.olioapp.com/article/476-food-waste-heroes-start-or-stop-collecting-food-from-a-business
- https://help.olioapp.com/article/369-how-to-claim-a-tesco-collection
- https://olio.helpscoutdocs.com/article/756-save-me-collections
- https://www.igd.com/articles/olios-food-waste-heroes-programme
- https://techcrunch.com/?p=1690409
- https://choco.com/restaurants
- https://kr-asia.com/vingroup-app-digitizes-mom-and-pop-shops-in-vietnam
- https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/
- https://www.sapo.vn/blog/don-nhom-shopee-food
- https://apps.apple.com/us/app/savefresh/id6760625129
- https://cartlann.iadt.ie/archive/evaluation-impact-gamification-and-digital-nudges-household-food-waste-reduction
- https://www.igd.com/articles/how-retailers-are-taking-their-apps-beyond-loyalty-discounts/73720
- https://expo.dev/changelog/sdk-55
- https://baohatinh.vn/tv/cach-san-combo-hang-thung-gia-si-tai-bach-hoa-xanh-tu-ngay-2905-den-3105-46668.html
