# MIO: tính năng hiện có (bản cho Marketing)

Cập nhật 23/11/2026, theo web đang chạy: https://makeitorganized.netlify.app

**MIO là gì:** nền tảng giúp siêu thị và cửa hàng bán thực phẩm cận hạn với giá rẻ hơn, và tặng phần còn lại cho tổ chức từ thiện. Mục tiêu là giảm lãng phí thực phẩm.

**Nhãn màu theo hạn dùng.** Mỗi sản phẩm mang một nhãn. Giá tự giảm khi hạn dùng đến gần.
- 🟢 **Xanh:** còn hạn dài.
- 🟡 **Vàng:** cận hạn, giá rẻ hơn.
- 🔴 **Đỏ:** sắp hết hạn, giá rẻ nhất, hoặc được chuyển sang tặng từ thiện.

---

## 1. Người mua
*Dùng trên web hoặc cài thành app trên điện thoại.*
- **Đăng nhập nhanh:** bằng email, mã OTP, số điện thoại hoặc tài khoản Google.
- **Săn deal gần nhà:** lọc sản phẩm theo danh mục và xem bản đồ cửa hàng gần nhất.
- **Ưu đãi:** dùng mã giảm giá (voucher).
- **Đặt trước, đến lấy:** đặt đơn, thanh toán, nhận mã QR rồi đưa mã ở quầy để lấy hàng.
- **Chỉ đường:** một chạm mở Google Maps tới cửa hàng.
- **Chat với cửa hàng** ngay trong từng đơn.
- **Khiếu nại có ảnh** nếu hàng có vấn đề. Admin xem xét và hoàn tiền khi khiếu nại đúng.
- **Điểm uy tín:** mua và lấy hàng đúng hẹn thì điểm tăng.
- **Tác động cá nhân:** xem mình đã cứu bao nhiêu thực phẩm và giảm bao nhiêu CO₂.
- **Thông báo đẩy** về đơn hàng. Vẫn mở được app khi mạng yếu.

## 2. Cửa hàng / Đối tác
- **Đăng ký cửa hàng:** MIO xác minh hồ sơ rồi mới mở bán.
- **Quản lý kho dễ:** thêm sản phẩm bằng ảnh và quét mã vạch. Nhập hạn dùng xong, app tự gắn nhãn và giảm giá theo hạn.
- **Theo dõi đơn:** đơn mới → đã nhận → sẵn sàng → hoàn tất. Biết khách đang cách khoảng bao nhiêu km.
- **Chat với khách và phản hồi khiếu nại.**
- **Tặng từ thiện:** chuyển hàng còn dư cho tổ chức từ thiện ngay trong app.
- **Voucher riêng của cửa hàng** và danh sách khách quen.
- **Ví và rút tiền** về tài khoản ngân hàng. Số tài khoản được bảo mật.
- **Marketing tự động:** AI viết bài quảng bá giúp cửa hàng.
- **Bảng xếp hạng Xanh:** vinh danh cửa hàng giảm lãng phí tốt.

## 3. Tổ chức từ thiện
- **Đăng ký tổ chức:** MIO xác minh hồ sơ.
- **Nhận quyên góp:** xem các lô hàng được tặng và bấm chấp nhận.
- **Đăng nhu cầu:** nêu rõ cần gì, bao nhiêu phần. Hệ thống ghép với hàng đang có.
- **Điều phối tình nguyện viên:** phân công đi lấy hàng, xem vị trí của họ trên bản đồ, duyệt ảnh bàn giao.
- **Báo cáo:** số người được nhận, lượng CO₂ giảm được, thư viện ảnh.

## 4. Tình nguyện viên
- **Đăng nhập bằng email và mã 6 số.** Không cần nhớ mật khẩu.
- **Nhận nhiệm vụ:** đi lấy hàng, chụp ảnh minh chứng, bàn giao bằng mã.
- **Chỉ đường nhanh:** một chạm mở Google Maps tới điểm nhận hoặc điểm giao hàng.
- **Bật hoặc tắt trạng thái "sẵn sàng"** khi rảnh hay bận.

---

## 5. Admin: đội MIO vận hành nền tảng thế nào
*Admin không bật hay tắt từng tính năng cho từng người. Admin giữ cho cả hệ thống chạy công bằng và an toàn theo 4 cách:*

| Cách quản lý | Admin làm gì |
|---|---|
| **1. Kiểm duyệt đầu vào** | Duyệt hồ sơ cửa hàng, tổ chức từ thiện và tài khoản nhận tiền. Chỉ đơn vị đã xác minh mới hoạt động được. |
| **2. Đặt luật chung** | Đặt thời hạn thanh toán và lấy hàng theo từng nhãn màu. Tạo mã giảm giá toàn sàn. Chạy cập nhật nhãn và giá theo hạn. |
| **3. Xử lý từng trường hợp** | Quyết định khiếu nại: hoàn tiền đủ, hoàn một phần hoặc bác bỏ. Duyệt lệnh rút tiền của cửa hàng. Xử lý cảnh báo gian lận (hủy đơn nhiều, không đến lấy hàng, nhiều tài khoản cùng một mạng). Mở khóa cho người mua bị hạn chế. |
| **4. Theo dõi toàn cảnh** | Mỗi ngày có màn **"Hôm nay"** gom các việc cần xử lý. Xem mọi đơn hàng, lô hàng tặng, tiền ra vào, và bản đồ tình nguyện viên đang đi giao. Có báo cáo tác động môi trường (ESG) hằng tháng. |

**Minh bạch:** mỗi quyết định của admin được ghi vào nhật ký (ai làm, làm gì, lúc nào). Muốn từ chối hay khóa thì phải nêu lý do.

**Sắp có cho admin:** khóa tài khoản vi phạm, tạm ngưng cửa hàng, ẩn sản phẩm hoặc đánh giá không phù hợp, gửi thông báo tới người dùng, hộp thư hỗ trợ.

---

## ⚠️ Lưu ý khi viết nội dung quảng bá
Các mục dưới đây **chưa chạy thật**, vì vậy đừng hứa với khách hàng:
- **Thanh toán MoMo / thanh toán thật:** hiện vẫn là thanh toán mô phỏng.
- **Đăng nhập bằng Facebook:** nút đã có nhưng chưa bật.
- **Thống kê AI, tích hợp máy bán hàng (POS), mục "Cộng đồng":** mới là giao diện mẫu.
- **Tự động hủy đơn quá hạn và tự đổi nhãn theo giờ:** đang tắt. Hãy hỏi đội kỹ thuật trước khi nhắc tới.
