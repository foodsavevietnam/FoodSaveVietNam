# 61 · Đặc tả SQL migration 047–059 và 35 API mới

> Phiên bản: 2.0 · Ngày: 2026-12-01 · Trạng thái: Đã chốt toàn hệ thống (D1–D9, Prototype v6, đủ 56/56 tính năng) · Thuộc bộ: Plan/mobile/

Tệp này mô tả cấu trúc dữ liệu và API cần thêm cho 3 đợt mobile (tệp 60). Đây là **đặc tả**, không phải SQL chạy được: mỗi migration ghi bảng/cột, ràng buộc, index, RLS/grant, tương thích ngược, rollback và task dùng. Khi hiện thực, dev viết SQL theo mẫu `System/database/User/046_volunteer_sessions_and_account_deletion.sql` (header giải thích, `BEGIN; SET LOCAL lock_timeout = '5s'; … COMMIT;`, khối rollback comment ở cuối), đặt tại `System/database/User/` hoặc nhóm nghiệp vụ tương ứng (`Orders/`, `Product/`, `Charity/`), và chạy `node System/scripts/ci-verify-sql.mjs` trước khi giao.

## 1. Nguyên tắc chung

1. **Idempotent 100%:** `CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`; enum dùng `text + CHECK` (như `charity_needs.status` ở `027`) thay vì `CREATE TYPE` để tránh lỗi chạy lại.
2. **Bảng API-only:** app và web KHÔNG đọc trực tiếp qua Supabase client; mọi bảng mới `ENABLE ROW LEVEL SECURITY` không tạo policy + `REVOKE ALL … FROM anon, authenticated` + `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE … TO service_role` (khớp mẫu `039_live_location.sql` và `046`). Backend dùng `service_role` qua `supabaseAdmin`. `reference_products` cũng vậy: chỉ partner/admin đọc qua `GET /catalog/reference` (xem mục 3), revoke truy cập trực tiếp.
3. **Tiền:** cột `_cents` là VND nguyên, không nhân 100 (quy ước `030_wallet_ledger.sql`).
4. **Tương thích ngược:** chỉ thêm bảng và cột nullable/có default; không đổi tên, không xóa, không đổi kiểu cột hiện có; `orders.store_id NOT NULL` giữ nguyên.
5. **Rollback:** mỗi tệp có khối SQL hoàn tác comment; chỉ chạy tay khi chưa có dữ liệu thật.
6. **Không chạy trên production** `idhpydhlgnxjjtyrgfkj` nếu chủ dự án chưa yêu cầu (CLAUDE.md mục 3); thứ tự: local → Staging → Production.

## 2. Đặc tả 11 migration

### 047_reference_products_and_store_members (Đợt A: A2, A3; mở rộng C6 — Quyết định D5, D7)

Mục đích: catalog tham chiếu 1.000 SKU từ scraper để tự điền khi quét barcode hoặc tìm nhanh theo tên; hợp nhất mô hình chuỗi đa chi nhánh `organizations → stores → store_members` theo `Plan/TASKS.md` (E-1).

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `reference_products.id` | uuid | không | gen_random_uuid() | PK |
| `.barcode` | text | **có** | NULL | Partial UNIQUE `WHERE barcode IS NOT NULL`, CHECK `barcode IS NULL OR barcode ~ '^[0-9]{8,14}$'` (nạp đủ 1.000 dòng CSV kể cả Co.op/MM Mega chưa có mã vạch) |
| `.barcode_raw` | text | có | NULL | Mã PLU/cân ký nội bộ từ CSV |
| `.product_name` | text | không | — | |
| `.variant_name` | text | có | NULL | Phân biệt đơn vị `"Thùng"` vs `"Gói lẻ"` (tránh nhầm giá thùng sang gói lẻ) |
| `.brand`, `.category`, `.package_size`, `.storage_conditions`, `.shelf_life_description` | text | có | — | map từ cột CSV cùng tên |
| `.food_group` | text | có | — | CHECK IN ('cooked','fresh','packaged') |
| `.estimated_weight_kg` | numeric(8,3) | có | — | suy từ `package_size` phục vụ tải trọng chuyến & ESG |
| `.original_price_cents`, `.sale_price_cents` | integer | có | — | CHECK ≥0 |
| `.chain`, `.store_code`, `.source_id` | text | có | — | nguồn: WinMart, Co.op Online, GO! Online, MM Mega Market |
| `.source_batch` | text | không | 'bulk-1000-20261116-v2' | |
| `.image_url` | text | có | — | |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `organizations.id` | uuid | không | gen_random_uuid() | PK |
| `.owner_id` | uuid | không | — | FK `profiles(id)` ON DELETE RESTRICT |
| `.name`, `.tax_code` | text | tên không null | — | |
| `.status` | text | không | 'active' | CHECK IN ('pending','active','suspended') |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `stores.organization_id` | uuid | có | NULL | FK `organizations(id)` ON DELETE SET NULL |
| `store_members.id` | uuid | không | gen_random_uuid() | PK |
| `.store_id` | uuid | không | — | FK `stores(id)` ON DELETE CASCADE |
| `.user_id` | uuid | có | NULL | FK `profiles(id)` ON DELETE CASCADE; UNIQUE (`store_id`, `user_id`) `WHERE user_id IS NOT NULL` |
| `.member_role` | text | không | 'cashier_qr' | CHECK IN ('owner','manager','cashier_qr') |
| `.invite_code_hash` | text | có | NULL | UNIQUE `WHERE invite_code_hash IS NOT NULL` (SHA-256 mã mời nhân viên vào quầy ngay không chờ Admin duyệt lại cửa hàng) |
| `.is_active` | boolean | không | true | |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |

Index: `reference_products(barcode) WHERE barcode IS NOT NULL` (unique), `reference_products(updated_at)` (cho đồng bộ `?since=`), `reference_products USING gin (to_tsvector('simple', product_name))`; `stores(organization_id)`; `store_members(user_id, is_active)`, `store_members(store_id)`.
RLS/grant: các bảng mới RLS bật, REVOKE anon/authenticated, GRANT `service_role`. Middleware cửa hàng kiểm tra chủ sở hữu `stores.owner_id` HOẶC thành viên active trong `store_members` theo `member_role` (`cashier_qr` chỉ quét QR/đơn/lên kệ; `manager`/`owner` xem ví & rút tiền).
Tương thích: thêm bảng/cột mới hoàn toàn, bỏ hẳn `branches`/`user_roles` trùng lặp. ETL CSV → `reference_products` (`System/scripts/`) nạp đủ 1.000 dòng, upsert theo `(source_batch, chain, COALESCE(barcode, product_name, store_code))`.
Rollback: DROP `store_members`, `organizations`, `reference_products`; DROP COLUMN `stores.organization_id`.

### 048_gather_trips (Đợt B: GT-01; dùng bởi GT-02…GT-08, B2, B4 — Quyết định D2, D3)

Mục đích: đơn tổng nhiều cửa hàng, thu **1 lần phí nền tảng `2.000đ`/chuyến**, phân bổ voucher pro-rata, uỷ quyền lấy hộ W3 và chuyến gom.

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `order_groups.id` | uuid | không | gen_random_uuid() | PK |
| `.group_number` | text | không | — | UNIQUE (mã hiển thị & đối soát MoMo gộp, ví dụ `GRP-...`) |
| `.customer_id` | uuid | không | — | FK `profiles(id)` ON DELETE RESTRICT |
| `.buyer_org_id` | uuid | có | NULL | FK `buyer_orgs(id)` ON DELETE SET NULL (khi đặt sỉ / mua trợ giá từ thiện) |
| `.status` | text | không | 'draft' | CHECK IN ('draft','pending_payment','confirmed','partially_fulfilled','completed','cancelled') |
| `.subtotal_cents`, `.discount_cents`, `.platform_fee_cents`, `.total_cents`, `.paid_cents`, `.refunded_cents` | integer | không | 0 | CHECK ≥0, `paid_cents <= total_cents`, `refunded_cents <= paid_cents`; `platform_fee_cents` mặc định `2000` (thu 1 lần cho cả chuyến, `0` nếu đơn trợ giá từ thiện được miễn) |
| `.payment_method` | text | không | 'momo' | CHECK IN ('momo','mio_wallet','bank_transfer','simulated') |
| `.payment_provider`, `.payment_ref` | text | có | — | cùng ngữ nghĩa `orders` (034) |
| `.dropoff_lat`, `.dropoff_lng` | double precision | có | — | CHECK phạm vi (cho phép NULL ở mode `self` tuyến hở) |
| `.dropoff_address` | text | có | — | |
| `.hub_store_id` | uuid | có | — | FK `stores(id)` |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `orders.group_id` | uuid | có | NULL | FK `order_groups(id)` ON DELETE SET NULL |
| `orders.handoff_token_hash` | text | có | NULL | UNIQUE `WHERE handoff_token_hash IS NOT NULL` (SHA-256 64 ký tự cho W3 Nhờ bạn lấy hộ) |
| `orders.handoff_expires_at`, `orders.handoff_used_at` | timestamptz | có | NULL | hết hạn / vô hiệu ngay sau 1 lần quét QR |
| `payment_events.order_group_id` | uuid | có | NULL | FK `order_groups(id)` ON DELETE SET NULL (để `paymentWebhookService` đối soát giao dịch MoMo gộp và đánh dấu `paid` đồng loạt N đơn con) |
| `stores.is_hub` | boolean | không | false | |
| `gather_trips.id` | uuid | không | gen_random_uuid() | PK |
| `.group_id` | uuid | không | — | FK `order_groups(id)` ON DELETE CASCADE |
| `.mode` | text | không | 'self' | CHECK IN ('self','runner','hub','friend') |
| `.runner_kind` | text | có | — | CHECK IN ('customer','volunteer','proxy') |
| `.runner_id`, `.proxy_user_id` | uuid | có | — | không FK cứng (TNV ở `volunteers`, khách ở `profiles`) |
| `.start_lat/lng`, `.end_lat/lng` | double precision | có | — | |
| `.depart_at`, `.eta_end_at` | timestamptz | có | — | |
| `.plan` | jsonb | không | '{}' | RoutePlan của `core/routing/order.ts` (mở rộng hỗ trợ tuyến hở khi `end_lat IS NULL`) |
| `.plan_version`, `.algorithm_version` | integer / text | không | 1 / 'gather-v1' | |
| `.matrix_source` | text | không | 'haversine' | CHECK IN ('haversine','osrm','vietmap','goong') |
| `.status` | text | không | 'planned' | CHECK IN ('planned','en_route','completed','split','cancelled') |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `gather_trip_stops.trip_id` | uuid | không | — | FK `gather_trips(id)` ON DELETE CASCADE |
| `.seq` | smallint | không | — | PK (`trip_id`,`seq`) |
| `.order_id`, `.store_id` | uuid | không | — | FK `orders`, `stores`; UNIQUE (`trip_id`,`order_id`) |
| `.hold_minutes` | smallint | có | NULL | `45` (cooked), `90` (fresh), `NULL` (packaged) |
| `.ready_at`, `.deadline`, `.eta_arrive_at`, `.eta_service_at`, `.picked_at` | timestamptz | có | — | |
| `.status` | text | không | 'awaiting_confirm' | CHECK IN ('awaiting_confirm','ready','picked','skipped','failed') |
| `travel_matrix_cache.from_key`, `.to_key` | text | không | — | PK (`from_key`,`to_key`,`provider`); key lat,lng làm tròn 3 chữ số |
| `.provider` | text | không | — | CHECK IN ('haversine','osrm','vietmap','goong') |
| `.distance_m`, `.duration_s` | integer | không | — | CHECK ≥0 |
| `.fetched_at` | timestamptz | không | now() | |

Index: `orders(group_id) WHERE group_id IS NOT NULL`; `orders(handoff_token_hash) WHERE handoff_token_hash IS NOT NULL`; `order_groups(customer_id, created_at desc)`; `gather_trips(group_id)`, `gather_trips(runner_id, status)`; `gather_trip_stops(order_id)`; `travel_matrix_cache(fetched_at)`.
RLS/grant: 4 bảng mới RLS + REVOKE + GRANT `service_role`.
Tương thích: đơn lẻ cũ `group_id IS NULL`; khi tạo `order_groups` N cửa hàng, `platform_fee_cents = 2000` và `discount_cents` được phân bổ theo tỷ lệ `subtotal_cents` xuống từng đơn con (làm tròn phần dư lớn nhất để `Σ orders.total_cents = order_groups.total_cents`), nhờ đó khi 1 tiệm hủy lẻ, hoàn đúng `child_order.total_cents` về Ví MIO (`escrow -> customer_wallet`).
Rollback: DROP 4 bảng, DROP các cột mới trên `orders`, `payment_events`, `stores`.

### 049_mystery_bags (Đợt B: B1 — Quyết định D6)

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `products.listing_kind` | text | không | 'standard' | CHECK IN ('standard','mystery_bag'); `GET /catalog/products` của Web cũ mặc định lọc `listing_kind = 'standard'` để không lộ túi bí mật lên web live, trong khi `is_active = true` giữ nguyên cho RPC giữ kho `fs_reserve_order_stock` (`041`) |
| `mystery_bags.id` | uuid | không | gen_random_uuid() | PK |
| `.product_id` | uuid | không | — | UNIQUE, FK `products(id)` ON DELETE CASCADE (1 dòng `products` `listing_kind='mystery_bag'` đồng bộ tồn kho duy nhất tại `products.stock_quantity`) |
| `.store_id` | uuid | không | — | FK `stores(id)` CASCADE |
| `.food_group` | text | không | — | CHECK IN ('cooked','fresh','packaged') |
| `.item_count_min` | smallint | không | 2 | CHECK 2–10 |
| `.price_cents`, `.min_original_value_cents` | integer | không | — | CHECK `price_cents * 2 <= min_original_value_cents` (≤½ giá) |
| `.pickup_until` | timestamptz | không | — | = giờ đóng cửa |
| `.auto_donate` | boolean | không | false | Nếu `true`, cron cuối ngày tự chuyển tồn còn lại sang `donations` |
| `.status` | text | không | 'active' | CHECK IN ('active','sold_out','expired','donated') |
| `.donation_id` | uuid | có | — | FK `donations(id)` khi chuyển tặng |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |

Index: `products(store_id, listing_kind, is_active)`; `mystery_bags(store_id, status, pickup_until)`. RLS + REVOKE + GRANT `service_role`. Tương thích: `cart_items` và `order_items` trỏ thẳng `mystery_bags.product_id` mà không cần nhân đôi cột tồn kho. Rollback: DROP bảng `mystery_bags`, DROP COLUMN `products.listing_kind`.

### 050_store_golden_hours (Đợt A: A7)

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `store_golden_hours.store_id` | uuid | không | — | PK, FK `stores` CASCADE |
| `.weekdays` | smallint[] | không | '{0,1,2,3,4,5,6}' | ngày áp dụng trong tuần (0=CN..6=T7) |
| `.minutes_before_close` | smallint | không | 90 | CHECK 30–180 |
| `.extra_discount_pct` | smallint | không | 30 | CHECK 5–70 (thống nhất mặc định 30% với tệp 21 & 40) |
| `.applies_to_labels` | text[] | không | '{red}' | CHECK ⊆ {red,yellow} |
| `.is_enabled` | boolean | không | true | |
| `.updated_at` | timestamptz | không | now() | |
| `products.effective_price_cents` | integer | có | NULL | CHECK NULL hoặc ≤ `price_cents`; `orderService` đọc `CASE WHEN golden_hour_until > now() THEN COALESCE(effective_price_cents, price_cents) ELSE price_cents END` |
| `products.golden_hour_until` | timestamptz | có | NULL | countdown cho app |

Index: `products(golden_hour_until) WHERE golden_hour_until IS NOT NULL`. RLS: `store_golden_hours` REVOKE; `products` giữ policy đọc công khai hiện có. Cron 15' trong `Web/BE/functions/automation-cron.ts` tính từ `stores.opening_schedule` (016). Rollback: DROP bảng, DROP 2 cột.

### 051_group_orders (Đợt C: C1)

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `group_orders.id` | uuid | không | | PK |
| `.host_id` | uuid | không | — | FK `profiles` |
| `.store_id` | uuid | không | — | FK `stores` (đơn nhóm 1 CH ở Nấc 1) |
| `.join_token_hash` | text | không | — | UNIQUE, SHA-256 64 ký tự (mẫu 046) |
| `.closes_at` | timestamptz | không | — | |
| `.status` | text | không | 'open' | CHECK IN ('open','closed','ordered','cancelled') |
| `.order_group_id` | uuid | có | — | FK `order_groups(id)` sau khi chốt |
| `group_order_members.group_order_id`, `.user_id` | uuid | không | — | PK cặp; FK |
| `.items` | jsonb | không | '[]' | [{product_id, quantity}] |
| `.amount_cents`, `.paid_at`, `.payment_ref` | integer / timestamptz / text | có | — | |
| `.status` | text | không | 'joined' | CHECK IN ('joined','paid','removed') |

Index: `group_orders(host_id, status)`, `group_orders(closes_at) WHERE status='open'`. RLS + REVOKE. Rollback: DROP 2 bảng.

### 052_wholesale (Đợt B: B3, GT-14 — Quyết định D4)

**Quyết định kiến trúc đã chốt (D4):** Tách riêng bảng **`wholesale_needs`** ghép trên **`public.products` thương mại có tồn kho thật** (tuyệt đối không dùng nhầm `charity_needs` hay chiếm kho `donations` 0đ của từ thiện). **Cả khách sỉ thương mại (`restaurant/grocery/company`) LẪN Tổ chức từ thiện (`charity`) khi đặt mua gom số lượng lớn đều thanh toán trả tiền qua `order_groups`**, nhưng hưởng hai bậc giá riêng biệt trên `products`:
- Khách sỉ thương mại: áp `COALESCE(wholesale_price_cents, effective_price_cents, price_cents)`.
- Tổ chức từ thiện mua trợ giá: áp **`COALESCE(charity_price_cents, wholesale_price_cents, effective_price_cents, price_cents)`** (rẻ hơn giá sỉ/lẻ một nấc trợ giá xã hội vài ngàn đồng/đơn vị, có thể miễn phí nền tảng `2.000đ`), song song với kênh nhận lô tặng `0đ` (`donations`) cuối ngày sẵn có.

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `products.wholesale_price_cents` | integer | có | NULL | CHECK NULL hoặc (`>= 1` AND `<= price_cents`) |
| `products.charity_price_cents` | integer | có | NULL | CHECK NULL hoặc (`>= 1` AND `<= COALESCE(wholesale_price_cents, price_cents)`) — giá trợ giá cho Tổ chức từ thiện mua trả tiền |
| `buyer_orgs.id` | uuid | không | gen_random_uuid() | PK |
| `.owner_id` | uuid | không | — | FK `profiles(id)` ON DELETE RESTRICT |
| `.charity_id` | uuid | có | NULL | FK `charity_profiles(id)` ON DELETE SET NULL (liên kết sẵn hồ sơ tổ chức từ thiện khi `kind='charity'`) |
| `.kind` | text | không | — | CHECK IN ('charity','restaurant','grocery','company') |
| `.name`, `.tax_code`, `.license_url` | text | tên không null | — | `tax_code` CHECK 10 hoặc 13 số khi có |
| `.verification_status` | text | không | 'pending' | CHECK IN ('pending','verified','rejected') |
| `.lat`, `.lng`, `.address` | double precision / text | có | — | |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `wholesale_needs.id` | uuid | không | gen_random_uuid() | PK |
| `.buyer_org_id` | uuid | không | — | FK `buyer_orgs(id)` ON DELETE CASCADE |
| `.pricing_tier` | text | không | 'wholesale' | CHECK IN ('wholesale','charity_subsidized') (tự suy từ `buyer_orgs.kind`) |
| `.category_codes` | text[] | không | '{}' | mở rộng `matchingCategories.ts` hỗ trợ `produce`, `meat_seafood`, `dairy`, `bakery`, `meal`, `dry_goods` |
| `.quantity` | numeric(10,2) | không | — | CHECK > 0 |
| `.unit` | text | không | 'kg' | CHECK IN ('piece','loaf','box','portion','bottle','bag','kg','liter','carton') (mở rộng `UNIT_CODES` thêm `'carton'`) |
| `.budget_cents` | integer | có | NULL | CHECK > 0; lọc và xếp hạng phương án theo tổng tiền |
| `.needed_by` | timestamptz | không | — | |
| `.dropoff_lat`, `.dropoff_lng`, `.radius_km` | double precision / numeric(4,1) | có | — | |
| `.status` | text | không | 'open' | CHECK IN ('open','proposed','accepted','cancelled','expired') |
| `.accepted_order_group_id` | uuid | có | NULL | FK `order_groups(id)` ON DELETE SET NULL |
| `.created_at`, `.updated_at` | timestamptz | không | now() | |
| `order_guides.id`, `.buyer_org_id`, `.name`, `.lines jsonb`, `.updated_at` | | | | FK `buyer_orgs`; lines `[{product_id\|reference_barcode, quantity}]` |
| `recurring_pickups.id`, `.buyer_org_id`, `.order_guide_id`, `.weekday smallint`, `.window_start time`, `.window_end time`, `.is_active`, `.next_run_at` | | | | weekday CHECK 0–6; job D+1 06:00 |

Index: `buyer_orgs(owner_id)`, `wholesale_needs(buyer_org_id, status)`, `recurring_pickups(next_run_at) WHERE is_active`. RLS + REVOKE + GRANT `service_role`. Ở Đợt B, `accept` tạo `order_groups` với `mode IN ('self','hub')` (hoặc gán TNV nội bộ của Charity); sang Đợt C mới bật thêm `mode = 'runner'`. Rollback: DROP 4 bảng mới, DROP 2 cột giá trên `products`.

### 053_pickup_slots (Đợt B: B5)

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `pickup_slots.id` | uuid | không | gen_random_uuid() | PK |
| `.store_id` | uuid | có | — | FK `stores` |
| `.charity_id` | uuid | có | — | FK `charity_profiles`; CHECK ít nhất 1 trong 2 |
| `.weekday`, `.start_time`, `.end_time` | smallint / time / time | không | — | weekday 0–6; `end_time > start_time` |
| `.recurrence` | text | không | 'weekly' | CHECK IN ('once','weekly') |
| `.date_once` | date | có | — | CHECK NOT NULL khi recurrence='once' |
| `.capacity` | smallint | không | 1 | CHECK 1–10 |
| `.bonus_multiplier` | numeric(3,1) | không | 1.0 | CHECK 1.0–3.0; x2 khi ế trước 2 h |
| `.is_active` | boolean | không | true | |
| `slot_claims.id`, `.slot_id`, `.volunteer_id`, `.occurs_on date`, `.repeat_weekly boolean`, `.status`, `.claimed_at`, `.released_at` | | | | Partial UNIQUE (`slot_id`, `volunteer_id`, `occurs_on`) `WHERE status IN ('claimed','done')` (để khi TNV nhả ca `status='released'`, TNV khác nhận lại bình thường không bị khoá chết slot); FK `volunteers` |

Index: `pickup_slots(store_id)`, `pickup_slots(charity_id)`, `slot_claims(slot_id, occurs_on) WHERE status IN ('claimed','done')`, `slot_claims(volunteer_id, occurs_on)`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP 2 bảng.

### 054_streaks_challenges (Đợt B: B6)

Sửa bẫy khóa ngoại: Tình nguyện viên nằm ở `public.volunteers` và cố ý không có dòng trong `public.profiles` (`039_live_location.sql`). Vì vậy mọi bảng gắn bó dùng cặp `(user_id, volunteer_id)` giống hệt `mobile_push_tokens` (`045`).

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `streaks.id` | uuid | không | gen_random_uuid() | PK |
| `.user_id` | uuid | có | NULL | FK `profiles(id)` ON DELETE CASCADE; UNIQUE `WHERE user_id IS NOT NULL` |
| `.volunteer_id` | uuid | có | NULL | FK `volunteers(id)` ON DELETE CASCADE; UNIQUE `WHERE volunteer_id IS NOT NULL`; CHECK `(user_id IS NOT NULL) <> (volunteer_id IS NOT NULL)` |
| `.current_days`, `.best_days` | integer | không | 0 | CHECK ≥0 |
| `.freeze_left` | smallint | không | 1 | CHECK 0–3 (tấm chắn giữ chuỗi hàng tháng theo tệp 21) |
| `.last_action_on` | date | có | — | cập nhật idempotent theo ngày (Asia/Ho_Chi_Minh) |
| `challenges.id`, `.code text UNIQUE`, `.title`, `.rule jsonb`, `.starts_at`, `.ends_at`, `.reward_badge_code` | | | | `ends_at > starts_at` |
| `actor_badges.id`, `.user_id`, `.volunteer_id`, `.badge_code`, `.earned_at` | | | | CHECK đúng 1 trong 2 chủ thể; partial UNIQUE theo `(user_id, badge_code)` và `(volunteer_id, badge_code)` |
| `actor_challenge_progress.id`, `.user_id`, `.volunteer_id`, `.challenge_id`, `.progress integer`, `.completed_at` | | | | CHECK đúng 1 trong 2 chủ thể; partial UNIQUE theo cặp |
| `trust_gardens.user_id` | uuid | không | — | PK; FK `profiles(id)` ON DELETE CASCADE (phục vụ **Vườn cây Uy tín** trong Hộ Chiếu Xanh MIO) |
| `.tree_stage` | smallint | không | 1 | CHECK 1–4 (*1: Hạt mầm, 2: Cây non, 3: Cây trưởng thành, 4: Cây cổ thụ*) |
| `.water_drops`, `.lifetime_drops` | integer | không | 0 | CHECK ≥0; cộng khi hoàn tất đơn đúng giờ & từ kg CO₂e cứu được |
| `.last_watered_on` | date | có | NULL | giới hạn thu hoạch thưởng hàng ngày theo múi giờ VN |
| `referral_codes.user_id`, `.code text UNIQUE`, `.redeemed_count integer` | | | | Mã mời bạn bè `MIO-XXXX` (mục 37 danh sách 56 tính năng) |

Index: theo `user_id`, `volunteer_id` và `referral_codes(code)`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP 6 bảng.

### 055_notification_prefs (Đợt A: A7)

Hiện cài đặt push nằm trong `profiles.metadata.notification_prefs` (`Web/BE/src/services/notificationPrefs.ts`). Migration này **không di dời** dữ liệu cũ; chỉ thêm bảng cho nhóm mới cần bán kính quanh điểm lưu opt-in.

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `notification_prefs.user_id` | uuid | không | — | PK; FK `profiles` CASCADE |
| `.closing_push_enabled` | boolean | không | false | opt-in rõ (Nghị định 13/2023) |
| `.home_lat`, `.home_lng` | double precision | có | — | chỉ lưu khi người dùng bật; làm tròn 3 chữ số lẻ (~110 m) |
| `.radius_km` | numeric(3,1) | không | 1.5 | CHECK 0.5–3.0 |
| `.quiet_from`, `.quiet_to` | time | có | — | |
| `.last_closing_push_at` | timestamptz | có | — | job bảo đảm ≤1/ngày |
| `.locale` | text | không | 'vi' | CHECK IN ('vi','en') |

Index: `notification_prefs(closing_push_enabled) WHERE closing_push_enabled`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP bảng.

### 056_customer_wallet (Đợt A: A6; mở rộng C5 — Quyết định D2)

**Quyết định kiến trúc đã chốt (D2):** Hợp nhất Ví MIO của người mua vào **cùng hệ thống sổ cái kép `public.wallets` + `public.ledger_entries` + `fs_post_ledger` (`030`/`041`)** thay vì đẻ thêm bảng rời `customer_wallet_ledger`. Nhờ đó mọi đồng tiền hoàn/chi đều cân bằng kế toán kép 100%, dễ trace bug và 0% nguy cơ hoàn tiền 2 lần.

| Hạng mục SQL | Thay đổi | Ràng buộc & Quy tắc vận hành |
|---|---|---|
| `public.payment_method` (enum `001`) | `ALTER TYPE ... ADD VALUE IF NOT EXISTS 'mio_wallet'`, `'bank_transfer'` (tách ngoài block sử dụng theo quy tắc PG) | Cho phép đơn hàng / đơn tổng trả 100% hoặc kết hợp bằng Ví MIO (`orders.wallet_used_cents integer NOT NULL DEFAULT 0 CHECK >= 0`) |
| `public.wallets` (`030`) | Nới `CHECK (owner_type IN ('system','store','customer'))`; thêm `UNIQUE (owner_type, owner_id)` cho `'customer'` (`owner_id = profiles.id`), `CHECK (balance_cents >= 0)` | Mọi giao dịch chi ví khóa dòng `wallets` bằng `SELECT ... FOR UPDATE` trong `fs_post_ledger`, chống tuyệt đối race condition chi âm ví |
| Luồng hoàn tiền về Ví MIO | Bút toán kép `escrow -> customer_wallet(customer_id)` với `idempotency_key = 'refund:' \|\| order_id` | Khi hoàn vào Ví MIO thì **KHÔNG gọi `refundViaProvider()` ra MoMo** (tránh hoàn 2 lần); nếu khách yêu cầu rút/hoàn về MoMo mới ghi `customer_wallet -> external` kèm lệnh cổng thanh toán |

Index: `wallets(owner_type, owner_id)`, `ledger_entries(wallet_id, created_at desc)`. RLS + REVOKE giữ nguyên của `030`. Rollback: thu hồi cột `orders.wallet_used_cents` (khi chưa phát sinh giao dịch ví khách).

### 057_trip_metrics (Đợt B: GT-08; Đợt C: GT-12)

Khôi phục đầy đủ 14 cột của tệp `30-CHUYEN-GOM-THUAT-TOAN.md` để tính chính xác cả 9 KPI:

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `trip_metrics.trip_id` | uuid | không | — | PK; FK `gather_trips` CASCADE |
| `.group_id` | uuid | không | — | FK `order_groups` CASCADE |
| `.mode` | text | không | 'self' | CHECK IN ('self','runner','hub','friend') |
| `.stops_n`, `.orders_n`, `.cancelled_stops`, `.replans`, `.matrix_calls` | smallint | không | 0 | CHECK ≥0 (`orders_n` và `replans` bắt buộc cho KPI #1 & #9) |
| `.planned_km`, `.actual_km` | numeric(6,2) | có | — | |
| `.planned_elapsed_s`, `.actual_elapsed_s`, `.eta_error_s_p50`, `.cooked_hold_s_max` | integer | có | — | gồm cả thời gian chờ mở quầy (`waitS`); `cooked_hold_s_max <= 2700` (45') |
| `.feasible_at_plan`, `.was_split` | boolean | không | true / false | |
| `.created_at` | timestamptz | không | now() | |
| `trip_batches.id`, `.runner_id`, `.window_start`, `.window_end`, `.trip_ids uuid[]`, `.split_plan jsonb`, `.status`, `.created_at` | | | | status CHECK IN ('proposed','assigned','done','cancelled'); CHECK `cardinality(trip_ids) <= 50` (đủ cho VROOM `>10` ở GT-13) |

Index: `trip_metrics(created_at)`, `trip_metrics(group_id)`, `trip_batches(runner_id, window_start)`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP 2 bảng.

### 058_stock_reservations_and_pos_sync (Đợt A: A8; Đợt C: C7)

Mục đích: (1) **Giữ hàng có thời hạn 10 phút (`stock_reservations`)** khi khách vào bước xác nhận thanh toán để không bị tranh mất túi hiếm; (2) **Đồng bộ tồn kho định kỳ 15 phút (`pos_sync_configs`, `pos_sync_runs`)** cho chuỗi siêu thị.

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `stock_reservations.id` | uuid | không | gen_random_uuid() | PK |
| `.user_id` | uuid | không | — | FK `profiles(id)` ON DELETE CASCADE |
| `.product_id` | uuid | không | — | FK `products(id)` ON DELETE CASCADE |
| `.quantity` | integer | không | 1 | CHECK > 0 |
| `.status` | text | không | 'active' | CHECK IN ('active','consumed','released','expired') |
| `.expires_at` | timestamptz | không | `now() + interval '10 minutes'` | TTL tối đa 10 phút |
| `.created_at` | timestamptz | không | now() | |
| `pos_sync_configs.store_id` | uuid | không | — | PK; FK `stores(id)` ON DELETE CASCADE |
| `.mode` | text | không | 'webhook' | CHECK IN ('webhook','pull_rest','csv_feed') |
| `.endpoint_url`, `.hmac_secret_encrypted` | text | có | NULL | Mã hóa AES-256-GCM bằng cơ chế của `payoutCrypto.ts` |
| `.interval_minutes` | smallint | không | 15 | CHECK IN (15, 30, 60) |
| `.is_enabled` | boolean | không | false | |
| `.last_synced_at` | timestamptz | có | NULL | |
| `pos_sync_runs.id`, `.store_id`, `.status`, `.items_processed`, `.items_failed`, `.error_summary`, `.started_at`, `.finished_at` | | | | Nhật ký đồng bộ đối soát lỗi SKU |

Index: `stock_reservations(product_id, status, expires_at) WHERE status='active'`, `stock_reservations(user_id, status)`; `pos_sync_runs(store_id, started_at desc)`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP 3 bảng.

### 059_donation_receipts_and_esg_certificates (Đợt B: B8; Đợt C: C8)

Mục đích: chuẩn hóa **Biên nhận quyên tặng điện tử**, **Chứng nhận Tác động ESG chuẩn GRI** có mã băm kiểm chứng công khai và nhật ký kiểm soát an toàn/ngân sách cho **Trợ lý AI**.

| Bảng.cột | Kiểu | Null | Default | Ràng buộc |
|---|---|---|---|---|
| `donation_receipts.id` | uuid | không | gen_random_uuid() | PK |
| `.donation_id` | uuid | không | — | UNIQUE; FK `donations(id)` ON DELETE RESTRICT |
| `.receipt_number` | text | không | — | UNIQUE (ví dụ `RCP-2026-...`) |
| `.store_id`, `.charity_id` | uuid | không | — | FK `stores`, `charity_profiles` |
| `.confirmed_weight_kg` | numeric(8,2) | không | — | CHECK > 0 |
| `.proof_image_urls` | text[] | không | '{}' | URL ảnh bàn giao trong bucket bảo mật |
| `.verification_hash` | text | không | — | SHA-256 của payload bàn giao |
| `.issued_at` | timestamptz | không | now() | |
| `esg_certificates.id` | uuid | không | gen_random_uuid() | PK |
| `.certificate_code` | text | không | — | UNIQUE (mã tra cứu QR công khai) |
| `.owner_type` | text | không | — | CHECK IN ('organization','store','charity') |
| `.owner_id` | uuid | không | — | UUID chủ thể |
| `.period_start`, `.period_end` | date | không | — | `period_end >= period_start` |
| `.food_kg_saved`, `.co2_kg_saved` | numeric(10,2) | không | 0 | Tổng hợp từ cả kênh bán cận hạn/trợ giá & kênh quyên tặng 0đ |
| `.meals_equivalent`, `.subsidized_orders_count`, `.donations_count` | integer | không | 0 | |
| `.sha256_digest` | text | không | — | Chống làm giả số liệu khi xuất PDF |
| `.created_at` | timestamptz | không | now() | |
| `ai_assistant_logs.id`, `.actor_type`, `.actor_id`, `.surface`, `.latency_ms`, `.suggested_product_ids uuid[]`, `.fallback_used boolean`, `.created_at` | | | | Không lưu PII nhạy cảm; dùng đo tỷ lệ chuyển đổi & ngân sách token AI |

Index: `donation_receipts(store_id, issued_at desc)`, `donation_receipts(charity_id, issued_at desc)`; `esg_certificates(owner_type, owner_id, period_end desc)`; `ai_assistant_logs(created_at)`. RLS + REVOKE + GRANT `service_role`. Rollback: DROP 3 bảng.

## 3. Bảng API mới

Quy ước chung (đọc từ `Web/BE/src/routes/index.ts`): router mount tại `/api/v1/<prefix>`; prefix cần đăng nhập gắn `authMiddleware` ở `index.ts`, rồi từng route gắn `requireRoles(...)` + `validateRequest({params, query, body})` + (tùy chọn) `idempotency("<METHOD> <path>")` đặt sau validate, trước controller, + `asyncHandler`. Rate limit toàn cục `apiRateLimiter` (`Web/BE/src/middlewares/rateLimiter.ts`); route nhạy cảm thêm giới hạn riêng nêu ở cột cuối. Response bọc `{success:true, data}` (`sendSuccess`). Prefix mới cần thêm vào `index.ts`: `/trips`, `/wholesale`, `/slots`, `/group-orders`, `/wallet`, `/engagement`.

| Method & path | Role / middleware | Request chính | Response chính | Idem-Key | Rate limit | Task |
|---|---|---|---|---|---|---|
| `POST /orders/groups` | `authMiddleware` → `requireRoles("customer","charity")` | `items[{product_id, quantity}]`, `payment_method` (`momo`\|`mio_wallet`), `use_wallet_cents?`, `mode` (`self`\|`friend`\|`hub` ở Đợt B; thêm `runner` ở Đợt C), `dropoff{lat,lng,address}?`, `hub_store_id?`, `voucher_code?` | `order_group{id,group_number,status,total_cents,platform_fee_cents}`, `orders[]`, `payment{pay_url,deeplink}` | Có (`POST /orders/groups`) | 10/phút/người | GT-02 |
| `GET /orders/groups/:id` | customer/charity (chủ) \| partner (chỉ đơn con của mình) \| admin | `params.id` uuid | group + orders + `trip{id,status,plan_version}` | — | mặc định | GT-02, B2 |
| `POST /orders/groups/:id/plan` | customer/charity (chủ) \| admin | `start{lat,lng}?`, `objective` duration\|distance | `trip{id,plan,eta_end_at,stops[{seq,order_id,eta_arrive_at,hold_minutes,status}]}`, `directions_url` | Không | 6/phút/người | GT-03 |
| `GET /trips/:id/track` | `tripTrackViewerAuth` (chủ đơn, partner có stop, charity điều phối, TNV được gán, admin) | `params.id` | `status`, `stops[]` với `eta_arrive_at`; `runner_position` chỉ trả khi chuyến đang `en_route` | — | 4/phút/người | B2, GT-05, GT-15 |
| `GET /catalog/nearby-addons` | công khai + `optionalAuthMiddleware` | `store_id`, `lat`, `lng`, `limit≤3` | `[{store, extra_min, urgent_items, score}]` | — | 30/phút/IP | GT-04 |
| `GET /catalog/reference` | `authMiddleware` + `requireStoreStaffOrRoles("partner","admin")` | `barcode?` (8–14 số) \| `q?` (tìm tên) \| `since?` (ISO đồng bộ SQLite) | `items[]` hoặc `reference_product{…}` | — | 120/phút/người | A3 |
| `POST /partner/products/suggest-from-image` | partner / `store_members` | `image_path` (từ `/partner/product-images/upload-url`) | `suggestion{name,food_group,price_cents,expires_at_options[3],confidence}` | Không | 20/giờ/cửa hàng | A4 |
| `POST /orders/:id/handoff-link` | chủ đơn | `expires_in_minutes≤1440` | `url`, `expires_at` (token băm SHA-256 lưu `orders.handoff_token_hash`, trả 1 lần) | Không | 5/giờ/đơn | B4 |
| `GET /orders/handoff/:token` | **public** (không auth), chống dò: 404 đồng nhất | `params.token` | `order{order_number,store,pickup_window,qr_code}` hiệu lực tới khi quét QR bàn giao | — | 10/phút/IP + `authRateLimiter` | B4 |
| `POST /wholesale/needs` | customer có `buyer_orgs` \| charity \| admin | `buyer_org_id`, `category_codes[]`, `quantity`, `unit`, `needed_by`, `budget_cents?`, `area{lat,lng,radius_km}?` | `need{id,pricing_tier,status}` | Có | 20/giờ/org | B3 |
| `GET /wholesale/needs` | như trên | `status?`, phân trang | `items[need]` | — | mặc định | B3 |
| `GET /wholesale/needs/:id/proposals` | như trên | `params.id` | ≤3 `plans[{sites[],total_qty,pricing_tier,total_cents,km,eta_min}]` ghép trên `public.products` | — | 12/phút | B3 |
| `POST /wholesale/needs/:id/accept` | như trên | `plan_index`, `mode` (`self`\|`hub` ở Đợt B; `runner` ở Đợt C), `payment_method` | `order_group{id}` + `trip{id}` + `payment` | Có | 5/phút | B3, GT-14 |
| `GET /slots` | `volunteerAuth` \| charity \| partner | `date`, `lat,lng?`, `radius_km≤10` | `[slot{id,store\|charity,window,capacity,bonus_multiplier,claimed}]` | — | mặc định | B5 |
| `POST /slots` | partner \| charity | `weekday`, `start_time`, `end_time`, `recurrence`, `capacity?`, `date_once?` | `slot` | Không | 30/ngày | B5 |
| `POST /slots/:id/claim` | `volunteerAuth` | `occurs_on`, `repeat_weekly` bool | `claim{id,status}`; 409 nếu vượt `capacity` | Có (mở rộng `idempotency.ts` đọc `res.locals.volunteerId`) | 10/phút | B5 |
| `POST /group-orders` | customer | `store_id`, `closes_at` ≤24 h | `group_order{id, join_url}` | Có | 5/giờ | C1 |
| `POST /group-orders/:id/join` | customer | `token`, `items[]` | `member{status}` | Có | 20/phút | C1 |
| `POST /group-orders/:id/pay` | customer thành viên | `payment_method` | `payment{momo_url}` | Có | 10/phút | C1 |
| `POST /group-orders/:id/close` | customer chủ nhóm \| cron | — | `order_group{id}` | Có | 5/phút | C1 |
| `GET /wallet/me` | customer \| charity | — | `balance_cents`, `entries[≤50]` (đọc từ `wallets` + `ledger_entries` `owner_type='customer'`) | — | mặc định | A6, C5 |
| `GET /engagement/streak` | customer \| `volunteerAuth` | — | `current_days`, `best_days`, `freeze_left`, `badges[]`, `active_challenges[]` | — | mặc định | B6 |
| `POST /partner/mystery-bags` | partner / `store_members` | `food_group`, `item_count_min`, `price_cents`, `min_original_value_cents`, `quantity`, `pickup_until`, `auto_donate?` | `mystery_bag` | Có | 60/ngày/cửa hàng | B1 |
| `PATCH /partner/golden-hours` | partner / `store_members` (`owner`/`manager`) | `weekdays[]`, `minutes_before_close`, `extra_discount_pct`, `applies_to_labels[]`, `is_enabled` | `store_golden_hours` | Không | 30/ngày | A7 |
| `POST /cart/reservations` | customer \| charity | `items[{product_id, quantity}]` | `reservation{id, expires_at, items[]}` (giữ chỗ nguyên tử 10 phút) | Có | 15/phút/người | A8 |
| `DELETE /cart/reservations/:id` | customer \| charity (chủ) | `params.id` | `{released: true}` | Không | mặc định | A8 |
| `GET /engagement/garden` | customer | — | `tree_stage`, `water_drops`, `trust_points`, `available_rewards[]` | — | mặc định | B6/B9 |
| `POST /engagement/garden/water` | customer | — | `tree_stage`, `water_drops`, `unlocked_voucher?` | Có | 10/phút | B6/B9 |
| `POST /ai/buyer-assistant` | `optionalAuthMiddleware` | `prompt` (≤300 ký tự), `budget_cents?`, `lat?`, `lng?` | `combo{items[], route_stops[], total_cents, savings_cents}` (100% lọc `stock_quantity > 0`) | Không | 15/giờ/người-IP | B8 |
| `POST /ai/ops-assistant` | partner / `store_members` \| charity | `prompt`, `store_id?` | `answer`, `recommended_actions[]` | Không | 20/giờ/người | B8 |
| `GET\|PUT /partner/pos-sync/config` | partner (`owner`/`manager`) | `mode`, `endpoint_url?`, `interval_minutes`, `is_enabled` | `pos_sync_config` (che secret) | Không | 20/giờ | C7 |
| `POST /webhooks/pos-inventory` | HMAC-SHA256 signature (`X-Mio-Pos-Signature`) | `store_id`, `items[{barcode\|external_sku, quantity, expires_at, price_cents?}]` | `sync_run{id, items_processed}` | Có | 60/giờ/store | C7 |
| `POST\|GET /donations/:id/receipt` | partner \| charity \| admin | `params.id` | `receipt{receipt_number, confirmed_weight_kg, verification_hash}` | Có (POST) | mặc định | C8 |
| `POST /esg/certificates/generate` | partner (`owner`/`manager`) \| charity \| admin | `owner_type`, `owner_id`, `period_start`, `period_end` | `certificate{certificate_code, food_kg_saved, co2_kg_saved, sha256_digest, verify_url}` | Có | 10/ngày | C8 |

Ghi chú middleware bắt buộc cập nhật ở Đợt A–B:
1. `idempotency.ts`: đọc `const ownerId = req.user?.id ?? req.profile?.id ?? (res.locals.volunteerId as string | undefined)` để hoạt động với cả TNV (`POST /slots/:id/claim`).
2. `pushAuth.ts` & `notificationService.ts`: mở `mobileDeviceActor` cho `"charity"` và thêm nhánh gửi FCM khi có lô quyên góp mới / cập nhật chuyến TNV.
3. `tripTrackViewerAuth`: tách riêng khỏi `locationActor` (vốn chỉ dùng cho người gửi GPS) để chủ đơn, cửa hàng có chặng dừng, charity và admin đều xem được tiến độ chuyến gom hợp lệ.

## 4. OpenAPI tự sinh và feature flag

1. **OpenAPI:** `System/scripts/gen-openapi.mjs` import schema Zod từ `dist/` (ví dụ `createOrderBodySchema`, `createWithdrawalBodySchema`) và dùng `z.toJSONSchema(schema, {target:"draft-2020-12", io:"input"})` để sinh `System/api-contract/openapi.json`; chạy `npx tsc` rồi `node System/scripts/gen-openapi.mjs` (`--check` trong CI). Mọi API mới phải (a) export body/query schema từ tệp route hoặc `schemas/*.ts`, (b) đăng ký path trong `gen-openapi.mjs` với `idemParam` + `idemResponses` nếu có Idempotency-Key, (c) qua test `System/tests/unit/wave7-openapi.test.mjs`.
2. **Feature flag (tên chuẩn hóa duy nhất toàn dự án):** `app_variant_partner`, `scan_autofill`, `photo_deal_ai`, `golden_hour`, `closing_push`, `mystery_bag`, `gather_trips`, `nearby_addons`, `wholesale_mode`, `handoff_link`, `pickup_slots`, `streaks`, `group_orders`, `live_activity`, `native_map`, `runner_mode`, `wallet_topup`, `multi_branch`. Giá trị đọc từ env `FEATURE_<TÊN>=true` ở Nấc 1 và `app_settings` ở Nấc 2.
3. **Thứ tự triển khai một API:** SQL (Staging) → service + schema Zod → route + middleware → gen-openapi → unit/integration (`System/tests/unit/wave6-http-integration.test.mjs` làm mẫu) → app client → flag tắt trên production → bật sau QA.

## 5. Tổng hợp quyết định thiết kế đã chốt (D1–D9, ngày 2026-12-01)

| Mã | Quyết định đã chốt | Thay thế cho giả định cũ nào |
|---|---|---|
| **D1** | 2 app `vn.mio.foodsave` (`mio://`) và `vn.mio.partner` (`miopartner://`), khóa `extra.appVariant` | Xóa xung đột với `vn.mio.app` và `vn.mio.foodsave.partner` |
| **D2** | Ví MIO nằm chung trong `public.wallets` (`owner_type='customer'`) + `fs_post_ledger` | Bỏ bảng rời `customer_wallet_ledger` dễ gây hoàn tiền 2 lần |
| **D3** | Thu **1 lần phí nền tảng `2.000đ`** trên `order_groups`, phân bổ pro-rata xuống đơn con | Tránh nhân `N × 2.000đ` khi gom nhiều tiệm |
| **D4** | Bảng riêng `wholesale_needs` ghép trên `public.products`; Tổ chức từ thiện mua số lượng lớn cũng trả tiền với bậc giá trợ giá `charity_price_cents` rẻ hơn vài ngàn đồng | Bỏ phương án gộp nhầm vào `charity_needs` / `donations` 0đ |
| **D5** | `reference_products.barcode` nullable + giữ `variant_name`, nạp đủ 1.000 dòng CSV | Giải quyết việc Co.op & MM Mega có 0% barcode trong CSV hiện tại |
| **D6** | Thêm `products.listing_kind = 'standard' \| 'mystery_bag'` | Bỏ "product ẩn `is_active=false`" vốn bị RPC `041` chặn đặt hàng |
| **D7** | Hợp nhất về `organizations → stores → store_members (owner / manager / cashier_qr)` | Bỏ `branches + user_roles` trùng lặp với `Plan/TASKS.md` E-1 |
| **D8** | Bản đồ mặc định `openfreemap` (`tiles.openfreemap.org` free 100%, 0 API key) + Haversine/VietMap Matrix + Google/Apple Maps 1 chạm | Miễn phí, không lỗi hết hạn key, vẫn cấm `tile.openstreetmap.org` |
| **D9** | Ổn định trên Expo SDK 52 / nâng có kiểm soát SDK 54 LTS | Không ép nhảy thẳng React 19 / SDK 55 gây rủi ro vỡ thư viện native |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `System/database/User/046_volunteer_sessions_and_account_deletion.sql` | Mẫu idempotent, lock_timeout, RLS+REVOKE, rollback |
| `System/database/User/001_foodsave_schema.sql` | Cột gốc `stores`, `products`, `cart_items`, `orders`, `order_items` |
| `System/database/User/020_order_receiver.sql` | Cột receiver tái dùng cho handoff |
| `System/database/Charity/027_charity_needs_matching.sql` | `charity_needs` + `reserve_donations_for_need` mở rộng cho khách sỉ |
| `System/database/Orders/030_wallet_ledger.sql` | Quy ước tiền VND, idempotency_key sổ cái |
| `System/database/Orders/041_atomic_order_ledger_rpcs.sql` | RPC đơn/ledger không đổi khi thêm `group_id` |
| `System/database/User/007_store_geo_nearby_deals.sql` | Index geo (không có RPC); nearby-addons dùng bounding box `catalogService.ts`, cân nhắc thêm RPC vào 048 |
| `System/database/Product/016_product_labels_pricing.sql` | `opening_schedule` cho Giờ vàng |
| `System/database/Product/026_ai_agent.sql` | Bảng `app_settings` (tham số detour/buffer) |
| `System/database/User/039_live_location.sql` | `live_locations` cho track runner |
| `System/scripts/ci-verify-sql.mjs`, `System/scripts/gen-openapi.mjs` | CI SQL, sinh OpenAPI |
| `System/api-contract/openapi.json` | Hợp đồng sinh tự động |
| `Web/BE/src/routes/index.ts`, `orderRoutes.ts`, `catalogRoutes.ts`, `partnerRoutes.ts`, `matchingRoutes.ts` | Cách mount và pattern route |
| `Web/BE/src/middlewares/authMiddleware.ts`, `volunteerAuth.ts`, `locationAuth.ts`, `idempotency.ts`, `rateLimiter.ts`, `validateRequest.ts` | Middleware tái dùng |
| `Web/BE/src/schemas/orderSchemas.ts` | Mẫu schema Zod `.strict()` |
| `Web/BE/src/services/appConfigService.ts` | `feature_flags` |
| `Web/BE/src/services/notificationPrefs.ts` | Cài đặt push hiện có (không di dời) |
| `Web/BE/src/services/ledgerService.ts`, `momoPaymentService.ts`, `orderService.ts`, `matchingService.ts`, `volunteerService.ts`, `locationService.ts` | Service được API mới gọi |
| `Web/BE/src/core/routing/order.ts`, `Web/BE/src/core/matching/propose.ts` | Engine tuyến, ghép đơn |
| `Web/BE/functions/automation-cron.ts` | Cron Giờ vàng, túi ế, D+1, batching |
| `App/src/services/appConfigClient.ts`, `App/src/context/AppConfigContext.tsx` | App đọc flag |
| `System/tests/unit/wave7-openapi.test.mjs`, `wave6-http-integration.test.mjs`, `wave7-idempotency.test.mjs` | Mẫu test API |

## Nguồn tham khảo

Tệp này không dùng URL ngoài; căn cứ là Brief v1 mục 4.1, 4.6, 6 và mã nguồn liệt kê ở trên. Tham chiếu VietMap/Goong (Matrix API) và Nghị định 13/2023 xem tệp `30-CHUYEN-GOM-THUAT-TOAN.md` và `50-KY-THUAT-VA-HA-TANG.md`.
