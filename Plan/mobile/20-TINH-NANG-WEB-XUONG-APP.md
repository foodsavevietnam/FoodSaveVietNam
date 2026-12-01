# 20 · Tính năng Web → App: chọn gì mang xuống mobile

> Phiên bản: 1.1 · Ngày: 2026-12-01 · Trạng thái: Đã cập nhật Danh mục 56 Tính năng Tổng thể · Thuộc bộ: Plan/mobile/

Tài liệu này kiểm kê toàn bộ tính năng đang có trên 4 cổng web (`Web/FE/FOODSAVE_PARTNER.html`, `FOODSAVE_CHARITY.html`, `FOODSAVE_APP.html`, `FOODSAVE_VOLUNTEER.html`), quyết định tính năng nào mang xuống 2 app mobile (MIO cho khách, MIO Partner cho đối tác), tính năng nào giữ trên web, và ghi rõ API/màn app hiện có để tái dùng. Ma trận ở mục 3 mở rộng Brief 3.2.

## 1. Nguyên tắc chọn

| Đưa xuống mobile khi | Giữ trên web khi |
|---|---|
| Thao tác **tại quầy / đang di chuyển** (xác nhận đơn, quét QR, giao hàng, tặng phần còn lại cuối ngày) | Cần **màn lớn, nhiều cột**: bảng đối soát, danh sách người hưởng lợi, bảng xếp hạng chi tiết |
| Cần **camera** (barcode, hạn dùng, ảnh sản phẩm, CCCD, ảnh bàn giao) | **Soạn nội dung dài**: bài marketing AI, báo cáo ESG, gallery ảnh |
| Cần **push / thời gian thực** (đơn mới, quyên góp mới, TNV đang chạy, countdown nhãn Đỏ) | **Quản trị hệ thống**: `Web/FE/admin/`, chính sách đơn, phạt vi phạm, cài đặt hệ thống |
| Cần **offline / GPS nền / sinh trắc** (QR không mạng, hàng đợi ảnh, mở ví) | Thao tác **1 lần / hiếm** (đăng ký tổ chức, cấu hình tài khoản thanh toán) — app chỉ deep-link sang web |
| Hành vi lặp hàng ngày của tệp người dùng chính | Tính năng chưa chứng minh được giá trị trên web (giữ web để đo trước) |

Quy tắc phụ: mỗi tính năng mang xuống phải có API sẵn hoặc nằm trong danh sách API mới của Brief mục 6; không viết API riêng cho app.

## 2. Kiểm kê tính năng web theo cổng (đọc từ mã nguồn)

| Cổng | Nguồn trong mã | Mục menu / màn hình |
|---|---|---|
| Partner | `FOODSAVE_PARTNER.html` mảng `NAV` (dòng 1837–1849) | Tổng quan · Khiếu nại · Đơn hàng · Kho hàng · HSD · Tặng thực phẩm · Marketing · Auto-bot · Thống kê · AI · Bảng xếp hạng Xanh · Vi phạm · Xử phạt · Ví · Đối soát · Cài đặt hệ thống. Onboarding có OCR CCCD bằng Tesseract (dòng 1591). Trạng thái đơn: Mới → Đã nhận → Đóng gói → Sẵn sàng → Chờ pickup → Quét QR → Hoàn thành (`stM`, dòng 1294) |
| Charity | `FOODSAVE_CHARITY.html` mảng `NAV` (dòng 2079–2092) | Tổng quan · Donation Inbox · Ghép đơn · Pickup đang chạy · Bản đồ & Tuyến · Tình nguyện viên · Người hưởng lợi · Báo cáo ESG · Gallery ảnh · Cộng đồng · Tác động & CO₂ · Cài đặt tổ chức |
| Buyer PWA | `FOODSAVE_APP.html` mảng `TABS` (dòng 261) + các màn `go()` | 5 tab: Khám phá · Tìm kiếm · Yêu thích · Đơn hàng · Cá nhân. Màn phụ: `welcome/email/phone/otp/oauth` (đăng nhập), `profile`, `loc` (địa chỉ), `notifperm`, `map`, `detail`, `store`, `cart`, `confirm`, `pay/paying`, `order`, `chat`, `notifs`, `notifset`, `vouchers`, `wallet` (Ví hoàn tiền), `impact` (Vườn cây & tác động), `rep` (Điểm uy tín), `help`, `legal/legaldoc` (menu Cá nhân dòng 853–861) |
| Volunteer PWA | `FOODSAVE_VOLUNTEER.html` mảng `NAV` (dòng 1291) | 3 tab: Nhiệm vụ · Lịch sử · Hồ sơ. Hành động `data-act`: đăng nhập OTP email, chọn tổ chức (`pick-org`), bật/tắt trực (`toggle-active`), nhận/bắt đầu nhiệm vụ (`acc`, `start`), chỉ đường (`dir`), gọi (`call`), chụp ảnh bàn giao (`cam-*`), xong giai đoạn (`stage-done`), đổi vai (`set-role`) |

## 3. Ma trận đầy đủ Web → App

Ký hiệu quyết định: **MX** = Mang xuống · **CW** = Chỉ web · **MỚI** = Mới cho app (chưa có trên web). Ưu tiên P0 > P1 > P2. API ghi theo prefix mount ở `Web/BE/src/routes/index.ts`.

| Tính năng | Vai trò | Quyết định | Lý do | Ưu tiên | API hiện có | Màn app hiện có |
|---|---|---|---|---|---|---|
| Đơn hôm nay, xác nhận/đóng gói/sẵn sàng | Partner | MX | tại quầy, push | P0 | `GET /partner/dashboard`, `PATCH /orders/:id/status`, `GET /partner/orders/:id/customer-eta` | `App/app/(partner)/index.tsx` |
| Quét QR giao hàng | Partner | MX (đã có) | camera | P0 | `PATCH /orders/:id/status` | `App/app/(partner)/scan.tsx` |
| Kho hàng · HSD (đăng/sửa SP, nhãn) | Partner | MX (rút gọn: quét barcode + chụp hạn, xem W6/W7) | camera, tại quầy | P0 | `GET /partner/products`, `POST|PATCH /catalog/products`, `POST /partner/product-images/upload-url` | `App/app/(partner)/products.tsx` |
| Tặng thực phẩm (tạo donation, từ SP sắp hết, đóng gói, bàn giao) | Siêu thị, CH nhỏ | MX (1 nút "Tặng phần còn lại" cuối ngày) | tại quầy, camera | P0 | `POST /donations`, `POST /donations/from-product`, `PATCH /donations/:id/packed`, `PATCH /donations/:id/handover`, `PATCH /donations/:id/store-response` | chưa có → màn mới `(partner)/donate.tsx` |
| Khiếu nại (xem, phản hồi) | Partner | MX (đã có) | phản hồi nhanh | P0 | `GET /orders/complaints/list`, `POST /orders/complaints/:id/respond` | `App/app/(partner)/complaints.tsx` |
| Ví · Đối soát · Rút tiền | Partner | MX (xem số dư + rút; bảng đối soát chi tiết CW) | sinh trắc, nhanh | P0 | `GET /partner/wallet`, `GET /partner/withdrawals`, `POST /partner/withdrawals` (Idempotency-Key), `GET|POST /partner/payout-account` | `App/app/(partner)/wallet.tsx` |
| Voucher riêng | Partner | MX (xem + tạo nhanh 3 mẫu) | gắn bó khách | P1 | `GET|POST /partner/vouchers`, `PATCH /partner/vouchers/:id` | chưa có |
| Khách quen | Partner | MX (danh sách + nút nhắn voucher) | gắn bó | P1 | `GET /partner/customers` | chưa có |
| Thống kê · AI | Partner | MX dạng 3 thẻ + biểu đồ 7 ngày | màn nhỏ chỉ xem số | P1 | `GET /partner/dashboard`, `GET /eco-impact/partner` | chưa có (mở rộng `(partner)/index.tsx`) |
| Marketing · Auto-bot (AI studio, kênh đăng) | Partner | CW | màn lớn, soạn nội dung | – | `/marketing/*` giữ cho web | deep-link |
| Bảng xếp hạng Xanh | Partner | MX (widget Home) | gamification | P2 | `GET /eco-impact/leaderboard` | chưa có |
| Vi phạm · Xử phạt | Partner | CW (app chỉ push + banner) | hiếm, cần đọc kỹ | – | — | deep-link |
| Cài đặt hệ thống, hồ sơ cửa hàng | Partner | CW (app chỉ đổi giờ mở/đóng, `is_open`) | 1 lần | P2 | `PATCH /partner/profile`, `PATCH /catalog/stores/:id` | chưa có |
| OCR giấy tờ onboarding (CCCD/MST) | Partner, Khách sỉ | MX | camera | P1 | `POST /auth/register/partner`, `POST /support/applications` | chưa có |
| Donation Inbox (nhận/từ chối quyên góp) | Charity | MX | push, phản hồi nhanh | P0 | `GET /donations`, `PATCH /donations/:id/accept`, `PATCH /donations/:id/status` | chưa có → `(charity)/inbox.tsx` |
| Ghép đơn (tạo nhu cầu, duyệt đề xuất) | Charity | MX | cốt lõi, dùng chung với khách sỉ | P0 | `POST|GET /matching/needs`, `GET /matching/needs/:id/plans`, `POST /matching/needs/:id/reserve`, `POST /matching/needs/:id/cancel` | chưa có → `(charity)/needs.tsx` |
| Pickup đang chạy, phân công TNV | Charity | MX (màn theo dõi) | realtime | P0 | `PATCH /donations/:id/assign-volunteer`, `PUT /donations/:id/team` | chưa có → `(charity)/trips.tsx` |
| Bản đồ & Tuyến, TNV live | Charity | MX (khung P0, tuyến P1) | realtime | P0/P1 | `GET /charity/volunteers/live` (charity); TNV gửi vị trí qua `POST /location` sau `POST /location/consent` (039); chưa có API xem tuyến → API mới `GET /trips/:id/track` | tái dùng `App/src/components/NearbyMapView.tsx` |
| Tình nguyện viên (duyệt, vai trò) | Charity | MX (duyệt TNV mới) | push | P1 | `GET /charity/profiles/:id/volunteers`, `PATCH /charity/volunteers/:id` | chưa có |
| Người hưởng lợi | Charity | CW | bảng dài | – | `/charity/beneficiaries` | deep-link |
| Báo cáo ESG, Gallery, Cộng đồng | Charity | CW (app 1 thẻ ESG tóm tắt từ `GET /eco-impact/charity`) | báo cáo | P2 | `GET /charity/profiles/:id/reports`, `GET /charity/gallery` | deep-link |
| Cài đặt tổ chức | Charity | CW | 1 lần | – | `PATCH /charity/profiles/:id` | deep-link |
| Khám phá deal, lọc nhãn, gần tôi | Buyer | MX (đã có) | hàng ngày | P0 | `GET /catalog/products`, `GET /catalog/stores` | `App/app/(buyer)/index.tsx`, `map.tsx` |
| Tìm kiếm | Buyer | MX (gộp vào Khám phá) | hàng ngày | P0 | `GET /catalog/products?q=` | mở rộng `(buyer)/index.tsx` |
| Yêu thích, xem gần đây | Buyer | MX | gắn bó | P1 | `GET|POST|DELETE /customers/favorites/*`, `/customers/recent-views` | chưa có (`buyerEngagementClient.ts` sẵn) |
| Giỏ, thanh toán MoMo, QR offline | Buyer | MX (đã có) | thanh toán | P0 | `/cart/*`, `POST /orders`, `POST /orders/payments/momo` | `App/app/(buyer)/cart.tsx`, `offlineQrCache.ts` |
| Đơn hàng, chat, khiếu nại, hủy | Buyer | MX (đã có) | push | P0 | `GET /orders`, `/orders/:id/messages`, `/orders/:id/cancel-preview`, `POST /orders/:id/cancel`, `POST /orders/complaints` | `App/app/(buyer)/orders.tsx`, `order/[id]/*` |
| Địa chỉ đã lưu (`loc`) | Buyer | MX | gần tôi, đơn nhóm | P0 | `PATCH /profile/me` (mở rộng field), `POST /location/consent` | chưa có |
| Ví hoàn tiền (`wallet`) | Buyer | MX → Ví MIO (W12) | hủy đơn cần nơi nhận tiền | P0 | `GET /orders` (lọc refund) + API mới `GET /wallet/me` | chưa có |
| Voucher (`vouchers`) | Buyer | MX | checkout | P1 | `GET /catalog/vouchers` | chưa có |
| Cài đặt thông báo (`notifset`), ngôn ngữ | Buyer | MX | Store yêu cầu opt-out | P0 | `POST /push/devices`, `DELETE /push/devices`, `PATCH /profile/me` | chưa có |
| Thông báo (`notifs`) | Buyer | MX | push | P0 | `GET /notifications`, `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` | chưa có |
| Vườn cây & tác động (`impact`) | Buyer | MX → dashboard + thẻ chia sẻ (W9) | wow | P1 | `GET /eco-impact/me` | chưa có |
| Điểm uy tín (`rep`) | Buyer | MX (1 dòng trong Tôi) | minh bạch | P2 | `GET /customers/me/trust` | mở rộng `(buyer)/profile.tsx` |
| Đăng nhập Facebook | Buyer | MX | phổ biến VN | P1 | `POST /auth/facebook/start`, `/auth/facebook/callback` | mở rộng `App/src/services/authClient.ts` |
| Đánh giá đơn | Buyer | MX | sau khi nhận | P1 | `POST /orders/reviews` | chưa có |
| Trợ giúp, pháp lý, xóa tài khoản | Buyer | MX (đã có xóa TK) | Store yêu cầu | P0 | `GET /profile/me/delete-check`, `POST /profile/me/delete`, `POST /support/contact` | `App/app/account/delete.tsx` |
| Nhiệm vụ, trực, ảnh bàn giao, chỉ đường | TNV | MX (đã có) | GPS nền, camera | P0 | `/volunteer/tasks*`, `PATCH /volunteer/me/active`, `POST /location` | `App/app/(volunteer)/*` |
| Lịch sử nhiệm vụ, hồ sơ, avatar | TNV | MX | gắn bó | P1 | `GET /volunteer/tasks` (API không nhận tham số lọc — lọc "đã xong" phía app), `PATCH /volunteer/me`, `POST /volunteer/me/avatar-upload-url` | mở rộng `(volunteer)/index.tsx` |
| Admin, báo cáo tổng, automation | Admin | CW | — | – | `/admin/*` | không |
| Túi bí mật, Giờ vàng, Lấy hộ, Đơn nhóm, Khách sỉ, Quét là xong, 1 ảnh = 1 deal, Slot định kỳ, Streak, Live Activity, Push cận hạn, Ví MIO | nhiều | MỚI (W1–W12, xem `21-TINH-NANG-WOW.md`) | wow | theo đợt | API mới Brief mục 6 | — |

## 4. Danh sách rút gọn

### 4.1 "Mang xuống" theo app

| App | Tính năng mang xuống (thứ tự ưu tiên) |
|---|---|
| **MIO (khách lẻ + khách sỉ)** | Khám phá/tìm kiếm/gần tôi · Giỏ + MoMo + QR offline · Đơn/chat/khiếu nại/hủy · Thông báo + cài đặt thông báo/ngôn ngữ · Địa chỉ đã lưu · Ví hoàn tiền → Ví MIO · Xóa tài khoản · Yêu thích · Voucher · Impact dashboard · Đăng nhập Facebook · Đánh giá đơn · Điểm uy tín · Khách sỉ: tạo nhu cầu + duyệt đề xuất (tái dùng `/matching/needs`) |
| **MIO Partner (siêu thị, CH nhỏ, charity, TNV)** | Đơn hôm nay + ETA khách · Quét QR · Kho hàng rút gọn (quét barcode, chụp hạn) · Tặng phần còn lại · Khiếu nại · Ví + rút tiền · Voucher riêng (3 mẫu) · Khách quen · Thống kê 3 thẻ · BXH Xanh widget · OCR giấy tờ · Giờ mở/đóng · Charity: Inbox, Ghép đơn, Pickup/Chuyến, Bản đồ TNV live, duyệt TNV, 1 thẻ ESG · TNV: trực, nhiệm vụ, ảnh, lịch sử, hồ sơ |

### 4.2 "Chỉ web" và cách app deep-link

| Tính năng chỉ web | Vai trò | Cách app mở sang web |
|---|---|---|
| Marketing · Auto-bot (AI studio) | Partner | Nút "Soạn bài marketing" trong Tôi → mở `FOODSAVE_PARTNER.html#marketing` trên web live bằng `expo-web-browser`, kèm token qua `POST /auth/refresh` để đăng nhập sẵn |
| Vi phạm · Xử phạt, Cài đặt hệ thống, Đối soát chi tiết | Partner | Push "Có vi phạm mới" → mở `FOODSAVE_PARTNER.html#viol`; app hiện banner tóm tắt |
| Người hưởng lợi, Báo cáo ESG, Gallery, Cộng đồng, Cài đặt tổ chức | Charity | Thẻ ESG trong Tôi → "Xem báo cáo đầy đủ" mở `FOODSAVE_CHARITY.html#reports` |
| Admin, chính sách đơn, automation | Admin | Không deep-link; app không có vai admin |
| Đăng ký tổ chức/đối tác lần đầu (ngoài OCR) | Partner, Charity | App cho nhập OCR + gửi `POST /support/applications`; phần duyệt ở `Web/FE/admin/` |

**Phụ thuộc:** web hiện điều hướng bằng `go(p)` (`FOODSAVE_PARTNER.html:1852`, `FOODSAVE_CHARITY.html:2095`) và không đọc hash URL. Để deep-link `#marketing`, `#viol`, `#reports` hoạt động cần thêm bước đọc `location.hash` khi khởi tạo rồi gọi `go()` (thay đổi nhỏ ở 2 tệp web, nằm trong Đợt A). Trước khi có thay đổi này, app chỉ mở trang gốc.

Quy ước kỹ thuật deep-link: scheme app `mio://` (đã khai báo trong `App/app.config.ts`); web → app dùng link `mio://order/<id>`, `mio://store/<id>`; app → web dùng `expo-web-browser` (không WebView bọc trang web để tránh Apple Guideline 4.2). Mọi link web mở từ app phải giữ nguyên tên tệp `FOODSAVE_*.html` theo CLAUDE.md.

## 5. Ma trận 56 Tính năng Tổng thể đã Chủ dự án Chốt (2026-12-01)

Bảng dưới ánh xạ đủ **56/56 tính năng** trong danh mục của Chủ dự án vào phân hệ tương ứng (`MIO`, `MIO Partner`, `Web Admin`), đối chuẩn theo các nền tảng lớn (GrabFood, ShopeeFood, beFood, Alipay Ant Forest, Instacart AI, Too Good To Go MyStore, GrabMerchant):

| Nhóm | Danh sách tính năng (đủ 56 mục) | Phân hệ hiển thị & Mẫu UX từ các nền tảng lớn |
|---|---|---|
| **A. Khám phá, Tìm kiếm & AI Người mua (1–15)** | 1. Đăng ký & mua hàng người dùng cuối · 2. Xác định & đổi vị trí · 3. Tìm kiếm tức thời · 4. Tìm kiếm gần đây · 5. Từ khóa phổ biến · 6. Trợ lý tìm hàng bằng ngôn ngữ tự nhiên · 7. AI Chatbot / AI Assistant · 8. Khám phá deal · 9. Duyệt theo nhãn (`Xanh/Vàng/Đỏ`) · 10. Duyệt theo nhóm hàng · 11. Lọc & sắp xếp nâng cao · 12. Danh sách nhà cung cấp gần nhất · 13. Bản đồ nhà cung cấp gần bạn · 14. Xem trang nhà cung cấp · 15. Xem chi tiết sản phẩm & Chia sẻ sản phẩm | **App `MIO`:** Header vị trí kiểu GrabFood + Search Overlay kiểu ShopeeFood (lịch sử + từ khoá hot) + **🤖 Trợ lý AI kiểu Instacart/Rufus** (gõ câu tự nhiên → trả thẻ combo món + nút *"Thêm cả bộ vào Chuyến gom"*) + Grid 8 nhóm hàng + Lọc nâng cao + Bản đồ ghim giá kiểu Flashfood/TGTG + Storefront nhà cung cấp + Chi tiết món có Chia sẻ Zalo. |
| **B. Giỏ hàng, Giữ chỗ, Thanh toán & Nhận hàng (16–27)** | 16. Quản lý yêu thích · 17. Mua lại · 18. Giỏ hàng & đặt ngay · 19. **Giữ hàng có thời hạn** · 20. Sử dụng voucher · 21. Quản lý phương thức thanh toán · 22. Thanh toán trước trên app · 23. Xem & theo dõi đơn hàng · 24. **Nhận hàng bằng QR hoặc mã chữ** · 25. Xem điểm nhận & chỉ đường · 26. Chat với nhà cung cấp · 27. Hủy đơn & hoàn tiền | **App `MIO`:** Tim yêu thích món/quán + Dải Mua lại 1 chạm + Giỏ Chuyến gom đa tiệm & Đặt ngay + Thanh **Giữ suất đếm ngược (`⏳ Giữ hàng 09:45`)** chống mất món hiếm + Kho Voucher kết hợp tự áp mã lợi nhất + Quản lý thanh toán (Ví MIO/MoMo/VietQR) + Split-Map Tracking + **QR sáng 100% kèm Mã chữ 6 ký tự** + Chat câu mẫu nhanh + Hủy đơn hoàn tiền Ví MIO tức thì. |
| **C. Hậu mãi, Uy tín, Vườn cây ESG & Hỗ trợ (28–38)** | 28. Khiếu nại đơn hàng · 29. Đánh giá sản phẩm · 30. Đánh giá nhà cung cấp · 31. Nhận & xem thông báo · 32. Thông báo cá nhân hóa · 33. Ví hoàn tiền · 34. Thống kê cá nhân & điểm uy tín · 35. Theo dõi tác động ESG · 36. **Vườn cây uy tín** · 37. Giới thiệu bạn bè & ưu đãi lần đầu · 38. Quản lý yêu cầu hỗ trợ, Tra cứu FAQ & Xem chính sách | **App `MIO`:** Khiếu nại đính ảnh ≤200KB + Đánh giá kép (Món + Quán) + Trung tâm Thông báo & Cài đặt cá nhân hóa + **🌳 Vườn Cây Uy Tín kiểu Alipay Ant Forest × Shopee Nông Trại** (thu hoạch "Giọt Xanh" từ mỗi g CO₂ cứu được & đơn đúng giờ để nuôi cây mở voucher) + Điểm Uy tín + Thẻ ESG + Giới thiệu bạn bè + Ticket hỗ trợ, FAQ & Chính sách. |
| **D. Doanh nghiệp, Đa chi nhánh & Đồng bộ Kho (39–50)** | 39. Đăng ký & xác minh TK doanh nghiệp (KYB) · 40. Quản lý hồ sơ doanh nghiệp · 41. Quản lý nhiều chi nhánh & phân quyền (`store_members`) · 42. Đăng hàng cận date · 43. Quản lý tồn kho & nhãn Xanh, Vàng, Đỏ · 44. **Đồng bộ tồn kho định kỳ** · 45. Xử lý đơn hàng & xác nhận giao hàng · 46. Báo cáo & đối soát cơ bản · 47. **Báo cáo tác động ESG cho đối tác** · 48. Hỏi đáp & hướng dẫn nghiệp vụ · 49. Tích hợp AI Assistant cho đối tác · 50. Luồng quyên tặng từ doanh nghiệp | **App `MIO Partner`:** KYB OCR giấy phép + Hồ sơ & trạng thái quán kiểu GrabMerchant + Bộ chuyển Chi nhánh & phân quyền `owner/manager/cashier_qr` + Quét mã/Ảnh AI đăng cận date + Kho nhãn Xanh/Vàng/Đỏ + **Đồng bộ ERP/POS/CSV định kỳ 15p kiểu TGTG MyStore** + 4 Sub-tab xử lý đơn & Quét QR/Mã chữ + Ví đối soát & **Báo cáo ESG Đối tác xuất PDF** + Sổ tay & AI Nghiệp vụ. |
| **E. Tổ chức Từ thiện, TNV & Trang Quản trị (51–56)** | 51. Đăng ký & xác minh tổ chức từ thiện · 52. Luồng quyên tặng & Mua trợ giá từ thiện · 53. **Biên nhận & chứng nhận quyên tặng** · 54. Điều phối đội Tình nguyện viên & Slot · 55. AI Chatbot hỗ trợ điều phối · 56. **Trang quản trị (Admin Portal)** | **App `MIO Partner` + Cổng `Web/FE/admin/`:** KYB Tổ chức từ thiện + Hộp thư nhận lô 0đ & Đặt gom giá trợ giá (`D4`) + Sinh **Biên nhận điện tử & Chứng nhận Quyên tặng ESG** + Điều phối TNV live GPS kiểu GrabDriver + Cổng Admin duyệt KYB, khiếu nại, rút tiền, quy tắc nhãn & ESG toàn sàn. |

## Đường dẫn mã hiện có tái dùng

| Đường dẫn | Dùng để làm gì |
|---|---|
| `Web/FE/FOODSAVE_PARTNER.html` (NAV dòng 1837, `stM` dòng 1294, Tesseract dòng 1591) | Nguồn kiểm kê menu Partner, trạng thái đơn, OCR |
| `Web/FE/FOODSAVE_CHARITY.html` (NAV dòng 2079) | Nguồn kiểm kê menu Charity |
| `Web/FE/FOODSAVE_APP.html` (TABS dòng 261, menu Cá nhân dòng 853–861) | Nguồn kiểm kê màn Buyer PWA |
| `Web/FE/FOODSAVE_VOLUNTEER.html` (NAV dòng 1291) | Nguồn kiểm kê màn TNV |
| `Web/BE/src/routes/index.ts` | Prefix mount của mọi API |
| `Web/BE/src/routes/{partner,donation,matching,charity,order,customer,profile,push,notification,volunteer,auth,ecoImpact,catalog,cart,location}Routes.ts` | Endpoint ghi trong ma trận |
| `App/app/(buyer)/*`, `App/app/(partner)/*`, `App/app/(volunteer)/*`, `App/app/order/[id]/*`, `App/app/account/delete.tsx` | Màn app hiện có |
| `App/src/services/{authClient,buyerEngagementClient,partnerClient,volunteerClient,offlineQrCache,mapProvider}.ts` | Client sẵn cho các tính năng mang xuống |
| `App/src/components/NearbyMapView.tsx` | Bản đồ tái dùng cho màn Charity |
| `App/app.config.ts` | Scheme `mio` cho deep-link |
| `System/database/User/039_live_location.sql` | `location_consents` cho địa chỉ/vị trí |

## Nguồn tham khảo

- Web live: https://makeitorganized.netlify.app
- Flashfood Partner app (mẫu tách app đối tác): https://flashfood.com/en/press/Flashfood-Launches-Flashfood-For-Partners-a-New-App-for-Grocers
- Too Good To Go cách nhận hàng (mẫu luồng khách): https://toogoodtogo.com/how-to-collect-too-good-to-go
