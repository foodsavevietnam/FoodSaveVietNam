# Phong cách hình ảnh và âm thanh

## Thông số video
- Khung 16:9, **1920×1080**, 30 fps. Dài khoảng **5 phút** (4:45–5:15).
- Ảnh trong `images/` đều độ phân giải cao: ảnh máy tính 3200×1800, ảnh điện thoại 1170×2532. Có thể zoom 120–160% mà ảnh vẫn nét.

## Màu thương hiệu MIO
| Vai trò | Mã màu |
|---|---|
| Xanh chính (MIO) | `#1C7C45` |
| Xanh tươi (nút, điểm nhấn) | `#22C55E` |
| Xanh đậm (nền tối) | `#064E32` |
| Nhãn Vàng | `#F5B800` |
| Nhãn Đỏ | `#E5383B` |
| Chữ đậm | `#111512` |
| Nền sáng | `#F7FAF5` |

## Chữ minh họa trên màn hình
- Font: **Be Vietnam Pro** (dự phòng: Inter). Tiêu đề Bold/ExtraBold, chữ phụ Medium.
- Mỗi dòng **tối đa 8 từ**. Đặt ở **1/3 dưới** hoặc một bên của khung, không che phần giao diện đang được nói tới.
- **Thẻ chữ:** nền trắng 92% hoặc xanh `#1C7C45` chữ trắng, bo góc 14px, bóng nhẹ.
- **Thẻ tên chương** (đầu mỗi phần): ví dụ "01 · Người mua", chữ to, có vạch màu xanh.
- Số liệu nổi bật (kg, CO₂, suất ăn): chữ to, đếm số chạy lên trong 0,8 giây.

## Chuyển động
- **Ảnh máy tính:** trôi chậm và zoom nhẹ (Ken Burns, 100% → 112% trong 5–7 giây). Khi lời đọc nhắc tới một nút hay khu vực, zoom tới đó (đã ghi trong `03_KICH_BAN.md`).
- **Khung nổi bật:** viền bo góc màu `#22C55E` dày 4px, hiện ra bằng hiệu ứng vẽ viền 0,4 giây quanh vùng đang nói.
- **Ảnh điện thoại:** đặt trong **khung điện thoại** đơn giản (viền đen bo góc, không logo hãng) trên nền gradient xanh nhạt. Có thể đặt 2–3 điện thoại cạnh nhau khi kể một chuỗi bước.
- **Chuyển cảnh:** fade hoặc trượt ngang 0,3–0,5 giây. **Không** dùng hiệu ứng lòe loẹt (xoay 3D, glitch).
- **Đầu video:** logo MIO (`brand/mio-logo-full.png`) hiện ra trên nền trắng, 2 giây.
- **Cuối video:** logo + dòng "makeitorganized.netlify.app".

## Âm thanh
- **Giọng đọc:** tiếng Việt chuẩn, giọng **nữ hoặc nam trẻ, ấm, rõ, tốc độ vừa** (khoảng 140 từ/phút), ngữ điệu tự tin như người thuyết trình. Toàn bộ lời đọc ở `05_LOI_DOC.txt`.
- **Nhạc nền:** lo-fi / corporate nhẹ, tích cực, khoảng 90 BPM, không lời.
  - Âm lượng **−22 dB đến −18 dB** dưới giọng đọc. Tăng lên một chút ở intro, giữa các chương và outro.
  - Nguồn miễn phí bản quyền: YouTube Audio Library, Pixabay Music (từ khóa "uplifting corporate lofi", "positive tech").
- **SFX (rất nhẹ):** "pop" khi hiện thẻ chữ, "whoosh" nhẹ khi chuyển chương. Tổng không quá 10 lần trong video.

## Không được làm
- Không vẽ lại hay sửa chữ bên trong ảnh chụp giao diện. Không thêm nút hay tính năng không có trong ảnh.
- Không dùng logo của thương hiệu khác (MoMo, Facebook…) làm hình minh họa.
- Không dùng ảnh người thật lấy từ nơi khác ngoài thư mục `images/` và `brand/`.
- Không làm chữ phụ chạy liên tục suốt video. Chỉ hiện chữ theo kịch bản. Phụ đề lời đọc là tùy chọn, nếu bật thì đặt ở đáy khung, cỡ nhỏ.
