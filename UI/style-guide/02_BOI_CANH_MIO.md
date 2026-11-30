# Bối cảnh MIO: đọc để hiểu sản phẩm trước khi dựng video

> File này giải thích MIO là gì để bạn (Muse) kể chuyện đúng. Chỉ nói những gì được ghi ở đây và thấy trong ảnh. **Không bịa thêm tính năng.**

## 1. MIO là gì
MIO là nền tảng web cứu thực phẩm cận hạn ở Việt Nam. Website: makeitorganized.netlify.app
- Siêu thị, tiệm bánh và nhà hàng **đăng món còn tốt nhưng sắp hết hạn**.
- **Người mua** đặt trước với giá rẻ hơn, rồi đến cửa hàng lấy.
- Phần không bán hết được **tặng cho tổ chức từ thiện**. **Tình nguyện viên** đi nhận và phát lại.
- **Admin** (đội vận hành MIO) giữ cho cả hệ thống công bằng, an toàn và minh bạch.

**Vấn đề MIO giải quyết:** thực phẩm còn ăn được bị bỏ đi mỗi ngày. Việc này gây lãng phí tiền và tạo thêm khí thải CO₂.

## 2. Nhãn màu theo hạn dùng (ý tưởng cốt lõi)
Mỗi sản phẩm có một nhãn. Giá tự giảm khi hạn dùng đến gần.
- 🟢 **Xanh:** còn nhiều thời gian, dùng thoải mái.
- 🟡 **Vàng:** nên dùng sớm, giá rẻ hơn.
- 🔴 **Đỏ:** cần dùng ngay, giá rẻ nhất, hoặc được chuyển sang tặng từ thiện.

## 3. Bốn vai trò và tính năng chính

### Người mua (web + app cài trên điện thoại)
- Đăng nhập nhanh bằng email, mã OTP, số điện thoại hoặc Google.
- Xem sản phẩm gần nhà, lọc theo danh mục, xem bản đồ cửa hàng.
- Đặt trước, thanh toán, nhận **mã QR** rồi đưa mã ở quầy để lấy hàng.
- Dùng voucher, chat với cửa hàng theo từng đơn.
- Khiếu nại kèm ảnh nếu hàng có vấn đề. Admin xem xét và hoàn tiền khi khiếu nại đúng.
- Điểm uy tín, theo dõi tác động cá nhân (kg thực phẩm cứu được, CO₂ giảm, huy hiệu), nhận thông báo đẩy.

### Cửa hàng / đối tác
- Đăng ký cửa hàng. MIO duyệt hồ sơ rồi mới cho mở bán.
- Kho hàng: thêm sản phẩm bằng ảnh, app đọc hạn dùng trên bao bì, **nhãn và giá tự đổi theo hạn**.
- Theo dõi đơn: mới → đã nhận → sẵn sàng → hoàn tất. Biết khách đang cách khoảng bao nhiêu km.
- Chat với khách, phản hồi khiếu nại.
- Tặng hàng dư cho tổ chức từ thiện.
- Voucher riêng, danh sách khách (số điện thoại được che), ví và rút tiền, AI viết bài quảng bá, bảng xếp hạng Xanh.

### Tổ chức từ thiện
- Đăng ký, MIO duyệt hồ sơ.
- Hộp nhận quyên góp: xem các lô hàng được tặng và bấm chấp nhận.
- Đăng nhu cầu (cần gì, bao nhiêu phần), hệ thống ghép với hàng đang có.
- Điều phối tình nguyện viên, xem vị trí của họ trên bản đồ, duyệt ảnh bàn giao.
- Báo cáo người hưởng lợi, lượng CO₂ giảm được, thư viện ảnh.

### Tình nguyện viên (app trên điện thoại)
- Đăng nhập bằng email và mã 6 số.
- Nhận nhiệm vụ, chỉ đường tối ưu (tự sắp thứ tự điểm cần ghé), chụp ảnh minh chứng, bàn giao bằng mã.
- Bật/tắt trạng thái "sẵn sàng".

## 4. Admin portal: đội MIO vận hành thế nào
Admin **không bật/tắt từng tính năng cho từng người**. Admin quản lý theo 4 cách:
1. **Kiểm duyệt đầu vào:** duyệt cửa hàng, tổ chức, tài khoản nhận tiền.
2. **Đặt luật chung:** thời hạn thanh toán và lấy hàng theo từng nhãn màu, mã giảm giá toàn sàn, tác vụ tự động đổi nhãn và giá.
3. **Xử lý từng trường hợp:** khiếu nại (hoàn đủ / hoàn một phần / bác bỏ), duyệt lệnh rút tiền, cảnh báo gian lận (hủy nhiều, không đến lấy, nhiều tài khoản cùng mạng), mở khóa cho người mua bị hạn chế.
4. **Giám sát toàn cảnh:**
   - Màn **"Hôm nay"** gom mọi việc cần xử lý.
   - Xem đơn hàng, lô hàng tặng, **bản đồ theo dõi** tình nguyện viên.
   - Xem sổ cái tiền và đối soát, báo cáo ESG hằng tháng.

**Minh bạch:** mọi quyết định của admin được ghi vào **Nhật ký** (ai làm, làm gì, lúc nào). Muốn từ chối hay khóa thì bắt buộc nêu lý do.

Cổng admin có 19 màn, chia 6 nhóm: Hôm nay · Cần quyết định · Hồ sơ · Hoạt động · Tăng trưởng · Hệ thống.

## 5. Nhân vật và câu chuyện trong ảnh (dữ liệu minh họa)
Tất cả ảnh dùng cùng một bộ dữ liệu minh họa, nên câu chuyện nối liền giữa các màn:
- **Nguyễn Minh Anh** (người mua) đặt đơn **#MIO-24816** ở **Tiệm Bánh Mộc Miên**: bánh sừng bò nhãn đỏ + bánh mì nguyên cám, đã thanh toán, có mã QR. Cửa hàng thấy đơn này và thấy khách cách khoảng 2,4 km. Admin cũng thấy đơn trong màn Đơn hàng.
- **Khiếu nại KN-031:** Minh Anh báo sữa bị chua (đơn ở Siêu thị Xanh Lá Q.7). Cửa hàng đề nghị hoàn tiền, **admin ra quyết định cuối cùng**.
- **Lô tặng DN-2401:** Mộc Miên tặng 24 phần bánh cho **Mái ấm Bình An**. Tình nguyện viên **Trần Minh Khoa** đang đi nhận. Admin thấy Khoa trên bản đồ theo dõi.
- **Admin trực:** Lê Thu Trang.

Số liệu trong ảnh là **dữ liệu minh họa** cho buổi giới thiệu, không phải số liệu kinh doanh thật. Khi đọc lời thoại, **không nói đây là số thật** (ví dụ, nói "ví dụ như" hoặc nói chung chung).

## 6. Đã chạy và sắp có (phải nói trung thực ở cuối video)
**Đã chạy trên web:** mọi tính năng ở mục 3 và 4.

**Sắp có / chưa bật:**
- **Thanh toán thật (MoMo):** hiện đang là thanh toán mô phỏng.
- **Tự động đổi nhãn và hủy đơn quá hạn mỗi 5 phút:** đã làm xong nhưng đang tắt.
- **Admin:** khóa tài khoản vi phạm, tạm ngưng cửa hàng, ẩn sản phẩm/đánh giá, gửi thông báo cho người dùng, hộp thư hỗ trợ (nút đã có, ghi "Sắp có").
- **Đăng bài tự động lên Instagram, TikTok, Zalo:** hiện chỉ kết nối Facebook.

**Không được nói:** "đã thanh toán MoMo thật", "đăng nhập Facebook", "tích hợp máy POS", "thống kê AI", "mục Cộng đồng".

## 7. Khán giả của video
Nhóm **mentor** của dự án. Họ cần hiểu nhanh:
1. Web giải quyết vấn đề gì.
2. Mỗi vai trò làm được gì.
3. Admin portal kiểm soát hệ thống ra sao.
4. Hiệu quả mang lại.
5. Đã làm tới đâu.

Giọng văn rõ ràng, tự tin, không phóng đại, giống một buổi demo sản phẩm chuyên nghiệp.
