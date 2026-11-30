# Bộ khởi đầu cào dữ liệu siêu thị FoodSave

Bộ thu thập dữ liệu sản phẩm công khai, không cần Codex hoặc API key AI.
Đã khảo sát trực tiếp sáu website, cấu hình selectors và chạy mẫu bốn nguồn.
`sources.json` là cấu hình làm việc; không chép đè bằng file mẫu.

| Source ID | URL đã khai báo | Ghi chú |
|---|---|---|
| `winmart-store-1535` | `https://winmart.vn/gia-sieu-re--c114?storeCode=1535` | Bật; cần JavaScript, giữ `storeCode` trong URL. Chưa xác minh tên chi nhánh |
| `cooponline-system` | `https://cooponline.vn/c/rau-cu-trai-cay` | Bật; đọc HTML/JSON-LD, có thêm danh mục gạo/gia vị và sữa trong config |
| `go-online-system` | `https://sieuthi-go.vn/categories/thit-heo-i.87` | Bật; cần render để tránh JSON-LD mẫu rỗng từ HTTP |
| `mm-mega-market-system` | `https://online.mmvietnam.com/category/dau-goi.html` | Bật; trang bán hàng do website MM chính thức liên kết, mẫu hiển thị An Phú; chờ ít nhất 10 giây giữa các lần mở trang |
| `bach-hoa-xanh-system` | `https://www.bachhoaxanh.com/` | Tắt; trang sản phẩm mẫu hiện thông báo gián đoạn truy cập |
| `aeoneshop-system` | `https://aeoneshop.com/` | Tắt; DataDome CAPTCHA |

Chi tiết bằng chứng, giới hạn và cách tính source nằm trong `SOURCE_AUDIT.md`.

## 1. Cài môi trường

Mở PowerShell:

```powershell
cd "D:\MIO\System\data-scraper"
.\setup.ps1 -WithBrowser
```

Cần Python 3.9 trở lên. Trên máy này đã tìm thấy Python 3.14 qua `uv`,
tạo `.venv` và cài dependencies. Không cần cài Python toàn máy hay kích hoạt venv.
Engine browser dùng Microsoft Edge đã có trên máy, profile tạm riêng, không lấy tài khoản/cookie cá nhân.
Nếu máy khác không có Edge, cần cài Chromium của Playwright và đổi `browser_channel` thành `null`.
Không tự đổi engine/identity để vượt chặn.

## 2. Cấu hình website

Sửa `sources.json`:

- Chỉ đặt `enabled` thành `true` sau khi đã xác minh trang công khai và được phép thu thập.
- Thêm trang danh mục vào `listing_urls`, hoặc URL trang sản phẩm vào `product_urls`.
- Với trang danh mục, điền `product_link_selector` — CSS selector trỏ đến liên kết sản phẩm.
- Các nguồn đang bật đã có selectors và danh mục để chạy mẫu. Selector có thể là chuỗi CSS, hoặc `{ "selector": "[itemprop='price']", "attribute": "content" }`.
- Dạng `{"selector":".product-info","label":"Khuyến mại"}` lấy nội dung ngay sau nhãn. `text_mode: "verbatim"` giữ câu chữ/đoạn text mà không chèn khoảng trắng giữa các phần số. HTML không phải ảnh chụp; dấu cách bố cục có thể khác phần hiển thị.
- `engine` là `http` hoặc `browser`, chọn trước theo cấu trúc trang. `allowed_hosts` giới hạn domain điều hướng; `delay_seconds` áp dụng theo domain và không thấp hơn crawl-delay đã công bố.
- Chỉ tạo source riêng cho từng chi nhánh nếu website cho chọn chi nhánh và dữ liệu trả về thực sự khác nhau. Mỗi source cần `source_id` riêng.

Script đọc được một số trường Product JSON-LD phổ biến như tên, SKU, thương hiệu, GTIN, giá, tình trạng hàng và mô tả. Trường website không công bố sẽ để trống, không tự suy đoán.

## 3. Chạy thử

Xem danh sách source:

```powershell
.\run.ps1 -ListSources
```

Chạy Co.op Online, giới hạn 3 sản phẩm:

```powershell
.\run.ps1 -Source cooponline-system -MaxPerSource 3 -MaxProducts 3
```

Chạy mẫu cả bốn nguồn đang bật:

```powershell
.\run.ps1 -MaxPerSource 3 -MaxProducts 12
```

### Thu thập tổng cộng 1.000 sản phẩm

```powershell
.\.venv\Scripts\python.exe collect_target.py --target 1000 --workers 4 --max-categories 25 --max-listing-pages 5 --directory data\bulk-1000-new
```

Chọn thư mục chưa tồn tại cho lần chạy mới. Script chạy một worker/domain, phân bổ hạn mức
giữa các nguồn đang bật, sau đó thử bù phần thiếu từ hàng đợi nguồn còn khả dụng.
Không chạy hai collection cùng lúc trên cùng các website.

Kết quả trong thư mục collection:

- `products.csv`: dữ liệu gộp; cập nhật khi một worker kết thúc, không đọc/khóa CSV của worker đang ghi.
- `collection.run.json`: mục tiêu, số dòng, độ đầy đủ cột, trạng thái **cả sáu nguồn**
  (gồm hai nguồn tắt/chặn), số dòng còn thiếu, lỗi job.
- `<source_id>.csv`, `<source_id>.run.json`, `<source_id>.log`: dữ liệu, tiến độ và log từng nguồn.
  CSV/report từng nguồn vẫn cập nhật sau từng task khi collection đang chạy.
- `<source_id>.state/`: queue và HTML bằng chứng. Các source có checkpoint riêng,
  không dùng chung phiên hay thay thế ngữ cảnh cửa hàng.
- `settings.json`: khóa mục tiêu/cấu hình/giới hạn để tránh resume nhầm.

Tiếp tục sau khi tiến trình cũ đã kết thúc/được dừng:

```powershell
.\.venv\Scripts\python.exe collect_target.py --target 1000 --workers 4 --max-categories 25 --max-listing-pages 5 --directory data\bulk-1000-new --resume
```

Đây là **1.000 bản ghi source–sản phẩm–biến thể–cửa hàng**, không bảo đảm 1.000 barcode
khác nhau trên toàn thị trường. Một sản phẩm bán ở hai chuỗi có thể có hai dòng để so sánh giá.
Mỗi sản phẩm được mở trang chi tiết; trường nào website không công bố vẫn để trống.
Mục tiêu không phải cam kết lấy đủ trong mọi điều kiện: không tự tạo bản ghi/nhân nguồn cho đủ số lượng.
Nếu không đạt, báo `partial` và `shortfall`; nếu đủ số dòng, vẫn xem trạng thái từng nguồn và độ đầy đủ cột.
Các nguồn gặp chặn không được dùng cách khác để vượt chặn. Năm task lỗi liên tiếp cũng dừng nguồn để tránh
lặp request thất bại; trạng thái dừng lưu trong checkpoint.

### Mở rộng Playwright, khám phá danh mục và chạy tiếp

```powershell
# Tối đa 4 danh mục/nguồn, 2 trang hoặc lượt tải thêm/danh mục, 8 sản phẩm/nguồn
.\run.ps1 -DiscoverCategories -MaxCategories 4 -MaxListingPages 2 -MaxPerSource 8 -MaxProducts 32 -Output data\expanded-demo.csv

# Tiếp tục chính lần chạy đó, nâng trần tổng lên 80; không tải lại sản phẩm đã hoàn tất
.\run.ps1 -DiscoverCategories -MaxCategories 4 -MaxListingPages 2 -MaxPerSource 20 -MaxProducts 80 -Output data\expanded-demo.csv -Resume
```

- Tên output mới mỗi lần chạy mới; `-Resume` phải dùng đúng `-Output` trước đó.
- Mỗi output có thư mục `.state/`: hàng đợi SQLite và snapshot HTML nén để đối chiếu.
  CSV/report được xuất sau từng task, có thể khôi phục sau khi dừng bằng Ctrl+C.
- Khi resume không được thay cấu hình nguồn/parser/cửa hàng. Chạy mới nếu cần đổi chúng.
- Trần số sản phẩm là **tổng tích lũy của checkpoint**, không phải số sản phẩm cộng thêm.
- Resume lấy task đang chờ; không tự chạy lại task lỗi hoặc danh mục đã hoàn tất khi tăng trần trang.
  Muốn thu thập lại danh mục với nhiều trang hơn hoặc cập nhật giá mới, hãy bắt đầu output mới.
- WinMart/GO! thử cuộn tải thêm; MM dùng nút next đã quan sát. Dừng khi không có link mới,
  hết nút next hoặc chạm trần. Một số danh mục không có cơ chế tải thêm hoặc cần chọn cửa hàng,
  khi đó dữ liệu chỉ là phần công khai đã tải được.
- MM có cấu hình đóng popup chọn khu vực bằng nút đóng và banner quảng cáo bằng nút X.
  Đây là thao tác giao diện thông thường; không xóa overlay bằng JavaScript/force click.
  Nếu popup khác vẫn che nút next, task ghi lỗi thay vì cố bấm xuyên.
- Co.op hiện vẫn dùng HTTP tiết kiệm tài nguyên; chỉ theo link `rel=next` thực sự có trong HTML.
  Chưa khẳng định thu được phần cuộn vô hạn của Co.op.
- `-MaxCategories` tính cả danh mục khai báo sẵn. `-DiscoverCategories` lấy link từ menu/schema,
  chỉ trong domain/path/store đã cho phép. Tối đa 2 trang discovery/nguồn.
- Chống trùng URL (bỏ tracking, giữ store/biến thể), chống trùng mã sản phẩm + biến thể + cửa hàng.
  Chỉ giữ lần gặp đầu tiên trong một checkpoint; không ghi đè giá bằng lần gặp sau.
- Nguồn gặp CAPTCHA/403/429 dừng và giữ trạng thái dừng ngay cả khi resume; không tự đổi IP,
  identity hoặc engine. Các lỗi parser/trang khác ghi vào `.run.json`, không tự retry vô hạn.
- Lỗi browser có thể lưu thêm snapshot `number=999` trong SQLite để chẩn đoán giao diện;
  đây không phải trang thứ 999 của danh mục. Không chạy hai tiến trình cùng output/checkpoint.
- Chưa cài thêm Crawl4AI/Crawlee và chưa gọi OpenRouter. Có thể bổ sung lớp LLM đọc văn bản
  sau khi đo chất lượng parser; cần cấu hình key/ngân sách riêng, không dùng key của phiên chat.

Nếu PowerShell của máy chặn chạy `.ps1`, không cần giảm chính sách bảo mật:

```powershell
.\.venv\Scripts\python.exe scrape_products.py --max-per-source 3 --max-products 12
```

Mặc định ghi file mới `data/products-YYYYMMDD-HHMMSS-xxxxxx.csv` bằng UTF-8 có BOM,
và `.run.json` cùng tên chứa kết quả từng source, lỗi và số lượt tải tài liệu chính.
Không ghi đè output cũ. Exit code: `0` thành công; `1` không có hàng hoặc chạy lỗi/một phần; `2` cấu hình/tham số không hợp lệ.
`document_requests_this_invocation` đếm lượt tải tài liệu và tương tác trang trong lần gọi hiện tại,
không phải tổng request tài nguyên do JavaScript/trình duyệt tải. Các task còn chờ được ghi ở
`sources[].pending`; `status: ok` nghĩa là các task đã xử lý không lỗi, KHÔNG có nghĩa toàn catalog đã hoàn tất.
`field_nonempty_rows` đếm số dòng có dữ liệu theo cột để đánh giá độ đầy đủ, không bảo đảm độ chính xác.

## 4. Ý nghĩa dữ liệu

- `source_listing_url`, `listing_page`, `category_rank`: vị trí link sau loại trùng trong **snapshot đang tải**;
  `rank_scope` ghi rõ phạm vi này. Không suy ra rank toàn danh mục, nhất là khi danh sách ảo hóa.
- `evidence_file` trỏ tới HTML nén trong thư mục checkpoint. Giữ cả CSV và thư mục `.state`
  nếu cần truy vết. Các file này chỉ lưu cục bộ, không tự gửi lên dịch vụ AI.
- `original_price`/`sale_price`: chuỗi số VND đã chuẩn hóa. Không giả định giá gốc bằng giá bán khi không có giá gốc.
- Co.op có trường hợp chỉ hiện giá gốc ở thẻ danh mục; chỉ bổ sung nếu đúng mã/URL và giá bán thẻ khớp trang chi tiết. `original_price_source_url` ghi bằng chứng.
- `barcode_raw`: giá trị website công bố. `barcode` chỉ giữ GTIN có độ dài và check digit hợp lệ; mã nội bộ giả GTIN vẫn được lưu ở raw, không biến thành mã vạch.
- `price_valid_until` KHÔNG phải ngày kết thúc khuyến mãi. Ngày khuyến mãi chỉ điền khi có bằng chứng riêng, không lấy ngày hết hạn giá hoặc banner toàn site.
- `quantity_limit_text`: giữ nguyên điều kiện mua/giới hạn có nhiều ràng buộc. Không tự chuyển giới hạn “sản phẩm bất kỳ/đơn/khách/ngày” thành tồn kho hay giới hạn đơn giản.
- `variant_name`: lựa chọn đang hiển thị (ví dụ Thùng). `package_size` có thể là khối lượng từng gói trong mô tả; chưa tự quy đổi ra khối lượng một thùng.
- `observed_store`: tên cửa hàng xuất hiện trên trang/schema. Không đồng nghĩa đã xác minh giá riêng cho chi nhánh.
- Trường không công bố để rỗng. `availability` phản ánh thông tin công bố, không bảo đảm tồn kho thực tế hay số lượng chính xác.

## 5. Kiểm thử

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Có tests offline cho JSON-LD, label, khuyến mãi, GTIN, giá, link trùng/sai chi nhánh,
giới hạn số hàng, robots, CAPTCHA và loại trang placeholder. Không gọi website trong unit tests.

Kiểm tra Playwright thật trên website fixture cục bộ (không gọi các siêu thị):

```powershell
.\.venv\Scripts\python.exe tests\browser_checks.py
```

Kiểm tra nút next khi số card không đổi, dừng khi không có dữ liệu mới, giới hạn số trang
và chờ schema sản phẩm thật thay vì placeholder giá 0.

## An toàn và giới hạn

- Tuân thủ điều khoản website và `robots.txt`; robots cho phép đường dẫn không tự nó là giấy phép tái sử dụng dữ liệu. Nên xin phép nếu thu thập định kỳ/quy mô lớn.
- Script chờ giữa các request và dừng nếu gặp HTTP 401/403/429 hoặc trang thử thách truy cập. Script không đăng nhập, giải CAPTCHA hay né biện pháp bảo vệ.
- Engine browser chỉ render giao diện công khai, không stealth, proxy, CAPTCHA solver hoặc đăng nhập. Kiểm tra robots cho tài liệu chính; tài nguyên phụ do website tự tải không phải một crawler API riêng. Không tự phát lại token hay gọi endpoint riêng.
- Hiện có bốn nguồn mẫu chạy được, KHÔNG tuyên bố đã có 25 nguồn độc lập. Các danh mục không tính thành source mới. Cần xác minh cách chọn/persist cửa hàng và bằng chứng dữ liệu riêng trước khi nhân chi nhánh.
