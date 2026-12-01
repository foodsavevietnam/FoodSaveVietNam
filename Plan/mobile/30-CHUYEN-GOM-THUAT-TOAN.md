# 30 · Chuyến gom nhiều cửa hàng — mô hình dữ liệu, thuật toán, bản đồ, KPI

> Phiên bản: 1.1 · Ngày: 2026-12-01 · Trạng thái: Đã đồng bộ Quyết định D2, D3, D4, D8 · Thuộc bộ: Plan/mobile/

Tệp này là đặc tả kỹ thuật của tính năng "Chuyến gom": một giỏ hàng từ nhiều cửa hàng, một lần thanh toán, một tuyến đi tối ưu (khách tự đi, nhờ bạn, TNV gom hoặc gom về hub). Mọi công thức đều bám vào engine tuyến/ghép đơn đã có trong `Web/BE/src/core/`, chỉ bọc thêm lớp dữ liệu và lớp hiển thị. Số dòng mã trích trong tệp lấy từ lần đọc ngày 2026-12-01 trên nhánh `refactor/clean-workspace`.

## 1. Bài toán và mục tiêu

Hiện tại MIO ràng buộc 1 đơn = 1 cửa hàng (`Web/BE/src/services/orderService.ts:176-179` ném lỗi "A single order can only contain products from one store") và khách chỉ tự đến lấy. Khách muốn cứu 3 món Đỏ ở 3 tiệm cách nhau 700 m phải đặt 3 đơn, trả 3 lần MoMo, mở 3 mã QR, tự nghĩ nên đi tiệm nào trước để không trễ hạn tiệm nào. Chuyến gom giải bài toán đó: gom N đơn con vào 1 đơn tổng, dựng 1 tuyến đi có giờ tới từng điểm, có cảnh báo trễ và có phương án khi 1 cửa hàng hủy. Với từ thiện/khách sỉ, cùng bài toán ở quy mô lớn hơn: 1 TNV đi 5–7 điểm, hoặc 2 TNV chia 10 điểm.

Hàm mục tiêu là **khóa so sánh từ điển** (so phần tử đầu, bằng nhau mới so phần tử sau):

`[khả thi, phút trễ, vi phạm chuỗi lạnh, tổng thời gian, km]`

Lý do thứ tự này:

1. **Khả thi** (không điểm nào bắt đầu lấy sau hạn hiệu lực) đứng đầu vì một tuyến nhanh nhưng tới tiệm đã đóng cửa thì vô nghĩa; đây cũng là phần tử đầu của `rankKey` hiện có (`Web/BE/src/core/routing/order.ts:239`).
2. **Phút trễ** chỉ dùng khi mọi thứ tự đều trễ: trả thứ tự trễ ít nhất với `feasible=false` để UI cảnh báo (`order.ts:15`), thay vì trả rỗng.
3. **Vi phạm chuỗi lạnh** (số phút hàng cooked/fresh nằm trên xe quá ngưỡng giữ) đứng trước thời gian vì an toàn thực phẩm là trách nhiệm pháp lý khi MIO là bên vận chuyển (mục 10); Nấc 1 chưa có phần tử này trong `rankKey`, xử lý bằng quy tắc "cooked đi cuối" (mục 4, bước 2).
4. **Tổng thời gian** (`elapsedS`, gồm chờ) trước **km** vì với xe máy nội thành chi phí thật của khách và TNV là thời gian, không phải xăng; đây là objective `duration` của engine (`order.ts:243-245`).
5. Batching 2 TNV thêm `makespan` (tuyến dài hơn) rồi `imbalance` để không dồn hết việc cho một người (`split.ts:49-55`).

## 2. Học từ nền tảng lớn

| Nền tảng · cơ chế | Điều MIO áp dụng | Điều MIO làm khác | Nguồn |
|---|---|---|---|
| **GrabMore**: chọn quán chính → gợi ý quán gần → cùng checkout, 1 tài xế lấy cả 2; không được thì tự tách 2 chuyến, không phụ phí | Gợi ý "ghé thêm" ngay trong giỏ theo detour; tự tách chuyến khi tuyến bất khả thi (`trip.status=split`) | Người đi thường là chính khách (mode `self`), không có tài xế; gợi ý ưu tiên lô Đỏ/Vàng sắp hết hạn thay vì món bán chạy | https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/ |
| **GrabFood for One**: khách chấp nhận giao chậm hơn để hệ thống ghép tuyến | Chế độ `runner` giao trong khung 2 h thay vì "ngay", để batching gom được nhiều điểm | Không giảm phí (TNV không thu phí) mà đổi lấy việc hàng được cứu; khung giờ gắn với giờ đóng cửa cửa hàng | https://grab.com/sg/inside-grab/stories/grabx-grabfood-for-one |
| **DoorDash DoubleDash**: thêm 1 cửa hàng gần trong 15–20 phút sau checkout; ưu tiên 1 Dasher, tách 2 nếu ảnh hưởng độ tươi | Cho thêm cửa hàng vào `order_groups` khi còn `draft`/`pending_payment`; độ tươi (cooked ≤45') là tiêu chí tách | Không cho thêm sau khi đã trả tiền (MoMo gộp 1 lần, tránh hoàn tiền phức tạp); thay vào đó tạo đơn tổng mới | https://about.doordash.com/en-us/news/introducing-doubledash-a-new-way-to-shop-multiple-stores-in-one-order ; https://help.doordash.com/en-ca/consumers/article/doubledash |
| **Instacart multi-store add-ons & queued batches**: shopper nhận batch kế tiếp khi đang làm batch hiện tại; batch gán theo khoảng cách | Hàng đợi `trip_batches` cho TNV; ưu tiên TNV gần cụm geohash | TNV là tình nguyện, không có thu nhập theo batch → fairness bằng `trips_today` và cap 4 chuyến/ngày thay vì đấu giá | https://www.supermarketnews.com/grocery-trends-data/instacart-launches-queued-batches-multi-store-add-ons- ; https://company.instacart.com/shoppers/access-batches |
| **Grab dispatch just-in-time**: tính giờ món sẵn sàng để tài xế tới đúng lúc, giảm chờ | `readyAt = confirmedAt + prepMinutes(store)` và engine chờ (`waitMin`) thay vì tới sớm đứng đợi | Prep time chỉ 2 mức (siêu thị 20', tiệm nhỏ 10') và học dần từ `trip_metrics`, không có mô hình ML theo quán | https://www.grab.com/sg/inside-grab/stories/cutting-down-wait-times-delivery-drivers/ |
| **Olio Tesco slot**: slot thu gom định kỳ, chỉ hiện trong bán kính, unassign/skip/swap; ~20% slot ế → Save Me | Nấc 3 (GT-24): `pickup_slots` cho hub lạnh, TNV nhận slot cố định hàng tuần | Chuyến gom MIO là tuyến nhiều điểm, slot chỉ là một đầu vào `readyAt/deadline`; slot ế → thưởng x2 (W8) | https://help.olioapp.com/article/369-how-to-claim-a-tesco-collection ; https://olio.helpscoutdocs.com/article/756-save-me-collections |

Ngoài ra: ghép đơn GrabFood + GrabMart tại VN (HN 31/3, HCM 30/6, tỉnh 11/8/2025) cho thấy thị trường đã quen với 1 tài xế lấy ở 2 nơi (https://www.grab.com/vn/en/blog/driver/ghepdongrabfoodvagrabmart/); MIT capstone về batching bền với bất định thời gian chuẩn bị là nền cho bước 3 ở Nấc 2 (https://www.analyticscapstone.mit.edu/s/Grab_Gabriel_Afriat_Mariana_Suarez.pdf).

## 3. Mô hình dữ liệu "Chuyến gom"

Tất cả nằm trong migration `048_gather_trips` (bảng `order_groups`, `orders.group_id`, `gather_trips`, `gather_trip_stops`, `travel_matrix_cache`, `stores.is_hub`) và `057_trip_metrics` (`trip_metrics`, `trip_batches`), theo bảng đánh số Brief mục 6. Mẫu idempotent: `System/database/User/046_volunteer_sessions_and_account_deletion.sql`.

### 3.1 Bảng cột

**`order_groups`** (đơn tổng, 1 giỏ nhiều cửa hàng, 1 lần thanh toán)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id | uuid PK | |
| customer_id | uuid FK profiles | chủ đơn |
| status | text CHECK | draft → pending_payment → confirmed → partially_fulfilled → completed \| cancelled |
| subtotal_cents, discount_cents, platform_fee_cents, total_cents, paid_cents | int | **Quyết định D3:** thu **1 lần phí nền tảng `2.000đ`/chuyến** (`0đ` với đơn trợ giá từ thiện `D4`), phân bổ pro-rata phí & voucher theo `subtotal_cents` xuống các đơn con để `Σ orders.total_cents = order_groups.total_cents` |
| payment_provider, payment_ref | text | gộp 1 giao dịch; đơn con ghi `payment_ref` giống nhau |
| dropoff_lat, dropoff_lng, dropoff_address | numeric/text nullable | nhà/điểm hẹn; `self` có thể null (kết thúc tại điểm cuối) |
| hub_store_id | uuid nullable FK stores | chỉ mode `hub` |
| created_at, updated_at | timestamptz | |

**`orders.group_id`** uuid nullable FK order_groups + `CREATE INDEX IF NOT EXISTS orders_group_id_idx ON orders(group_id) WHERE group_id IS NOT NULL`. Đơn lẻ cũ `group_id IS NULL`, `store_id NOT NULL` giữ nguyên.

**`gather_trips`** (1 chuyến; 1 đơn tổng có thể có nhiều chuyến sau khi tách)

| Cột | Kiểu | Ghi chú |
|---|---|---|
| id, group_id | uuid | FK order_groups |
| mode | text CHECK | self \| runner \| hub \| friend |
| runner_kind, runner_id | text, uuid nullable | customer \| volunteer \| proxy; `proxy` tái dùng `order_receiver` (020) |
| start_lat/lng, end_lat/lng | numeric | start = vị trí khách/TNV lúc lập; end = dropoff hoặc hub |
| plan | jsonb | `RoutePlan` nguyên bản (`order.ts:76-96`): order, legs, distanceM, durationS, elapsedS, endAt, feasible, method |
| plan_version | int | tăng mỗi lần replan |
| algorithm_version | text | `gather-v1`; đổi thuật toán ⇒ tăng (giống `ALGORITHM_VERSION` của matching, `Web/BE/src/core/matching/constants.ts:6`) |
| matrix_source | text | haversine \| osrm \| vietmap \| goong (`D8`: mặc định Haversine×1,35 + cache DB, bản đồ hiển thị `openfreemap` miễn phí 100%) |
| status | text CHECK | planned → en_route → completed \| split \| cancelled |
| depart_at, eta_end_at | timestamptz | |

**`gather_trip_stops`**

| Cột | Kiểu | Ghi chú |
|---|---|---|
| trip_id, seq | uuid, int | PK (trip_id, seq) |
| order_id, store_id | uuid | đơn con tương ứng |
| ready_at, deadline | timestamptz | đầu vào `RouteStop.readyAt/deadline` (`order.ts:38-41`) |
| eta_arrive_at, eta_service_at | timestamptz | từ `legs[seq-1].arriveAt/serviceAt` |
| hold_minutes | int nullable | 45 cooked / 90 fresh / null packaged |
| status | text CHECK | awaiting_confirm → ready → picked \| skipped \| failed |
| picked_at | timestamptz nullable | lúc partner quét QR đơn con |

**`travel_matrix_cache`**: from_key, to_key (text, lat/lng làm tròn 3 chữ số ≈ 100 m, ví dụ `10.785,106.690`), provider, distance_m int, duration_s int, fetched_at; PK (from_key, to_key, provider).

**`trip_batches`** (Nấc 2): id, runner_id, window_start, window_end, trip_ids uuid[], split_plan jsonb (`SplitPlan`, `split.ts:18-27`), status, created_at.

**`trip_metrics`** (1 dòng/chuyến, ghi khi `completed|split|cancelled`): trip_id, group_id, mode, stops_n, orders_n, planned_km, planned_elapsed_s, actual_elapsed_s, eta_error_s_p50 (từ các stop), feasible_at_plan bool, split bool, replans int, matrix_calls int, cooked_hold_s_max, cancelled_stops int, created_at.

### 3.2 Sơ đồ trạng thái (text)

```
order_groups:
  draft ──thanh toán──▶ pending_payment ──MoMo ok──▶ confirmed
  confirmed ──1 đơn con cancelled, còn đơn khác──▶ partially_fulfilled
  confirmed | partially_fulfilled ──mọi đơn con completed/cancelled──▶ completed
  draft | pending_payment ──khách hủy / MoMo fail / mọi đơn con cancelled──▶ cancelled

gather_trips:
  planned ──khách/TNV bấm "Bắt đầu" hoặc có live_location đầu tiên──▶ en_route
  planned | en_route ──replan ra feasible=false──▶ split (tạo ≥2 trip mới `planned`)
  en_route ──stop cuối picked/skipped + tới dropoff──▶ completed
  planned | en_route ──đơn tổng cancelled──▶ cancelled

gather_trip_stops:
  awaiting_confirm ──partner xác nhận (orders.status=confirmed)──▶ ready
  ready ──partner quét QR──▶ picked
  ready ──khách bỏ qua / TNV không tới được──▶ skipped (đơn con vẫn mở, lấy sau)
  awaiting_confirm | ready ──10' không xác nhận / hết hàng / cửa hàng hủy──▶ failed (đơn con cancelled, hoàn tiền)
```

### 3.3 Bốn chế độ

| Mode | Ai đi | Ai chịu trách nhiệm vận chuyển | Phí | Khi nào bật |
|---|---|---|---|---|
| `self` | chính khách | khách | 0 | mặc định Nấc 1, mọi zone |
| `friend` | người được nhờ (`proxy_user_id`, link/QR 1 lần của W3, tái dùng `order_receiver` 020) | khách | 0 | Nấc 1, cùng lúc với W3 |
| `hub` | khách tới 1 siêu thị lớn `stores.is_hub=true`; TNV/nhân viên gom hàng tiệm nhỏ về hub trước | khách (chặng cuối), MIO/TNV (chặng gom) | 0 | Nấc 1 pilot 1–2 hub Q7/Q1; cooked không qua hub |
| `runner` | TNV hoặc người gom (`runner_kind=volunteer`) giao tận nơi/điểm hẹn | MIO là bên vận chuyển | 0 với TNV; phí chỉ khi Ahamove/Grab Express (Nấc 3, GT-22) | Nấc 2, zone có ≥3 TNV `active_on`; packaged/fresh cho khách lẻ, cooked chỉ cho từ thiện |

### 3.4 Expand-contract và tương thích ngược

Mô hình chỉ **thêm**: 6 bảng mới và 1 cột nullable `orders.group_id` (expand). Không đổi `orders.store_id NOT NULL`, không đổi `pickup_slot_key`, QR, `order_items`, ledger. `orderGroupService.createGroup` nhận giỏ nhiều cửa hàng, nhóm `items` theo `store_id`, gọi lại đúng hàm tạo đơn 1 cửa hàng N lần trong 1 transaction (hoặc RPC `fs_create_order_group`), rồi tạo 1 giao dịch MoMo cho `order_groups.total_cents`. Hàm kiểm tra một cửa hàng hiện có chỉ chạy trên đường cũ:

- `orderService.ts:176-179`: `const storeId = products[0]?.store_id; if (!storeId || products.some((product) => product.store_id !== storeId)) throw new AppError("A single order can only contain products from one store", ...)` — giữ nguyên cho `POST /orders`; đường `POST /orders/groups` tự tách giỏ trước khi gọi vào, nên không chạm dòng này.
- Partner xem đơn qua `getOwnedStoreIds` (`orderService.ts:120`, dùng tại `:739`): lọc `orders.store_id IN (cửa hàng mình)` — đơn con có `store_id` bình thường nên Partner app, quét QR (`App/app/(partner)/scan.tsx`), ví và khiếu nại hoạt động không đổi.
- Ledger: `ledgerService.refundOrder` (`Web/BE/src/services/ledgerService.ts:165`) hoàn theo từng `order.id`; hủy 1 đơn con = hoàn 1 phần của đơn tổng, không cần ledger mới.
- Contract (pha sau, tùy chọn): khi ≥80% đơn đi qua đơn tổng, có thể tạo `order_groups` cho cả đơn lẻ (1 đơn con) để thống nhất UI; không bắt buộc.

## 4. Thuật toán chi tiết 6 bước

Ký hiệu chung: `d(X,Y)` = haversine km (`Web/BE/src/core/routing/distance.ts:6` `haversineKm`), `travelMinutes(d) = d × detourFactor / speedKmh × 60 + bufferMinutes` (`distance.ts:24`), mặc định 1,4 / 18 km/h / 10' (`constants.ts:16-20`), khóa `app_settings` `matching_detour_factor`, `matching_speed_kmh`, `matching_buffer_minutes` (`constants.ts:23-27`), đọc bằng `travelConfigFrom` (`constants.ts:48`). Mọi khóa mới đặt tiền tố `gather_`.

### Bước 1 — Gợi ý thêm cửa hàng gần (GrabMore)

- **Đầu vào**: A = cửa hàng của món đầu tiên trong giỏ, H = vị trí khách (GPS hoặc địa chỉ đã lưu), `now`.
- **Ứng viên**: bán kính `r = clamp(0,35 × d(H,A), 0,8 km, 2,5 km)` quanh A. Lưu ý: `007_store_geo_nearby_deals.sql:4-10` chỉ tạo 2 index, **không có RPC geo**; "gần tôi" hiện tính bằng bounding box rồi lọc trong TS (`Web/BE/src/services/catalogService.ts:158-163`, `geoBoundingBox`). GT-04 tái dùng đúng cách đó, tâm là A, lấy top-12 cửa hàng `is_open` có sản phẩm active.
- **Công thức**: `detour = d(A,B) + d(B,H) − d(A,H)`; `extraMin = travelMinutes(detour)` (đã gồm đệm 10'); loại nếu `extraMin > gather_max_detour_min` (mặc định 12); loại nếu góc(A→H, A→B) > `gather_max_angle_deg` (75°); loại nếu `closeAt(B) < now + travelMinutes(d(H,A)) + travelMinutes(d(A,B)) + 15'`.
- **Xếp hạng**: `combineScore` (`score.ts:56`) với bộ trọng số riêng `{proximity 0,4; urgency 0,3; trust 0,2; voucher 0,1}`: proximity = `1 − extraMin/12`; urgency = `urgencyScore` (`score.ts:37`) của lô sớm nhất ở B; trust = `trustScoreNorm` (`score.ts:52`); voucher = 1 nếu B có voucher còn hạn. Trả 3 gợi ý: "+N phút, ghé thêm k món sắp hết hạn".
- **Độ phức tạp**: 12 ứng viên × O(1) → < 1 ms CPU; chi phí thật là 2 truy vấn Supabase (~150 ms). Nằm thoải mái trong 10 s Netlify.
- **Lưu ý thiết kế** (mục 10): vì đệm 10' nằm trong `extraMin`, ngưỡng 12' chỉ cho phép ~2' lái thêm (≈0,43 km chim bay); ví dụ 5a cho thấy điều này.

```
goiYThem(A, H, now):
  r = clamp(0.35 * d(H,A), 0.8, 2.5)
  ungVien = cuaHangMo trong hộp bao r quanh A, lọc d(A,B) ≤ r, tối đa 12
  ketQua = []
  với mỗi B trong ungVien:
    detour = d(A,B) + d(B,H) − d(A,H)
    extraMin = travelMinutes(detour)
    nếu extraMin > 12 hoặc goc(A→H, A→B) > 75 hoặc đóng cửa sớm: bỏ
    diem = 0.4*(1 − extraMin/12) + 0.3*urgency(B) + 0.2*trust(B) + 0.1*voucher(B)
    ketQua.push({B, extraMin, diem})
  trả 3 phần tử điểm cao nhất
```

### Bước 2 — Tuyến lúc checkout

- **Đầu vào**: N đơn con đã xác nhận (hoặc vừa tạo), `start` = vị trí khách/TNV, `dropoff` = nhà/điểm hẹn/hub (mode `self` không có địa chỉ → dropoff = start, đi vòng về).
- **Dựng `RouteStop`** (`order.ts:30-42`): `readyAt = max(confirmedAt + prepMinutes, openAt)` với `prepMinutes` = `gather_prep_min_supermarket` 20 / `gather_prep_min_small` 10; `deadline = min(effective_deadline_at nhỏ nhất của items, closeAt, cuối pickup window)`.
- **Gọi**: `bestOrder({ stops, start, dropoff, departAt: now, objective: "duration" })` (`order.ts:367`). ≤5 điểm duyệt hết 120 hoán vị (`exactSearch`, `order.ts:261`); 6–10 điểm dùng `heuristicSearch` (`order.ts:335`: láng giềng gần nhất + hạn sớm trước, mỗi hạt 2-opt ≤50 lượt, `order.ts:313`).
- **Chuỗi lạnh (Nấc 1)**: Brief gọi là "deadline mềm = min(deadline, serviceAt + holdMinutes)". Khi đọc mã, siết `deadline` chỉ làm engine đưa điểm đó lên **sớm hơn** (hạn sớm trước, `order.ts:307-311`), không "đẩy về cuối"; và `serviceAt` lại phụ thuộc thứ tự nên công thức tự tham chiếu. Thực thi Nấc 1 do đó là **quy tắc cooked đi cuối**: (1) `bestOrder` trên các điểm không cooked; (2) nối các điểm cooked (sắp theo `deadline`) vào cuối bằng `estimateRoute(input, order)` (`order.ts:374`, `method:"fixed"`); (3) kiểm tra `hold = endAt − serviceAt(cooked) ≤ holdMinutes` (cooked `gather_hold_min_cooked` 45, fresh `gather_hold_min_fresh` 90); vi phạm → `coldChainViolation=true` → tách chuyến (bước 6). Nấc 2: thêm `stop.holdMinutes` và phần tử `holdViolationS` vào `rankKey` ở vị trí thứ 3.
- **Độ phức tạp**: 5 điểm = 120 walk × O(n) ≈ 0,1 ms; 10 điểm heuristic ≈ 2 hạt × 50 lượt × 45 cặp = 4.500 walk ≈ 5 ms. Nằm xa dưới 10 s.

```
lapTuyen(donCon[], start, dropoff, now):
  stops = donCon.map(→ RouteStop{readyAt, deadline, hold})
  thuong = stops không cooked; lanh = stops cooked sắp theo deadline
  nếu lanh rỗng: trả bestOrder({stops, start, dropoff, departAt: now, objective:"duration"})
  p1 = bestOrder({stops: thuong, ...})          // thứ tự cho phần thường
  thuTu = p1.order ++ lanh.map(id)
  p2 = estimateRoute({stops, start, dropoff, departAt: now, objective:"duration"}, thuTu)
  với mỗi s trong lanh:
    hold = p2.endAt − legs[s].serviceAt
    nếu hold > s.holdMinutes: p2.coldChainViolation = true
  trả p2
```

### Bước 3 — Batching cho người gom (Nấc 2)

- **Nơi chạy**: `Web/BE/functions/automation-cron.ts` (handler `:10`, lịch `*/15 * * * *` tại `netlify.toml:101-102`) thêm job thứ 3 `gather_batch` bọc `automationRunService.track` như 2 job hiện có (`:25-43`), try/catch độc lập.
- **Đầu vào**: các `gather_trips` mode `runner` `planned` chưa gán, cửa sổ 15'; TNV `active_on` có `live_locations`.
- **Cụm**: geohash cấp 6 (~1,2 km) của điểm lấy; cụm liền kề gộp khi tổng ≤ `gather_batch_max_stops` 10, ≤ `gather_batch_max_kg` 25 (`products.estimated_weight_kg`), ≤ `gather_batch_max_cooked` 2.
- **Chia**: ≤5 điểm, 1 TNV → `bestOrder`; 6–10 điểm, 2 TNV → `splitBetweenTwo({stops, dropoff, bases:[live1, live2]})` (`split.ts:34`, `MAX_SPLIT_STOPS=10` `:11`, khóa `[feasible, lateS, makespanS, sumS, km]` `:49-55`); >10 điểm hoặc >2 TNV → VROOM PDPTW (GT-13).
- **Fairness**: chọn TNV theo `trips_today` tăng dần rồi khoảng cách tới trọng tâm cụm; cap `gather_max_trips_per_day` 4.
- **Độ phức tạp**: `splitBetweenTwo` 10 điểm = 1.022 mask × (bestOrder 2 phía) ≈ 250k walk ≈ 0,5–1 s (Brief 4.5); 7 điểm ≈ 8k walk < 100 ms. Cron đã chạy 2 job ~1–2 s, còn dư ngân sách 10 s cho tối đa ~5 cụm/lượt; vượt → để cụm sang lượt sau.

```
gatherBatch():
  pool = trips runner planned chưa gán trong 15'
  cum = gộp theo geohash6, cắt theo stops ≤10, kg ≤25, cooked ≤2
  với mỗi c trong cum (tối đa 5 cụm/lượt):
    tnv = TNV trực gần c, sắp theo trips_today rồi khoảng cách, bỏ ai ≥4 chuyến
    nếu |c| ≤ 5 hoặc |tnv| = 1: plan = bestOrder({stops: c, start: tnv[0].live, dropoff})
    ngược lại: plan = splitBetweenTwo({stops: c, dropoff, bases:[tnv[0].live, tnv[1].live]})
    ghi trip_batches + cập nhật gather_trips.runner_id, plan_version++
    push TNV "Chuyến mới: k điểm, ~m phút"
```

### Bước 4 — Đặt sỉ thương mại & Mua trợ giá từ thiện (Quyết định D4)

- Tách bảng **`wholesale_needs`** (`052_wholesale`) ghép trên **`public.products` thương mại có tồn kho thật** (không dùng chung bảng `charity_needs` của kênh quyên tặng `donations` 0đ); `proposePlans` (`Web/BE/src/core/matching/propose.ts:429`) duyệt mọi tổ hợp 1–3 điểm trong 12 điểm đầu rồi mở rộng tham lam tới 5 điểm, trả tối đa 3 phương án (`MATCH_LIMITS` `matching/constants.ts:34-39`) kèm `route` từ `bestOrder`; khách sỉ áp `wholesale_price_cents`, còn Tổ chức từ thiện mua trả tiền áp **`charity_price_cents` + miễn phí nền tảng `0đ`**.
- Lịch: cron 06:00 D+1 chạy `proposePlans` cho nhu cầu ngày hôm sau, thiếu thì `rematch` (`propose.ts:541`) với `excludeSiteIds`. Phương án được chọn → `order_groups` + `gather_trips` (`self`/`hub` ở Đợt B; mở `runner` ở Đợt C).
- Độ phức tạp: ≤298 tổ hợp + mở rộng, mỗi tổ hợp 1 `bestOrder` ≤5 điểm ⇒ < 50 ms.

```
khachSiD1():
  với mỗi need có owner_kind='business' và needed_by = ngày mai:
    cand = match_candidates(need)            // RPC hiện có
    kq = proposePlans(need, cand, {travel})  // ≤3 phương án, mỗi cái kèm route
    nếu kq.plans rỗng: giữ need mở, push "chưa có hàng phù hợp"; tiếp
    push chủ need "k phương án" ; lưu kq.plans
  khi chủ need chọn phương án p:
    nếu p.shortfall > 0: kq2 = rematch(need, cand, p.rematch) → đề xuất bổ sung
    group = orderGroupService.createGroup(p.lines theo site, giá sỉ)
    trip = gather_trips{mode:"runner", plan: p.route, status:"planned"}
    đưa trip vào pool batching (bước 3)
```

### Bước 5 — Ma trận thời gian thật (`travelMatrixProvider`, Nấc 2)

- Thứ tự: cache `travel_matrix_cache` (TTL 7 ngày cặp cửa hàng↔cửa hàng, 24 h cặp có tọa độ khách; khóa làm tròn 3 chữ số) → VietMap Matrix (1 giao dịch/lượt gọi) → Goong Distance Matrix → fallback `haversine × 1,4`. Timeout 2,5 s, không retry trong request (để nguyên fallback), ghi `matrix_source`.
- Nạp vào engine qua `RouteStop.hubKm/hubTravelMin` (`order.ts:35-37`) cho chặng điểm↔dropoff ngay ở Nấc 1 không cần sửa engine; Nấc 2 thêm `RouteInput.matrix?` (ma trận (n+2)² phút/km) để `compile` (`order.ts:130`) ưu tiên dùng.
- Ngân sách: ≤1,5 lượt/đơn tổng (1 lượt khi lập + 0,5 trung bình cho replan), < 20k lượt/tháng; VietMap công bố 60.000 giao dịch miễn phí (https://maps.vietmap.vn).
- Độ phức tạp: (n+2)² cặp, n ≤ 10 ⇒ ≤144 ô; 1 truy vấn cache + tối đa 1 lượt HTTP 2,5 s ⇒ tổng < 3 s trong giới hạn 10 s; fallback haversine O(n²) < 1 ms.

```
matrix(points[]):
  keys = points.map(làm tròn 3 chữ số)
  thieu = cặp (i,j) không có trong cache hoặc quá TTL
  nếu thieu rỗng: trả cache
  thử VietMap(thieu) trong 2,5 s → ghi cache, source=vietmap
  lỗi → thử Goong(thieu) → source=goong
  lỗi → tính haversine×1,4 cho thieu, KHÔNG ghi cache, source=haversine
  trả ma trận đủ (n+2)×(n+2)
```

### Bước 6 — Sự cố và replan

- Kích hoạt: stop `failed`, khách/TNV bấm "Bỏ qua", vị trí lệch > 1 km so với chặng kế, hoặc TNV mất tín hiệu > 5'.
- Nếu chưa đi (`planned`): chạy lại bước 2 toàn bộ. Nếu đang đi (`en_route`): giữ thứ tự đã lấy, `start` = vị trí hiện tại, phần còn lại ≤5 điểm → `bestOrder`; nếu điều phối viên/khách tự sắp → `estimateRoute` (`order.ts:374`).
- Kết quả `feasible=false` → tách: nhóm điểm theo deadline thành ≥2 trip mới (`status=split`), đơn con vẫn mở; khách chọn đi tiếp hay hủy phần còn lại (hoàn tiền từng đơn con qua `refundOrder`).
- Luôn `plan_version++`, đẩy push "Tuyến đã cập nhật" và ghi `trip_metrics.replans`.
- Độ phức tạp: phần còn lại ≤5 điểm ⇒ `bestOrder` 120 walk < 1 ms; cộng 1 truy vấn đọc trip + 1 ghi + (nếu `failed`) 1 `refundOrder` ⇒ ~300–500 ms, trong 10 s.

```
replan(trip, lyDo):
  daLay = stops.filter(picked); conLai = stops.filter(ready|awaiting_confirm)
  nếu lyDo = stop failed: đơn con → cancelled, refundOrder(đơn con), bỏ stop khỏi conLai
  nếu conLai rỗng: trip → completed (hoặc cancelled nếu daLay rỗng); trả
  start = trip.status = planned ? trip.start : viTriHienTai(runner)
  p = bestOrder({stops: conLai, start, dropoff, departAt: now, objective:"duration"})
  nếu p.feasible: trip.plan = daLay ++ p; plan_version++; push "Tuyến đã cập nhật"; trả
  // không khả thi → tách theo deadline
  nhom = chia conLai theo deadline tăng dần sao cho mỗi nhóm bestOrder feasible
  trip.status = split; với mỗi nhóm: tạo gather_trips planned mới cùng group_id
  push khách "Không kịp 1 lượt, đã chia k lượt"; trip_metrics.replans++
```

## 5. Ba ví dụ số tính tay

Quy ước: 1° vĩ ≈ 111,19 km; 1° kinh ở 10,78° B ≈ 109,23 km; km đường = chim bay × 1,4; phút chặng = km đường ÷ 18 × 60 + 10' đệm; giờ làm tròn giây.

### 5a. Hai cửa hàng + nhà khách — có gợi ý "ghé thêm" không?

- H nhà khách (Q3): 10,7850 / 106,6900. A siêu thị trong giỏ (Q1, gần Hai Bà Trưng): 10,7900 / 106,7000. B tiệm nhỏ (Q1): 10,7925 / 106,6945. `now` = 17:30, B đóng cửa 21:00, B có 1 lô Đỏ, uy tín 80/100, có voucher.
- `d(H,A)` = √(0,556² + 1,092²) = **1,226 km** → `r = clamp(0,35 × 1,226 = 0,429; 0,8; 2,5) = 0,8 km`.
- `d(A,B)` = √(0,278² + 0,601²) = **0,662 km** ≤ 0,8 → là ứng viên. `d(B,H)` = √(0,834² + 0,492²) = **0,968 km**.
- `detour` = 0,662 + 0,968 − 1,226 = **0,404 km** chim bay → 0,566 km đường → 1,89' lái → `extraMin` = 1,89 + 10 = **11,9'** ≤ 12 → đạt (sát ngưỡng).
- Góc(A→H, A→B): cos = (1,092×0,601 + 0,556×0,278) / (1,226×0,662) = 0,618 → **51,8°** ≤ 75° → cùng hướng.
- Giờ đóng: tới B lúc 17:30 + 15,7' (H→A) + 13,1' (A→B) = 17:59 + 15' = 18:14 ≤ 21:00 → đạt.
- Điểm: proximity = 1 − 11,9/12 = 0,008; urgency = 1 (lô Đỏ); trust 0,8; voucher 1 → `0,4×0,008 + 0,3×1 + 0,2×0,8 + 0,1×1 = 0,563`.
- **Kết luận**: gợi ý B với nhãn "+12 phút, ghé thêm 1 món sắp hết hạn". Nhận xét: nếu B dịch xa thêm ~60 m (detour 0,458 km → extraMin 12,14') thì bị loại; proximity gần như 0 ở mọi ứng viên vì đệm 10' chiếm hết ngưỡng → câu hỏi mục 10.

### 5b. Bốn cửa hàng, một có hàng cooked — deadline mềm và ETA từng chặng

Khách tự đi (`self`), xuất phát và kết thúc tại nhà H (10,7850 / 106,6900), đặt lúc 17:30, mọi cửa hàng xác nhận ngay.

| Điểm | Tọa độ | Loại | prep | readyAt | closeAt | hạn lô | deadline = min(hạn lô, closeAt, cuối khung 21:00) |
|---|---|---|---|---|---|---|---|
| S1 siêu thị | 10,7900 / 106,7000 | fresh/packaged | 20' | 17:50 | 22:00 | 12-03 | **21:00** |
| S2 tiệm cơm | 10,7960 / 106,7050 | **cooked** (Đỏ, hold 45') | 10' | 17:40 | 21:00 | 19:30 | **19:30** |
| S3 tiệm Q1 | 10,7820 / 106,6990 | fresh | 10' | 17:40 | 20:00 | 12-02 | **20:00** |
| S4 tiệm Q3 | 10,7790 / 106,6930 | packaged | 10' | 17:40 | 21:30 | 12-05 | **21:00** |

Ma trận chim bay (km) và phút chặng (km × 1,4 ÷ 18 × 60 + 10):

| | H | S1 | S2 | S3 | S4 |
|---|---|---|---|---|---|
| H | – | 1,226 / 15,72' | 2,044 / 19,54' | 1,038 / 14,84' | 0,743 / 13,47' |
| S1 | | – | 0,862 / 14,02' | 0,896 / 14,18' | 1,443 / 16,73' |
| S2 | | | – | 1,689 / 17,88' | 2,300 / 20,73' |
| S3 | | | | – | 0,735 / 13,43' |

- **Pass 1, `bestOrder` thuần (duration)**: tốt nhất là H→S4→S3→S2→S1→H, tổng 13,47 + 13,43 + 17,88 + 14,02 + 15,72 = **74,52'**, không chờ (đối xứng của nó S1→S2→S3→S4 phải chờ S1 tới 17:50 nên 78,8'). Cooked S2 được lấy lúc 18:14:47, về nhà 18:44:31 → hold **29,7'** (≤45', hợp lệ nhưng cooked nằm giữa tuyến).
- **Quy tắc cooked đi cuối**: `bestOrder` trên {S1,S3,S4} → S4→S3→S1; nối S2 cuối; `estimateRoute` cho H→S4→S3→S1→S2→H:

| # | Từ → đến | km chim bay | km đường | phút | tới lúc | bắt đầu lấy | chờ | deadline | trễ |
|---|---|---|---|---|---|---|---|---|---|
| 1 | H → S4 | 0,743 | 1,040 | 13,47 | 17:43:28 | 17:43:28 | 0 | 21:00 | 0 |
| 2 | S4 → S3 | 0,735 | 1,029 | 13,43 | 17:56:54 | 17:56:54 | 0 | 20:00 | 0 |
| 3 | S3 → S1 | 0,896 | 1,254 | 14,18 | 18:11:05 | 18:11:05 (ready 17:50) | 0 | 21:00 | 0 |
| 4 | S1 → S2 | 0,862 | 1,207 | 14,02 | 18:25:06 | 18:25:06 | 0 | 19:30 | 0 |
| 5 | S2 → H | 2,044 | 2,862 | 19,54 | 18:44:38 | – | 0 | – | 0 |

Tổng: 5,280 km chim bay → **7,39 km đường**, `elapsedS` = 74,64' (**+7 giây** so với pass 1), `feasible=true`, hold của S2 = 18:44:38 − 18:25:06 = **19,5'** (giảm từ 29,7'). So với "đi theo thứ tự giỏ" S1→S2→S3→S4: 78,8' và hold 44,8' (sát ngưỡng 45'). Kết luận: cooked về cuối gần như không tốn thêm thời gian mà kéo thời gian giữ hàng nóng xuống một nửa; UI hiển thị "Về nhà ~18:45 · món nóng lấy cuối".

### 5c. Bảy điểm chia 2 TNV bằng `splitBetweenTwo`

Từ thiện kho Q7 D (10,7350 / 106,7220), xuất phát 17:30, mọi điểm sẵn sàng, hạn 20:00. TNV1 trực Q1 (10,7750 / 106,7000), TNV2 trực Q7 (10,7400 / 106,7100). Điểm: P1 (10,7900/106,7000), P2 (10,7960/106,7050), P3 (10,7820/106,6990), P4 (10,7790/106,6930), P5 (10,7450/106,7050), P6 (10,7380/106,7150), P7 (10,7320/106,7020). Engine duyệt 2⁷ − 2 = 126 cách chia, mỗi cách gọi `bestOrder` cho 2 phía; khóa xếp hạng `[feasible, lateS, makespanS, sumS, km]` (`split.ts:49-55`). Kết quả dưới đây là của engine (duyệt đủ 126 mask với haversine, ×1,4, 18 km/h, đệm 10'); các cách "trực giác" nêu sau để đối chiếu.

**Kết quả engine chọn — TNV1 {P1,P2,P3,P6}, TNV2 {P4,P5,P7}**, khóa `[0, 0, 5847, 11625, 31121]`, `makespanS` 5.847, `imbalanceS` ≈ 70 s:

| TNV1 | Từ → đến | km chim bay | km đường | phút | tới lúc | bắt đầu lấy | chờ | deadline | trễ |
|---|---|---|---|---|---|---|---|---|---|
| 1 | B1 → P3 | 0,786 | 1,100 | 13,67 | 17:43:40 | 17:43:40 | 0 | 20:00 | 0 |
| 2 | P3 → P1 | 0,896 | 1,254 | 14,18 | 17:57:51 | 17:57:51 | 0 | 20:00 | 0 |
| 3 | P1 → P2 | 0,862 | 1,207 | 14,02 | 18:11:52 | 18:11:52 | 0 | 20:00 | 0 |
| 4 | P2 → P6 | 6,541 | 9,157 | 40,52 | 18:52:24 | 18:52:24 | 0 | 20:00 | 0 |
| 5 | P6 → D | 0,834 | 1,168 | 13,89 | 19:06:17 | – | 0 | – | 0 |

Tổng TNV1: 9,920 km chim bay → 13,89 km đường, **96,3'**.

| TNV2 | Từ → đến | km chim bay | km đường | phút | tới lúc | bắt đầu lấy | chờ | deadline | trễ |
|---|---|---|---|---|---|---|---|---|---|
| 1 | B2 → P5 | 0,779 | 1,091 | 13,64 | 17:43:38 | 17:43:38 | 0 | 20:00 | 0 |
| 2 | P5 → P4 | 4,001 | 5,601 | 28,67 | 18:12:19 | 18:12:19 | 0 | 20:00 | 0 |
| 3 | P4 → P7 | 5,318 | 7,445 | 34,82 | 18:47:08 | 18:47:08 | 0 | 20:00 | 0 |
| 4 | P7 → D | 2,210 | 3,094 | 20,31 | 19:07:26 | – | 0 | – | 0 |

Tổng TNV2: 12,309 km chim bay → 17,23 km đường, **97,4'**. Cả hai về kho trước 19:10, chênh nhau ~1'.

**Cách X (trực giác "Bắc/Nam") — TNV1 {P1,P2,P3,P4}: B1→P4 (0,885)→P3 (0,735)→P1 (0,896)→P2 (0,862)→D (7,032) = 10,410 km, 98,6'; TNV2 {P5,P6,P7}: B2→P5 (0,779)→P7 (1,482)→P6 (1,569)→D (0,834) = 4,664 km, 61,8'.** Khóa X = `[0, 0, 5915, 9621, 21106]`. X có tổng thời gian (9.621 s) và tổng km (21,1 km) **thấp hơn hẳn** phương án engine chọn, nhưng **thua ở phần tử thứ 3** (makespan 5.915 > 5.847) nên chỉ xếp thứ 3: `splitBetweenTwo` tối thiểu hóa tuyến dài nhất trước, rồi mới tới tổng. Engine đổi P4 ↔ P6 để TNV1 (đang có chặng về kho 7 km) được kết thúc ở P6 sát kho, còn TNV2 gánh thêm P4 ở xa; kết quả cân bằng (chênh ~1') nhưng tốn thêm ~10 km đường. Đây là đánh đổi cần nêu với chủ dự án: với TNV tình nguyện, cân bằng thời gian có thể đáng giá hơn tổng km; nếu không, đổi thứ tự khóa (đưa `sumS` lên trước `makespanS`) ở Nấc 2.

**Cách Y — chuyển P4 sang TNV2**: TNV1 {P1,P2,P3}: B1→P3→P1→P2→D = 9,576 km → 84,7'; TNV2 {P4,P5,P6,P7}: `bestOrder` từ B2 cho P5 (0,779)→P4 (4,001)→P7 (5,318)→P6 (1,569)→D (0,834) = 12,502 km → 108,3'. Khóa Y = `[0, 0, 6498, 11580, 30909]`, thua ở makespan (6.498 > 5.847). Số walk đánh giá ≈ 8.000 (42 mask 2+5 × ~122, 70 mask 3+4 × ~30, 14 mask 1+6 heuristic) → < 100 ms.

## 6. Thể hiện trên bản đồ app

Nền: `buildMapHtmlDocument(config, center, stores)` (`App/src/services/mapProvider.ts:237`) đã dựng trang MapLibre với marker `.mio-pin` (`:328`), chấm người dùng `.mio-user` (`:330`), và danh sách thẻ khi thiếu API key (`:253-310`), giao tiếp về RN qua `postMessage({type:"select_store"})` (`:341-345`). GT-05 mở rộng thành `buildMapHtmlDocument(config, center, stores, route?)` với

`route = { line: [lng,lat][], stops: {seq, lat, lng, status, eta, label}[], runner?: {lat, lng, updatedAt}, dropoff?: {lat,lng} }`

Lớp vẽ: (1) GeoJSON `LineString` nét đứt cho chặng chưa đi, nét liền cho chặng đã đi (polyline đường thật khi có Directions API, Nấc 2); (2) marker số `1 2 3` = `.mio-pin` thêm badge số, màu theo `status`: xám `awaiting_confirm`, xanh lá `ready` (màu hiện có `#1B7F4B`), tick `picked`, đỏ `failed`, vàng `skipped`; (3) marker runner (mũi tên) chỉ khi `runner` có; (4) marker nhà/kho. Popup: tên cửa hàng, "Tới ~18:11", "Lấy đến 21:00", số món, nút "Mở QR". Fallback không API key: giữ chế độ danh sách hiện có, mỗi thẻ thêm số thứ tự + ETA + trạng thái, nút "Mở Google Maps".

| Vai trò | Màn | Lớp hiển thị | Hành động | Dữ liệu & quyền riêng tư |
|---|---|---|---|---|
| Khách tự đi (`self`/`friend`) | `App/app/(buyer)/cart.tsx` (sau thanh toán) → màn "Chuyến của bạn" trong `App/app/order/[id]/index.tsx` | tuyến + marker số + thanh tiến độ "2/4 điểm · về nhà ~18:45" | "Bắt đầu", "Mở Google Maps" (URL server từ `routeDirectionsLinks` `links.ts:60`, tối đa 9 waypoint `:11`; iOS dùng `appleMapsDirectionsUrl` `:42`), "Mở QR điểm kế", "Bỏ qua điểm này" | poll `GET /trips/:id/track` 30 s; vị trí khách gửi theo `live_locations` hiện có (throttle 55 s, `locationService.ts:61`), chỉ khi có đơn đang chạy |
| Khách theo dõi runner | `order/[id]/index.tsx` | tuyến + marker runner + ETA tới nhà | "Nhắn TNV" (chat hiện có `order/[id]/chat.tsx`), "Đổi điểm hẹn" (trước stop 1) | thấy vị trí runner chỉ khi `mode=runner` và là chủ đơn tổng; Nấc 2 Supabase Realtime thay poll |
| TNV / người gom | `App/app/(volunteer)/index.tsx` + `task/[id].tsx` | tuyến từ vị trí hiện tại (`live_locations`), marker số, chặng kế nổi bật | "Đã lấy" (quét QR đơn con), "Không lấy được" (→ failed/skipped), "Mở Google Maps" | GPS nền `volunteerBackgroundGps.ts` đã có; ảnh bàn giao qua `volunteerProofQueue.ts` |
| Partner | `App/app/(partner)/index.tsx` | KHÔNG có bản đồ; thẻ đơn hiện "Khách/TNV tới ~18:11" | "Xác nhận sẵn sàng" (stop → ready), "Hết hàng" (→ failed) | chỉ `eta_arrive_at`, không tọa độ (quy tắc `locationService.ts:442-443 customerEta`) |
| Charity điều phối | màn Chuyến (Partner app, nhóm `(charity)` mới) | nhiều tuyến, mỗi TNV một màu, marker runner | "Sắp lại thứ tự" (→ `estimateRoute`), "Chia 2 TNV", "Giao lại" | thấy TNV của tổ chức mình (như `GET /admin/live-locations` cho charity, spec live-location §6) |

Ba "khung hình" bằng text:

1. **Chuyến của bạn (khách)**: trên là bản đồ 55% màn hình với đường nét đứt nối nhà → ① → ② → ③ → nhà; dưới là thanh tiến độ xanh "1/3 điểm · về nhà ~18:45" và thẻ điểm kế "② Tiệm Q1 · tới ~17:57 · lấy đến 20:00 · [Mở QR] [Chỉ đường]".
2. **Nhiệm vụ TNV**: bản đồ toàn màn, mũi tên vị trí TNV, chặng kế tô đậm; bottom sheet kéo lên là danh sách 7 điểm với ETA, điểm đã lấy có tick, nút lớn "Đã lấy ②".
3. **Danh sách dự phòng (không API key)**: dải xanh "Chế độ danh sách", các thẻ đánh số 1–4 có ETA và trạng thái, nút "Mở Google Maps" mở toàn tuyến.

Mở rộng `buildMapHtmlDocument` phải giữ `assertNoDirectOsmTiles` (`mapProvider.ts:37`) và escape dữ liệu như `toSanitizedPins` (`:203`); `route` cũng đi qua `serializeSafeJsonForScript` (`:183`). Tham chiếu spec: TNV đã nhận `route` từ `GET /volunteer/tasks` sắp bằng `bestOrder` với xuất phát = vị trí hiện tại kèm `routeDirectionsLinks` (`Plan/specs/2026-11-22-live-location-design.md:121-124`; mã tại `volunteerService.ts:62-71`) — GT-05 tái dùng đúng cấu trúc trả về đó.

## 7. Hiệu chỉnh thời gian

`travelMatrixProvider` (Nấc 2, GT-11) mô tả ở bước 5. Hạn mức: Netlify 10 s/request nên gọi Matrix tối đa 1 lần/request với timeout 2,5 s; replan trong cron dùng cache là chính. Bảng so sánh:

| Nguồn | Độ chính xác nội thành | Chi phí | Giới hạn/ghi chú | Dùng khi |
|---|---|---|---|---|
| haversine × 1,4 (`distance.ts:11`) | sai lớn khi qua sông/cầu (Q7↔Q1, Bình Thạnh↔Q1), sai giờ cao điểm | 0 | không IO, tất định, dùng cho test | Nấc 1 mặc định; fallback mọi nấc |
| VietMap Matrix / Route v4 / TSP | bản đồ VN, có xe máy | 60.000 giao dịch miễn phí (trang chủ), tính theo giao dịch | TSP của VietMap có thể thay `bestOrder` cho >10 điểm nhưng mất tính tất định | Nấc 2 nguồn chính |
| Goong Distance Matrix | tốt ở VN, style đã dùng cho map app (`mapProvider.ts:108`) | gói miễn phí theo ngày | REST đơn giản | Nấc 2 dự phòng |
| Google Distance Matrix | tốt nhất, có `two-wheeler` | tính theo phần tử, đắt khi n² | chỉ để so sánh/kiểm chứng offline | không dùng runtime |

Tham số học dần (GT-23): từ `trip_metrics` so `planned_elapsed_s` với `actual_elapsed_s` theo quận và khung giờ → cập nhật `matching_detour_factor`/`matching_speed_kmh` theo zone trong `app_settings` (hiện là 1 giá trị toàn cục, `constants.ts:23-27`).

## 8. Xử lý sự cố

| Tình huống | Phát hiện | Hành động hệ thống | Thông báo cho ai | Ảnh hưởng KPI |
|---|---|---|---|---|
| Cửa hàng không xác nhận trong 10' | cron 15' / poll track thấy `awaiting_confirm` quá hạn | stop → `failed`, đơn con `cancelled`, `refundOrder` phần đó, replan (bước 6) | khách (push "1 tiệm không xác nhận, đã hoàn X đ"), partner (nhắc) | tăng `cancelled_stops`; không tính vào "tuyến khả thi" |
| Hết hàng khi khách tới | partner bấm "Hết hàng" hoặc quét QR báo thiếu | như trên, giữ thứ tự đã đi, `start` = vị trí hiện tại | khách, admin nếu >2 lần/tuần cùng cửa hàng | sai số ETA không tính chặng đó |
| Tuyến `feasible=false` lúc lập | `bestOrder` trả `feasible=false` | tách thành ≥2 chuyến theo deadline, trip → `split`; UI "Không kịp 1 lượt, chia 2 lượt?" | khách | tăng tỉ lệ tách (mục tiêu ≤8%) |
| Vi phạm chuỗi lạnh | `hold > holdMinutes` sau bước 2 | cooked tách chuyến riêng hoặc gợi ý bỏ món cooked | khách | KPI cooked ≤45' |
| Khách trễ | `now > deadline − 15'` và stop chưa `picked` | push nhắc; quá deadline → stop `skipped`, đơn con theo chính sách no-show hiện có (`pickup_deadline`, `no_show_at`) | khách, partner | p90 đặt→nhận |
| TNV mất tín hiệu > 5' | `live_locations.updated_at` cũ | chuyến về pool batching; không ai nhận trong 15' → chuyển `self`/hủy phần còn lại | TNV, charity, khách | tách chuyến, ETA |
| Matrix API lỗi/timeout | exception/2,5 s | fallback haversine, `matrix_source=haversine`, không chặn | log | sai số ETA tăng, theo dõi theo `matrix_source` |
| Khách hủy đơn tổng trước khi đi | API hủy | hủy mọi đơn con theo chính sách hủy từng đơn, trip `cancelled` | partner các cửa hàng | không tính |

## 9. KPI và cách đo

Nguồn chính là `trip_metrics` (057), đối chiếu `orders` và `gather_trip_stops.picked_at`.

| KPI | Công thức | Nguồn | Mục tiêu pilot 8 tuần | Cảnh báo |
|---|---|---|---|---|
| km/đơn con giảm | 1 − (Σ`planned_km` ÷ `orders_n`) ÷ (km trung bình 1 đơn lẻ đi-về cùng kỳ) | trip_metrics, orders | ≥30% | <15% |
| Đặt → nhận (`self`) | p50/p90 của `picked_at` cuối − `order_groups.created_at` | stops, order_groups | p50 ≤60', p90 ≤120' | p90 >150' |
| Tuyến khả thi | số trip `feasible_at_plan` ÷ tổng trip | trip_metrics | ≥92% | <85% |
| Tỉ lệ tách chuyến | trip `split` ÷ tổng | trip_metrics | ≤8% | >12% |
| Đơn ≥2 cửa hàng | order_groups có ≥2 đơn con ÷ tổng đơn (lẻ + tổng) | orders | ≥15% | <8% sau tuần 4 |
| Lượt Matrix/đơn tổng | Σ`matrix_calls` ÷ số order_groups | trip_metrics | ≤1,5 | >2 |
| Sai số ETA | p50 của \|`eta_arrive_at` − thời điểm quét QR\| theo stop | stops | ≤6' | >10' |
| Cooked ≤45' | stop cooked có `endAt − picked_at` ≤45' ÷ stop cooked | stops, trips | ≥95% | <90% |
| Replan/chuyến | Σ`replans` ÷ trip | trip_metrics | ≤0,5 | >1 |

Dashboard admin (GT-08): thẻ 9 KPI + biểu đồ 7 ngày, lọc theo `mode` và `matrix_source`.

## 10. Rủi ro, đánh đổi và câu hỏi cho chủ dự án

Rủi ro (Brief 4.5): pháp lý khi `runner` (MIO là bên vận chuyển thực phẩm: điều khoản, bảo hiểm, cooked chỉ cho từ thiện giai đoạn đầu); haversine sai qua sông/cầu → ưu tiên GT-11 sớm cho zone Q7↔Q1; `splitBetweenTwo` cap 10 điểm; 1 cửa hàng hủy làm xấu trải nghiệm → hoàn tiền tự động một phần; runner chỉ bật khi ≥3 TNV trực.

Phát hiện khi đọc mã, cần quyết:

1. **Ngưỡng detour 12' đã gồm đệm 10'** (ví dụ 5a): thực chất chỉ cho ~2' lái thêm và `proximity` ≈ 0 ở mọi ứng viên. Đề xuất: `extraMin` chỉ tính phút lái (`driveMinutes`, `distance.ts:16`), ngưỡng 8', **hoặc** giữ công thức và nâng `gather_max_detour_min` lên 18'. Chủ dự án chọn.
2. **"Deadline mềm" cho cooked** không đẩy điểm về cuối (mục 4 bước 2). Đề xuất quy tắc "cooked đi cuối" cho Nấc 1; Nấc 2 mới sửa `rankKey`. Cần xác nhận chấp nhận cooked luôn cuối kể cả khi làm tuyến dài hơn vài phút.
3. **Mode `self` không có dropoff**: kết thúc tại nhà (đi vòng) hay tại điểm cuối (tuyến hở)? Đề xuất mặc định về nhà nếu có địa chỉ, tuyến hở nếu không.
4. **Thêm cửa hàng sau thanh toán** (DoubleDash 15–20'): đề xuất không cho ở Nấc 1 vì MoMo gộp; chấp nhận?
5. **Hub pilot**: chọn 1–2 siêu thị `is_hub` ở Q7/Q1 và ai gom hàng về hub (TNV hay nhân viên siêu thị)?
6. **Brief nói RPC geo ở 007** nhưng file chỉ có index; GT-04 sẽ tái dùng bounding box TS. Nếu muốn RPC SQL (nhanh hơn với nhiều cửa hàng) cần thêm vào 048.

## 11. Lộ trình GT-01 → GT-24

| ID | Tên | Nấc | Effort | Phụ thuộc | Tiêu chí nghiệm thu | File/module tái dùng | SQL/API |
|---|---|---|---|---|---|---|---|
| GT-01 | Migration chuyến gom | 1 | M | – | 048 chạy 2 lần không lỗi, có `SET LOCAL lock_timeout`, test `ci-verify-sql` pass | `046_volunteer_sessions_and_account_deletion.sql` (mẫu) | 048 |
| GT-02 | `orderGroupService.createGroup` + giỏ nhiều cửa hàng | 1 | L | GT-01 | giỏ 3 cửa hàng → 1 `order_groups` + 3 đơn con + 1 MoMo; đơn lẻ cũ không đổi; test unit đơn tổng | `orderService.ts` (hàm tạo đơn 1 cửa hàng), `cartService.ts`, `App/src/context/CartContext.tsx`, `cartOrderClient.ts` | `POST /orders/groups`, `GET /orders/groups/:id` |
| GT-03 | `core/routing/gather.ts` + API plan | 1 | M | GT-02 | ví dụ 5b tái hiện đúng thứ tự và ETA ±1 s trong test; cooked cuối; `plan` lưu `gather_trips` | `order.ts` `bestOrder/estimateRoute`, `distance.ts`, `constants.ts` | `POST /orders/groups/:id/plan` |
| GT-04 | Gợi ý ghé thêm | 1 | M | – | ví dụ 5a trả B với extraMin 11,9'; <300 ms | `catalogService.ts` bounding box, `score.ts combineScore` | `GET /catalog/nearby-addons` |
| GT-05 | Bản đồ tuyến app | 1 | L | GT-03 | polyline + marker số + ETA + fallback danh sách; nút Google/Apple Maps mở đúng waypoint | `mapProvider.ts buildMapHtmlDocument`, `links.ts routeDirectionsLinks`, `volunteerService.ts:62-71` | `GET /trips/:id/track` |
| GT-06 | Sự cố & replan | 1 | M | GT-03 | 8 tình huống mục 8 có test; `plan_version` tăng; hoàn tiền đơn con | `ledgerService.refundOrder`, `orderAutomationService` | cron job |
| GT-07 | Mode friend/hub | 1 | S | GT-02, W3 | link lấy hộ mở chuyến không cần đăng nhập; hub hiện là điểm cuối | `order_receiver` (020) | `POST /orders/:id/handoff-link` |
| GT-08 | `trip_metrics` + dashboard admin | 1 | S | GT-03 | 9 KPI mục 9 hiển thị, lọc mode | `Web/FE/admin/core/poll.js` (vòng lặp) | 057 |
| GT-11 | `travelMatrixProvider` | 2 | M | GT-03 | cache hit ≥70% sau tuần 1; fallback khi timeout; `matrix_source` ghi đúng | `distance.ts` (fallback), `order.ts hubKm/hubTravelMin` | 048 (`travel_matrix_cache`) |
| GT-12 | Batching + `splitBetweenTwo` + fairness + mode runner | 2 | L | GT-11, ≥3 TNV/zone | ví dụ 5c tái hiện đúng kết quả engine (TNV1 {P1,P2,P3,P6} 96,3', TNV2 {P4,P5,P7} 97,4', khóa `[0,0,5847,11625,31121]`) trong test; cron thêm job < 3 s; cap 4 chuyến/ngày | `split.ts`, `automation-cron.ts`, `locationService.ts` | 057 (`trip_batches`) |
| GT-13 | Adapter VROOM | 2 | L | GT-12 | >10 điểm trả tuyến ≤ 2 s qua container Nấc 2 | `split.ts` (so sánh kết quả) | – |
| GT-14 | Khách sỉ need business + D+1 | 2 | M | GT-02, W5 | nhu cầu business ra 3 phương án; chọn → đơn tổng giá sỉ | `propose.ts proposePlans/rematch`, `matchingService.ts` | 052, `POST /wholesale/needs`, `GET /wholesale/needs/:id/proposals`, `POST /wholesale/needs/:id/accept` |
| GT-15 | Theo dõi realtime | 2 | M | GT-05 | vị trí runner cập nhật ≤60 s không poll | `live_locations` (039), Supabase Realtime | – |
| GT-21 | PostGIS | 3 | L | Nấc 2 | truy vấn bán kính < 50 ms với 10k cửa hàng | `catalogService.ts` | migration mới |
| GT-22 | Shipper thương mại dự phòng | 3 | XL | GT-12 | tạo đơn Ahamove/Grab Express khi không có TNV | – | API mới |
| GT-23 | Học detourFactor/speed theo quận/giờ | 3 | M | GT-08 | sai số ETA p50 giảm ≥30% so Nấc 2 | `constants.ts travelConfigFrom`, `trip_metrics` | `app_settings` theo zone |
| GT-24 | Hub lạnh + slot định kỳ | 3 | L | GT-07, W8 | cooked qua hub lạnh ≤45' tổng; slot tuần | `pickup_slots` (053) | 053 mở rộng |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `D:\MIO\Web\BE\src\core\routing\order.ts` | `bestOrder` (:367), `estimateRoute` (:374), `RouteStop` (:30-42), `RoutePlan` (:76-96), `rankKey` (:238-246), exact/heuristic (:261, :335) |
| `D:\MIO\Web\BE\src\core\routing\split.ts` | `splitBetweenTwo` (:34), `MAX_SPLIT_STOPS` (:11), khóa 2 TNV (:49-55) |
| `D:\MIO\Web\BE\src\core\routing\constants.ts` | `DEFAULT_TRAVEL_CONFIG` (:16-20), khóa `app_settings` (:23-27), `MAX_EXACT_STOPS` (:30), `travelConfigFrom` (:48) |
| `D:\MIO\Web\BE\src\core\routing\distance.ts` | `haversineKm` (:6), `roadKm` (:11), `driveMinutes` (:16), `travelMinutes` (:24) |
| `D:\MIO\Web\BE\src\core\routing\links.ts` | `routeDirectionsLinks` (:60), `GOOGLE_MAX_WAYPOINTS` (:11), Google/Apple URL (:28, :42) |
| `D:\MIO\Web\BE\src\core\matching\score.ts` | `combineScore` (:56), `urgencyScore` (:37), `proximityScore` (:42), `trustScoreNorm` (:52) cho gợi ý ghé thêm |
| `D:\MIO\Web\BE\src\core\matching\propose.ts` | `proposePlans` (:429), `rematch` (:541) cho khách sỉ |
| `D:\MIO\Web\BE\src\core\matching\constants.ts` | `ALGORITHM_VERSION` (:6), `MATCH_LIMITS` (:34-39) |
| `D:\MIO\Web\BE\src\core\labels\index.ts` | `LABEL_THRESHOLDS_V1` (:13-17) cooked/fresh/packaged để tính urgency và hold |
| `D:\MIO\Web\BE\src\services\orderService.ts` | chặn nhiều cửa hàng (:176-179) giữ cho đường cũ; `getOwnedStoreIds` (:120, :739) cho partner |
| `D:\MIO\Web\BE\src\services\ledgerService.ts` | `refundOrder` (:165) hoàn tiền đơn con khi stop `failed` |
| `D:\MIO\Web\BE\src\services\locationService.ts` | `THROTTLE_MS` 55 s (:61), `customerEta` partner chỉ thấy ETA (:442-443) |
| `D:\MIO\Web\BE\src\services\volunteerService.ts` | mẫu trả `ordered_stops + directions` bằng `bestOrder` + `routeDirectionsLinks` (:62-71) |
| `D:\MIO\Web\BE\src\services\catalogService.ts` | bounding box "gần tôi" (:158-163) cho `nearby-addons` |
| `D:\MIO\Web\BE\functions\automation-cron.ts` | handler (:10), mẫu job có `track` + try/catch (:25-43); lịch `netlify.toml:101-102` |
| `D:\MIO\Web\BE\src\services\orderAutomationService.ts` | `run` (:152) mẫu cho job `gather_batch` |
| `D:\MIO\App\src\services\mapProvider.ts` | `buildMapHtmlDocument` (:237), fallback danh sách (:253-310), `.mio-pin` (:328), `assertNoDirectOsmTiles` (:37), `buildDirectionsUrl` (:160) |
| `D:\MIO\App\src\context\CartContext.tsx`, `D:\MIO\App\src\services\cartOrderClient.ts` | giỏ nhiều cửa hàng, gọi `POST /orders/groups` |
| `D:\MIO\App\app\(buyer)\cart.tsx`, `D:\MIO\App\app\order\[id]\index.tsx`, `D:\MIO\App\app\(volunteer)\index.tsx`, `D:\MIO\App\app\(volunteer)\task\[id].tsx`, `D:\MIO\App\app\(partner)\index.tsx`, `D:\MIO\App\app\(partner)\scan.tsx` | màn hình gắn bản đồ tuyến / ETA / quét QR đơn con |
| `D:\MIO\App\src\services\volunteerBackgroundGps.ts`, `volunteerProofQueue.ts`, `offlineQrCache.ts` | GPS nền, hàng đợi ảnh, QR offline cho từng đơn con |
| `D:\MIO\System\database\User\046_volunteer_sessions_and_account_deletion.sql` | mẫu migration idempotent cho 048/057 |
| `D:\MIO\System\database\User\007_store_geo_nearby_deals.sql` | index geo (:4-10); không có RPC |
| `D:\MIO\Plan\specs\2026-11-22-live-location-design.md` | §5.6 (:121-124) tuyến TNV, quyền riêng tư partner |

## Nguồn tham khảo

- https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/
- https://grab.com/sg/inside-grab/stories/grabx-grabfood-for-one
- https://www.grab.com/vn/en/blog/driver/ghepdongrabfoodvagrabmart/
- https://www.grab.com/sg/inside-grab/stories/cutting-down-wait-times-delivery-drivers/
- https://www.analyticscapstone.mit.edu/s/Grab_Gabriel_Afriat_Mariana_Suarez.pdf
- https://about.doordash.com/en-us/news/introducing-doubledash-a-new-way-to-shop-multiple-stores-in-one-order
- https://help.doordash.com/en-ca/consumers/article/doubledash
- https://www.supermarketnews.com/grocery-trends-data/instacart-launches-queued-batches-multi-store-add-ons-
- https://company.instacart.com/shoppers/access-batches
- https://help.olioapp.com/article/369-how-to-claim-a-tesco-collection
- https://olio.helpscoutdocs.com/article/756-save-me-collections
- https://maps.vietmap.vn
- https://maps.vietmap.vn/docs/map-api/tsp/
- https://maps.vietmap.vn/docs/map-api/route-version/route-v4/
- https://docs.goong.io/rest/
- https://developers.google.com/maps/documentation/distance-matrix/usage-and-billing?authuser=8
- https://github.com/vroom-project/vroom
