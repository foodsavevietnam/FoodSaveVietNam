# Khảo sát nguồn FoodSave — 15/11/2026

Phạm vi: duyệt trực tiếp trang chủ, robots, danh mục và sản phẩm mẫu; chạy bộ thu thập cục bộ
với mẫu nhỏ. Đây là đánh giá kỹ thuật tại một thời điểm, không phải cam kết website cho phép
khai thác lại hoặc khả dụng liên tục.

## Kết quả theo nguồn

### WinMart

- Danh mục mẫu: `https://winmart.vn/gia-sieu-re--c114?storeCode=1535`.
- Danh mục phụ quan sát từ menu: `sua-tuoi--c0133`, `gao-nong-san-kho--c0120`, `mi--c01145`.
- Link sản phẩm: `a[href*='/products/'][href*='storeCode=1535']`.
- HTTP danh mục chỉ có shell; browser tiêu chuẩn render được sản phẩm, không gặp challenge.
- Trang mẫu: `https://winmart.vn/products/oppa-mi-an-lien-bo-ham-65g--s10198099?storeCode=1535&storeGroupCode=1998`.
- Selector ổn định tương đối: `.product-info h1`, `.line-throught`, `.fs-15`,
  `.product-info > p` cho Barcode; thông tin/HSD/bảo quản nằm trong `.product-description`.
- Mẫu hiển thị giá thùng nhưng mô tả khối lượng 65g/gói; giữ `variant_name` riêng.
- Không lấy `max=99` của input làm giới hạn mua vì có thể chỉ là giới hạn giao diện.
- robots: `Disallow: /_next/`; không cào bundle/route `_next` trực tiếp.
- Đã chạy 2 sản phẩm. Chưa xác minh tên cửa hàng 1535 hoặc so sánh hai cửa hàng.
  Vì vậy chỉ ghi nhận một source có store context, không tuyên bố nhiều chi nhánh độc lập.

### Co.op Online

- Duyệt menu thấy các danh mục `/c/rau-cu-trai-cay`, `/c/gia-vi-gao-thuc-pham-kho`,
  `/c/sua-san-pham-tu-sua`, `/c/thit-trung-hai-san`.
- Danh mục có `.product-card a[sku][href*='--s']`, dữ liệu ItemList và Product trên trang chi tiết.
- Trang mẫu: `https://cooponline.vn/cai-ngot-da-lat-coop-select-300g-tnx--s250100785`.
- Product JSON-LD có SKU nội bộ, brand, giá, category, trọng lượng, bảo quản và HSD.
  Không tự đồng nhất SKU hiển thị của nhà bán với SKU nội bộ trong schema.
- Giá gốc có thể chỉ xuất hiện ở thẻ danh mục. Chỉ lấy từ đúng card khi giá bán khớp trang chi tiết.
- UI có “Chọn siêu thị giao hàng”, nhưng chưa xác minh dữ liệu độc lập theo cửa hàng.
- robots cấm checkout/login/account/search, không cấm danh mục/sản phẩm mẫu.
- Đã chạy 3 sản phẩm, có so sánh giá và thông tin mô tả. Một source catalog mặc định.

### GO! Online

- Menu công khai có 27 danh mục; mẫu `/categories/thit-heo-i.87`,
  `/categories/rau-cu-nam-i.79`, `/categories/sua-cac-loai-i.81`.
- Product link: `article a[href*='/product/']`, có JSON-LD Product trên trang chi tiết.
- Trang mẫu: `https://sieuthi-go.vn/product/thit-ba-roi-heo-rut-suon-go-vietgap-500g-11914-i.1355095`.
- Giá gốc/bán ở `section[aria-label='Thông tin giá bán']`; thông số ở `article table`.
- UI “Chọn siêu thị gần bạn” hiển thị nhiều cửa hàng: AN LẠC, BÀ RỊA, BẠC LIÊU, BẾN TRE,
  BÌNH DƯƠNG, CẦN THƠ, DĨ AN, ĐỒNG NAI, GÒ VẤP, MIỀN ĐÔNG… Danh sách này chưa được
  tính thành nhiều sources vì chưa kiểm tra cách lưu lựa chọn và giá/tồn kho theo từng cửa hàng.
- Schema mặc định có Store GO! AN LẠC. Không xem đây là bằng chứng mọi giá đều là giá chi nhánh đó.
- HTTP thuần có lúc trả sản phẩm mẫu `sku=0`, giá 0 và tên cửa hàng thay vì sản phẩm.
  Không dùng UA giả Googlebot; browser bình thường và điều kiện chờ DOM đúng đã cho dữ liệu thật.
- robots `Allow: /`.
- Đã chạy 3 sản phẩm sau khi sửa; run HTTP đầu bị loại và chuyển vào `data/rejected/`.
- Mã schema `gtin13=2611914` chỉ có 7 chữ số; lưu `barcode_raw`, không ghi vào barcode hợp lệ.
- `priceValidUntil` trong schema không được tự xem là ngày kết thúc khuyến mãi.

### MM Mega Market

- `https://mmvietnam.com/` là website doanh nghiệp, có liên kết “MUA ONLINE GIÁ TỐT”
  tới `https://online.mmvietnam.com/`. Sử dụng kênh bán hàng này thay vì cố cào trang doanh nghiệp.
- Trang danh mục từ breadcrumb công khai: `https://online.mmvietnam.com/category/dau-goi.html`.
- Link sản phẩm: `a[href*='/product/']`; browser tải được 24 link trên trang mẫu.
- Trang chi tiết có Product JSON-LD (SKU/brand/giá), selectors chứa
  `productFullDetail-module__oldPrice`, `dnrBlock-module__dnrBlock`,
  `customAttributes-module__descriptionInner`.
- Mẫu trang hiển thị “Giá tại MM Mega Market An Phú”. Lưu `observed_store`, không gán nhãn giá toàn quốc.
- robots có `Crawl-delay: 10`; cấm các đường dẫn `/graphql`, `/api/`, `/rest/`,
  checkout, account… Không viết crawler trực tiếp cho những endpoint này.
- Browser tải giao diện công khai, không replay auth/token, không tự chọn hay đăng nhập tài khoản.
- Đã chạy 2 sản phẩm; chưa xác minh cơ chế chọn/persist nhiều cửa hàng, mới tính một source mặc định.

### Bách Hóa Xanh

- Trang chủ có link sản phẩm và nhóm hàng (ví dụ `/ca-tom-muc-ech/ca-basa-cat-khuc`).
- Trang sản phẩm mẫu chứa metadata nhưng hiển thị thông báo “Kết nối tới BachhoaXanh bị gián đoạn…”.
  Không xuất các số giá metadata này như một quan sát sản phẩm hợp lệ.
- robots không cấm URL sản phẩm mẫu, nhưng cấm một số route cá nhân, mua hàng và `st=`.
- Source để tắt, không thay IP/identity hay thử vượt biện pháp bảo vệ.
- Hướng tiếp: kiểm tra lại khi website hoạt động bình thường, xin API/feed/quyền truy cập,
  hoặc khảo sát chuỗi khác làm nguồn thay thế.

### AEON ESHOP

- Trang chủ hiển thị iframe DataDome CAPTCHA; dừng ở đây, không duyệt sâu hoặc giải CAPTCHA.
- robots đọc được nhưng không phải bằng chứng được phép vượt challenge; cấm `/api/`, account,
  checkout và một số đường dẫn hệ thống.
- Source để tắt. Cần feed/quyền truy cập hoặc nguồn thay thế.

## Chất lượng và giới hạn

- Dữ liệu mẫu chưa bao phủ mọi danh mục, không lấy toàn bộ pagination/cuộn vô hạn.
- `category_rank` là vị trí link trên trang đã tải, không phải xếp hạng doanh số.
- Lưu giá dưới dạng chuỗi số VND, raw barcode riêng, giữ HSD và mô tả bảo quản nguyên ý.
- Không tạo ngày khuyến mãi hay tồn kho từ suy đoán. Không biến giá 0 placeholder thành giá thật.
- Chỉ có 4 nguồn mẫu hoạt động; chưa đủ 25 sources đã xác minh.
- Các run đầu chỉ phục vụ debug; không dùng run đã đánh dấu `rejected` để phân tích.
- Phải xem `.run.json` cùng CSV; có CSV không đồng nghĩa tất cả sources đã thành công.

## Cập nhật mở rộng — 16/11/2026

- Thêm hàng đợi SQLite theo output, snapshot HTML nén, chống trùng URL/mã sản phẩm,
  phục hồi task dang dở và xuất CSV/report sau từng task.
- Chạy `data/expanded-pilot-20261116.csv` được 32 sản phẩm (8/nguồn); thử resume lên
  36 sản phẩm (9/nguồn), không tải lại các task sản phẩm đã hoàn tất.
- Kiểm tra tệp 36 dòng: không trùng identity, có tên/giá và file bằng chứng cho cả 36 dòng,
  không xuất các bản ghi `sku=0`/tên cửa hàng thành sản phẩm.
- WinMart: discovery tìm được 92 link danh mục trong store context 1535; giới hạn queue 4.
  Cuộn trang Giá Siêu Rẻ tăng link từ 8 lên 16 trong đợt thử.
- Co.op: discovery tìm được 46 link danh mục; vẫn chỉ theo trang HTML công khai,
  chưa hỗ trợ cuộn tải sản phẩm của giao diện Co.op.
- GO!: trang chủ hiện có href lặp ID dạng `-i.87-i.87`, và JSON-LD danh mục không luôn xuất hiện.
  Không tự chế URL sửa lỗi. Chỉ cho phép href có hai ID giống nhau; vẫn cần kiểm tra trang đích.
  Một số trang sản phẩm trả schema placeholder trước khi hydrate; đã thêm điều kiện chờ schema thật.
- MM: pilot đầu lấy được sản phẩm nhưng thao tác next bị popup/overlay che. Thử thêm selector
  nút next phía cuối trang và thao tác đóng popup chọn khu vực/khuyến mại qua nút đóng thường.
  Không xóa overlay hoặc dùng force click. Chưa xem lỗi pagination đã được giải quyết cho đến
  khi có thử nghiệm trực tiếp thành công.
- Báo cáo pilot cũ có `partial` ở GO/MM; dữ liệu hợp lệ đã xuất vẫn giữ lại cùng lỗi chi tiết.
  Không quảng bá pilot này là toàn bộ catalog hay đã hoàn thành 25 sources.
- Các checkpoint pilot dùng cấu hình ở thời điểm chạy; nếu cấu hình đã đổi sau khi sửa,
  cần output mới, không cố resume checkpoint bằng cấu hình khác.
- Chưa tích hợp LLM/Crawl4AI/OpenRouter; thay đổi hiện tại không phát sinh phí model.

### Đợt xác nhận sau sửa giao diện

- Output: `data/expanded-ready-20261116.csv` và `.run.json` cùng tên.
- Đạt 48 dòng, mỗi nguồn WinMart/Co.op/GO!/MM có 12 sản phẩm; cả bốn báo `ok`,
  không có task lỗi trong đợt này.
- Kiểm tra tự động: 48 identity khác nhau, đủ tên/giá và file HTML bằng chứng cho 48 dòng;
  không có placeholder `sku=0` hoặc tên cửa hàng thay tên sản phẩm. Đây chưa phải kiểm toán
  thủ công tất cả trường.
- MM đã sang trang thành công bằng nút next bình thường: 24 link ở snapshot 1,
  24 link mới ở snapshot 2. Đã đóng thông báo khuyến mãi bằng nút “Để sau”.
- GO! tìm được 27 danh mục sau loại trùng ID và chờ schema thật thành công ở các sản phẩm mẫu
  từng bị loại là placeholder trong đợt trước.
- WinMart tải từ 8 lên 16 link; Co.op lấy 40 link từ trang HTML đầu.
- Đây là mẫu có giới hạn, không phải 48 sources hoặc toàn bộ sản phẩm của bốn chuỗi.
