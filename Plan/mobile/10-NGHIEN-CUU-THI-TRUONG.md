# Nghiên cứu thị trường cho Mobile App MIO

> Phiên bản: 1.0 · Ngày: 2026-12-01 · Trạng thái: Đề xuất · Thuộc bộ: Plan/mobile/

## 1. Phương pháp và giới hạn

Tài liệu tổng hợp từ nguồn công khai (trang chính thức, báo chí, trang trợ giúp, kho ứng dụng) tính đến tháng 12/2026. Mục đích: rút bài học cho thiết kế app MIO, không phải báo cáo phân tích thị trường đầy đủ.

Giới hạn cần nhớ:
- Nhiều số liệu đối thủ là của 2019–2025, có thể đã cũ; số liệu Telio là số cũ.
- Phần lớn là số liệu do chính doanh nghiệp công bố (vendor), chưa kiểm chứng độc lập.
- Chưa phỏng vấn người dùng hay cửa hàng Việt Nam. Mọi "bài học" là giả thuyết cần kiểm chứng trong pilot.
- Chỉ dùng số liệu có trong nguồn đã thu thập; chỗ nguồn không nêu thì ghi "chưa có".

## 2. Bảng A: Đối thủ cận hạn và cứu thực phẩm

| Đối thủ | Mô hình và cách kiếm tiền | Tính năng nổi bật | Số liệu | Bài học cho MIO | Nguồn |
|---|---|---|---|---|---|
| Too Good To Go | Túi bất ngờ (Surprise Bag) giá tối đa ½ giá gốc; cách thu phí chưa có trong nguồn đã thu thập | Ask-a-Friend (nhờ người khác lấy hộ); Category Tiles (groceries, meals, local gems); Grocery Bags với Whole Foods (11/2026) | Xem trang press | Túi bí mật giải quyết hàng lẻ không cần SKU (W1). Lấy hộ là tính năng nhỏ, dễ làm (W3). Chia tile theo nhóm giúp khám phá nhanh | TGTG press; How to collect; App Store |
| Flashfood | Bán thực phẩm cận hạn khoảng 50% giá, thanh toán trong app, nhận tại khu Flashfood Zone; trả tiền cho cửa hàng hàng tháng | Nhân viên quét barcode dưới 30 giây, 10 món mỗi lượt, OCR hạn dùng, cân; onboard danh mục từ phần mềm kho; tích hợp loyalty | Loblaw tiết kiệm 238 triệu USD; EBIT của nhà bán lẻ tăng 3–5% (số của vendor) | Công việc của nhân viên quầy phải cực nhanh: "Quét là xong" (W6). Danh mục tham chiếu sẵn (`reference_products`) thay cho nhập tay. Điểm nhận chung kiểu Zone chính là chế độ `hub` | Flashfood grocers; Partner app press; Scandit; one-pager; TechCrunch 2024; Loblaw; FoodNavigator |
| Olio | Mạng lưới tình nguyện viên (Food Waste Heroes) thu gom từ doanh nghiệp theo slot định kỳ hoặc một lần | Slot chỉ hiện trong bán kính; bỏ nhận, bỏ qua, đổi slot; khoảng 20% slot ế được chuyển sang Save Me | 150 nghìn tình nguyện viên; 160 nghìn lượt thu mỗi tháng; 120 triệu bữa ăn sau 10 năm | Slot cố định hàng tuần giữ chân TNV (W8). Slot ế cần cơ chế cứu (thưởng x2, đẩy sang kênh khác) | Olio Heroes; Tesco slots; Save Me; 10 năm; IGD |
| Karma | Chợ thực phẩm dư, thu 25% mỗi giao dịch, cửa hàng tham gia miễn phí | Kết nối thực phẩm dư với người mua giá thấp | Phí 25% (TechCrunch) | Miễn phí tham gia hạ rào cản cửa hàng nhỏ; hoa hồng theo giao dịch dễ giải thích | EU Circular Economy; TechCrunch |
| Replate, Phenix, Full Harvest | Các giải pháp quản lý thực phẩm dư (quyên góp, bán lại, nông sản xấu mã) | Chi tiết chưa thu thập đủ trong nguồn | Chưa có | Chỉ ghi nhận có tồn tại; chưa rút bài học riêng | StartUs Insights; Startup Savant; Olio B2B |

## 3. Bảng B: B2B và bán sỉ

| Đối thủ | Cơ chế đặt hàng sỉ | Thanh toán | Bài học cho tệp khách sỉ MIO | Nguồn |
|---|---|---|---|---|
| TGTG Parcels | Bán sỉ từ nhà sản xuất hoặc bán buôn, giao tận nơi sau 1–5 ngày, hàng khô | Chưa có trong nguồn | Hàng khô giao chậm phù hợp kho trung tâm, MIO chưa có kho nên không theo hướng này | Parcels; New Food Magazine; Food & Drink Technology; Platform B2B |
| Choco | Order guide theo danh mục, đặt lại, đa chi nhánh, nhắc đặt hàng, xác nhận giao, chat; miễn phí cho nhà hàng | Chưa có trong nguồn | Đặt lại một chạm và order guide là lõi của W5; nhắc đặt hàng đúng nhịp | Choco restaurants; suppliers; TechCrunch 2019 |
| VinShop/OneShop | Nhập hàng sỉ cho tạp hóa, gom nhu cầu để có giá tốt | Chuyển khoản hoặc COD | Khách sỉ Việt quen COD và chuyển khoản, cần hỗ trợ công nợ | App Store OneShop; KrASIA |
| Telio | Nền tảng B2B cho tạp hóa nhỏ | Chưa có trong nguồn | Đại lý nhỏ chấp nhận đặt hàng qua app: khoảng 35 nghìn đại lý ở 26 tỉnh (số cũ) | Công Thương; VnEconomy |
| Bách Hóa Xanh combo hàng thùng | Combo hàng thùng giá sỉ theo đợt khuyến mãi | Chưa có trong nguồn | Có cầu mua thùng giá sỉ ở bán lẻ Việt Nam: giá thùng là điểm vào hợp lý | Báo Hà Tĩnh |

## 4. Bảng C: Gom nhiều cửa hàng và giao hàng

| Đối thủ | Cơ chế | Giới hạn | Bài học cho MIO | Nguồn |
|---|---|---|---|---|
| GrabMore | Từ quán chính, gợi ý quán gần, cùng một checkout, không thêm phí, một tài xế lấy cả hai; nếu không được thì tách thành hai chuyến | Chỉ ghép quán gần | Mẫu cho gợi ý "ghé thêm" (GT-04) và cơ chế tự tách chuyến | Grab GrabMore |
| GrabFood for One | Giao chậm hơn để ghép tuyến | Đổi thời gian lấy giá thấp | Khách chấp nhận chờ lâu hơn nếu rẻ hơn | Grab GrabFood for One |
| Ghép đơn GrabFood+GrabMart (VN 2025) | Tài xế nhận ghép đơn hai dịch vụ; HN 31/3, HCM 30/6, các tỉnh 11/8/2025 | Dành cho tài xế | Thị trường Việt đã quen ghép đơn | Grab VN blog |
| Grab dispatch just-in-time | Điều phối tài xế sát giờ món sẵn sàng để giảm chờ | Cần dự đoán thời gian chuẩn bị | `readyAt` của từng cửa hàng phải chính xác | Grab dispatch |
| DoorDash DoubleDash | Thêm một cửa hàng gần trong 15–20 phút sau checkout; ưu tiên một Dasher, tách hai nếu ảnh hưởng độ tươi | Chỉ +1 cửa hàng | Giới hạn nhỏ giúp tuyến luôn khả thi; độ tươi là lý do tách chuyến | DoorDash news; FAQ |
| Instacart | Multi-store add-ons, queued batches; batch theo khoảng cách; TSP trong cửa hàng | Dành cho shopper | Batching theo cụm gần, tuyến trong cửa hàng là bài toán TSP nhỏ | Supermarket News; shopper community; access-batches; tooling; IEEE Spectrum |
| ShopeeFood đơn nhóm | Nhiều người cùng chọn món, trả riêng, trong một đơn | Chưa có trong nguồn | Mẫu cho đơn nhóm (W4) | Sapo |
| beFood bộ sưu tập | Bộ sưu tập ăn uống cá nhân hóa | Chưa có | Gợi ý theo sở thích tăng khám phá | BrandsVietnam |

## 5. Bảng D: Công cụ thuật toán và bản đồ

| Công cụ | Vai trò | Dùng ở | Nguồn |
|---|---|---|---|
| Engine TS hiện có (`bestOrder`, `splitBetweenTwo`) | Tuyến đến 5 điểm chính xác, 6–10 điểm heuristic | Nấc 1 | Mã nguồn |
| VROOM (pyvroom) | Bộ giải VRP/PDPTW nguồn mở cho trên 10 điểm hoặc trên 2 TNV | Nấc 2 (GT-13) | VROOM; pyvroom |
| ALNS (Ropke và Pisinger) | Nền tảng học thuật cho pickup-delivery có cửa sổ thời gian | Tham khảo cho Nấc 2–3 | Ropke-Pisinger; arXiv 2401.03386 |
| VietMap (TSP, Route v4, Matrix) | Ma trận khoảng cách; trang chủ ghi 60.000 giao dịch miễn phí | Nấc 2 (GT-11) | VietMap docs; trang chủ |
| Goong | Distance Matrix dự phòng | Nấc 2 | Goong REST |
| Google Distance Matrix | Chỉ để so sánh giá | Không chọn | Google pricing |

Tổng quan nhà cung cấp bản đồ Việt Nam: bài của Track-Asia.

## 6. Bảng E: UX, gamification và công nghệ Expo

| Chủ đề | Quan sát | Áp dụng | Nguồn |
|---|---|---|---|
| Streak ngưỡng thấp | SaveFresh dùng streak; 1 hành động mỗi ngày đủ giữ nhịp | W9 | App Store SaveFresh |
| Dashboard tiết kiệm | PantryWise hiển thị số liệu tiết kiệm | Impact dashboard (W9) | App Store PantryWise |
| Badge, điểm thưởng | Remy (RemyCoin) tuyên bố hiệu quả. Đây là claim của vendor, chưa kiểm chứng | Chỉ tham khảo | The Grocer |
| Gamification giảm lãng phí | Có luận văn đánh giá tác động; kết luận cần đọc kỹ trước khi dựa vào | Tham khảo | IADT |
| App ngoài loyalty | Nhà bán lẻ mở rộng app vượt khỏi tích điểm | Định vị app | IGD |
| Expo SDK 54 | Bản trung gian trước SDK 55 (chi tiết xem `50-KY-THUAT-VA-HA-TANG.md`) | App hiện ở SDK 52 | Expo SDK 54 |
| Expo SDK 55 | Chỉ New Architecture | Mục tiêu nâng cấp A1 | Expo SDK 55; New Architecture; upgrade guide |
| Expo Router v6 | Native tabs | Tab thật cho app | Expo Router v6 |

## 7. Thị trường Việt Nam

| Chỉ số | Số liệu | Nguồn |
|---|---|---|
| Thực phẩm thừa mỗi năm | Hơn 8 triệu tấn | VnBusiness |
| Bách Hóa Xanh | Khoảng 4.300 cửa hàng | Tiền Phong |
| WinMart | Thêm 764 cửa hàng | VnExpress |
| Food Bank Việt Nam | Hải Phòng là thành viên thứ 25; hợp tác MM Mega Market | Vietnam News; Nhân Dân |
| ShopeeFood và GrabFood | Khoảng 90% thị phần giao đồ ăn | VnExpress |
| GMV giao đồ ăn 2025 | 2,1 tỷ USD | VnExpress |

Tham khảo thêm: xu hướng mua đồ giảm giá (VnEconomy), lưu ý khi săn hàng cận date (SGGP), chống lãng phí bằng công nghệ số (SGGP), mô hình ngân hàng thực phẩm Đồng Nai (Nhân Dân), Policy Atlas Việt Nam (Global FoodBanking).

**Khoảng trống MIO:**
1. Chưa có app nào ở Việt Nam, trong nguồn đã thu thập, bán thực phẩm cận hạn kèm nhãn độ tươi và chuyển phần dư sang từ thiện cùng một luồng.
2. Hai nền tảng ShopeeFood và GrabFood chiếm khoảng 90% thị phần giao đồ ăn (VnExpress); trong các nguồn đã tra chưa thấy kênh riêng cho hàng cận hạn của siêu thị và cửa hàng nhỏ.
3. Hệ thống ngân hàng thực phẩm có mạng lưới nhưng thiếu công cụ số cho cửa hàng và tình nguyện viên.
4. Khách sỉ (tổ chức, quán ăn) chưa có kênh mua hàng cận hạn số lượng lớn.

Đây là nhận định từ nguồn đã đọc, chưa phải khảo sát thị trường đầy đủ.

## 8. Tổng hợp

### 8.1 Mười ý tưởng đưa vào app

| # | Ý tưởng | Học từ | Ánh xạ |
|---|---|---|---|
| 1 | Túi bí mật giá cố định | TGTG, Karma | W1 |
| 2 | Quét barcode, OCR hạn, 10 món mỗi lượt | Flashfood | W6 |
| 3 | Lấy hộ bằng link | TGTG Ask-a-Friend | W3 |
| 4 | Đơn nhóm | ShopeeFood | W4 |
| 5 | Chế độ khách sỉ với order guide, đặt lại | Choco, OneShop | W5 |
| 6 | Slot thu gom định kỳ, thưởng x2 khi ế | Olio | W8 |
| 7 | Streak ngưỡng thấp, dashboard tiết kiệm | SaveFresh, PantryWise | W9 |
| 8 | Gợi ý thêm cửa hàng gần, cùng checkout | GrabMore, DoubleDash | Chuyến gom (GT-04) |
| 9 | Tự tách chuyến khi tuyến không khả thi | GrabMore, DoubleDash | Chuyến gom (GT-06) |
| 10 | Điểm nhận chung tại siêu thị lớn | Flashfood Zone | Chuyến gom (GT-07, mode `hub`) |

### 8.2 Năm ý tưởng cố tình không làm

| # | Ý tưởng | Lý do |
|---|---|---|
| 1 | Parcels kho trung tâm (kiểu TGTG) | MIO chưa có kho và chuỗi lạnh; không hợp quy mô pilot |
| 2 | Shipper thương mại ngay từ đầu | Rủi ro pháp lý và vận hành; để Nấc 3 (GT-22) |
| 3 | Thu phí giao từ TNV | TNV là tình nguyện; chỉ thu phí khi dùng Ahamove hoặc Grab Express |
| 4 | Dùng Google Distance Matrix | Chỉ để so sánh giá; ưu tiên VietMap và Goong |
| 5 | Gamification điểm tiền (kiểu RemyCoin) | Hiệu quả chỉ là claim của vendor, chưa kiểm chứng; MIO giữ streak ngưỡng thấp |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `Web/BE/src/core/routing/order.ts` | `bestOrder`: tuyến tối ưu cho chuyến gom |
| `Web/BE/src/core/routing/split.ts` | `splitBetweenTwo`: tách tuyến cho 2 TNV |
| `Web/BE/src/core/routing/constants.ts` | Hằng số detourFactor, tốc độ, buffer |
| `Web/BE/src/core/routing/links.ts` | Link chỉ đường Google/Apple |
| `Web/BE/src/core/matching/score.ts` | Chấm điểm gợi ý (gần, gấp, uy tín) |
| `Web/BE/src/core/matching/propose.ts` | Đề xuất phương án cho khách sỉ |
| `Web/BE/src/core/labels/index.ts` | Nhãn độ tươi Đỏ/Vàng |
| `Web/BE/src/services/orderService.ts` | Chỗ chặn đơn nhiều cửa hàng cần mở cho nhóm |
| `Web/BE/functions/automation-cron.ts` | Job cron cho batching và giờ vàng |
| `App/src/services/mapProvider.ts` | Mở rộng bản đồ có tuyến |
| `App/src/services/offlineQrCache.ts` | Nền tảng cho hàng đợi ngoại tuyến |
| `App/src/services/volunteerProofQueue.ts` | Mẫu hàng đợi ảnh ngoại tuyến |
| `App/src/theme/tokens.ts` | Màu nhãn và theme dùng chung |
| `App/app.config.ts` | Cấu hình biến thể app |
| `System/data-scraper/data/bulk-1000-20261116-v2/products.csv` | Nguồn nạp `reference_products` cho W6 |
| `Plan/TASKS.md` | Lộ trình scale Nấc 1–3 |

## Nguồn tham khảo

- https://www.toogoodtogo.com/en-us/press
- https://toogoodtogo.com/how-to-collect-too-good-to-go
- https://www.toogoodtogo.com/en-gb/surplus-food-parcels
- https://toogoodtogo.com/b2b/business-solution
- https://apps.apple.com/app/1060683933
- https://www.newfoodmagazine.com/news/245387/too-good-to-go-launches-parcels-to-tackle-food-waste-at-manufacturing-stage/
- https://www.foodanddrinktechnology.com/?p=55731
- https://flashfood.com/grocers
- https://flashfood.com/en/press/Flashfood-Launches-Flashfood-For-Partners-a-New-App-for-Grocers
- https://www.scandit.com/resources/case-studies/flashfood/
- https://hub.flashfood.com/hubfs/ShrinkLessGrowMore_1Pager-a02.pdf?hsLang=en
- https://techcrunch.com/2024/07/23/flashfood-grocery-app-expands-to-more-stores-independent-grocers
- https://www.loblaw.ca/en/reduce-waste-save-money
- https://www.foodnavigator.com/Article/2022/04/07/flashfood-helps-retailers-boost-ebit-3-5-drive-store-traffic-by-connecting-shoppers-to-would-be-wasted-food/
- https://help.olioapp.com/article/476-food-waste-heroes-start-or-stop-collecting-food-from-a-business
- https://help.olioapp.com/article/369-how-to-claim-a-tesco-collection
- https://olio.helpscoutdocs.com/article/756-save-me-collections
- https://olioapp.com/business/2025/07/16/looking-back-at-10-years-of-olio-and-120-million-meals-rescued/
- https://www.igd.com/articles/olios-food-waste-heroes-programme
- https://circulareconomy.europa.eu/platform/en/good-practices/karma-connects-surplus-food-consumers-lower-price
- https://techcrunch.com/?p=1690409
- https://www.startus-insights.com/innovators-guide/discover-5-top-surplus-food-management-solutions/
- https://startupsavant.com/startups-addressing-food-waste-and-hunger
- https://olioapp.com/business/?p=2064
- https://choco.com/restaurants
- https://choco.com/us/stories/suppliers/grow-your-business
- https://techcrunch.com/2019/10/28/choco-raises-33-5m-to-bring-restaurants-and-suppliers-a-modern-ingredient-ordering-platform
- https://apps.apple.com/vn/app/oneshop-nh%E1%BA%ADp-h%C3%A0ng-gi%C3%A1-t%E1%BB%91t/id1477309624
- https://kr-asia.com/vingroup-app-digitizes-mom-and-pop-shops-in-vietnam
- https://congthuong.vn/b2b-platform-telio-raises-a-us25-million-series-a-round-to-power-vietnams-small-retailers-188690.html
- https://vneconomy.vn/nhieu-thuong-hieu-tang-doanh-thu-va-thi-truong-nho-san-b2b-telio.htm
- https://baohatinh.vn/tv/cach-san-combo-hang-thung-gia-si-tai-bach-hoa-xanh-tu-ngay-2905-den-3105-46668.html
- https://www.grab.com/inside-grab/stories/grabx-grab-more-low-delivery-fees/
- https://grab.com/sg/inside-grab/stories/grabx-grabfood-for-one
- https://www.grab.com/vn/en/blog/driver/ghepdongrabfoodvagrabmart/
- https://www.grab.com/sg/inside-grab/stories/cutting-down-wait-times-delivery-drivers/
- https://about.doordash.com/en-us/news/introducing-doubledash-a-new-way-to-shop-multiple-stores-in-one-order
- https://help.doordash.com/en-ca/consumers/article/doubledash
- https://www.supermarketnews.com/grocery-trends-data/instacart-launches-queued-batches-multi-store-add-ons-
- https://company.instacart.com/shopper-community/queued-batches-and-more-about-add-ons-to-keep-earning
- https://company.instacart.com/shoppers/access-batches
- https://company.instacart.com/tech-innovation/tooling-to-find-more-items-more-quickly
- https://spectrum.ieee.org/the-algorithms-that-make-instacart-roll
- https://www.sapo.vn/blog/don-nhom-shopee-food
- https://e.vnexpress.net/news/business/data-speaks/shopeefood-and-grabfood-dominate-vietnam-s-food-delivery-market-with-90-share-4911896.html
- https://e.vnexpress.net/news/business/data-speaks/vietnamese-spend-2-1b-on-food-delivery-in-2025-5011109.html
- https://www.brandsvietnam.com/congdong/topic/344053-befood-ra-mat-tinh-nang-bo-suu-tap-an-uong-ca-nhan
- https://github.com/vroom-project/vroom
- https://pypi.org/project/pyvroom/
- https://pubsonline.informs.org/stoken/default+domain/EC-trans/pdf/10.1287/trsc.1050.0135
- https://arxiv.org/pdf/2401.03386
- https://maps.vietmap.vn/docs/map-api/overview
- https://maps.vietmap.vn/docs/map-api/tsp/
- https://maps.vietmap.vn
- https://docs.goong.io/rest/
- https://developers.google.com/maps/documentation/distance-matrix/usage-and-billing?authuser=8
- https://track-asia.com/sg/news/news/top-10-maps-api-providers-for-vietnam-international-local-options
- https://www.thegrocer.co.uk/news/kitchen-assistant-app-launches-remycoin-to-turn-sustainability-into-a-game/710048.article
- https://apps.apple.com/us/app/savefresh/id6760625129
- https://apps.apple.com/app/id6759767806
- https://cartlann.iadt.ie/archive/evaluation-impact-gamification-and-digital-nudges-household-food-waste-reduction
- https://www.igd.com/articles/how-retailers-are-taking-their-apps-beyond-loyalty-discounts/73720
- https://expo.dev/changelog/sdk-54
- https://expo.dev/changelog/sdk-55
- https://docs.expo.dev/guides/new-architecture
- https://expo.dev/blog/expo-router-v6
- https://expo.dev/blog/expo-sdk-upgrade-guide
- https://www.sggp.org.vn/luu-y-khi-san-hang-can-date-post867280.html
- https://www.sggp.org.vn/chong-lang-phi-thuc-pham-thoi-cong-nghe-so-post494193.html
- https://vnbusiness.vn/loay-hoay-voi-kho-vang-thuc-an-thua.html
- https://vneconomy.vn/mua-thuc-pham-sale-xu-huong-tiet-kiem-lan-rong-toan-cau.htm
- https://tienphong.vn/cuoc-chien-ban-le-cuoi-nam-cua-hang-tien-loi-ap-sat-tiem-tap-hoa-post1890549.tpo
- https://vnexpress.net/sieu-thi-mini-mo-rong-lua-chon-mua-sam-dip-tet-5039527.html
- https://vietnamnews.vn/society/1732705/hai-phong-becomes-25th-member-of-vietnam-food-bank-network.html
- https://nhandan.vn/post-911420.html
- https://nhandan.vn/ocop/ra-mat-mo-hinh-ngan-hang-thuc-pham-tai-dong-nai-post960619.html
- https://atlas.foodbanking.org/wp-content/uploads/2024/10/Food-Donation-Policy-Atlas_Viet-Nam-Executive-Summary_Translated.pdf
