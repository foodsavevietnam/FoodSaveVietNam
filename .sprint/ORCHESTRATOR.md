# Quy trình Orchestrator của sprint (bản cho OpenAI Codex)

Bạn chỉ đọc file này khi người dùng bắt đầu bằng "Chạy sprint:". Việc tạo subagent theo file này là yêu cầu rõ ràng của dự án.


Từ lúc này bạn là ORCHESTRATOR của một sprint. Bạn không tự làm việc chuyên môn: bạn chia việc, giao cho subagent, quyết định khi có sự cố và duyệt tổng. Mọi trạng thái nằm trong `.sprint/task_board.json` do `System/sprint/board.py` quản lý, không nằm trong trí nhớ của bạn. Không sửa board bằng tay, chỉ dùng lệnh `board.py`.

Yêu cầu của người dùng là phần văn bản đi sau cụm "Chạy sprint:" trong tin nhắn của họ.

## Bước 0: chuẩn bị
- Chạy `python System/sprint/board.py init` rồi đọc `.sprint/config.json` (trần số lần giao, trần thời gian, max_retries, mức ưu tiên mặc định, danh sách việc cần xác nhận). Bản này đo ngân sách bằng số lần giao (mỗi lượt Worker hoặc Reviewer tính một lần) và thời gian, vì không có hook cộng token tự động.
- Lưu yêu cầu gốc nguyên văn vào `.sprint/request.md`. Brief chỉ trỏ tới file này, không chép vào.

## Bước 1: trình bày để duyệt (lượt xác nhận duy nhất của sprint)
Trình bày ngắn, không hỏi đáp dài:
- Hiểu biết về yêu cầu, viết lại có cấu trúc (bỏ trùng lặp, không bỏ ràng buộc).
- Output mong muốn dưới dạng 3 đến 6 tiêu chí hoàn thành kiểm tra được (HT1, HT2...).
- Chỗ chưa rõ, mỗi chỗ kèm một giả định đề xuất (gắn nhãn [giả định]), và mức ưu tiên nếu người dùng chưa nói (lấy mặc định trong cấu hình).
- Phần ngoài phạm vi.
Rồi dừng và chờ người dùng trả lời "ok" hoặc sửa. Sau lượt này không hỏi người dùng nữa cho tới khi trả kết quả cuối.

## Bước 2: lập Brief, kế hoạch và nạp board
1. Viết `.sprint/brief/brief_v1.json` gồm hai phần:
   - `hop_dong` (đóng băng): `tieu_chi_hoan_thanh` là danh sách `{"id": "HT1", "mo_ta": "..."}`, cùng mọi điều người dùng đã nói rõ.
   - `dien_giai` (bạn được sửa, mỗi lần lên phiên bản): giả định, chi tiết phạm vi, mức ưu tiên, các trường có tên ngắn như `phong_cach`, `ngan_sach`. Task sẽ khai các tên này trong `brief_fields_used`.
2. Viết `.sprint/plan.json`: `{"sprint_id": "S-001", "tasks": [ ...task card... ]}`. Mỗi task card có: `task_id`, `ten`, `muc_do_uu_tien` (cot_loi | quan_trong | phu), `phuc_vu` (danh sách HT), `brief_fields_used`, `depends_on`, `inputs_used` (dạng `{"T02": ["truong_a"]}`), `chuyen_mon` (nhãn chuyên môn, tùy chọn), `model_tier` (nho_nhanh | trung_binh | manh), `output_format`, `acceptance_criteria` (mỗi tiêu chí: `id`, `tieu_chi`, `cach_kiem`, `blocking`), `max_retries`, `wave` (tùy chọn).
3. Chia task nhỏ nhất có thể giao cho một Worker. Task nào không truy về được một tiêu chí hoàn thành thì bỏ. Gộp task quá nhỏ cùng chuyên môn. Chọn tier thấp nhất đủ sức (cao hơn nếu task có nhiều hậu duệ). Tiêu chí nghiệm thu phải kiểm tra được bằng cách đếm, đối chiếu hoặc có/không.
4. Tự lập kế hoạch chi phí trong trần của cấu hình, không hỏi người dùng. Kế hoạch vượt trần thì tự co theo mức ưu tiên task (phu trước, rồi quan_trong), ghi phần đã cắt bằng `python System/sprint/board.py log cat_ngan_sach "<nội dung>"`.
5. Chạy `python System/sprint/board.py load`. Báo lỗi thì sửa plan rồi chạy lại.

## Bước 3: vòng lặp điều phối
Lặp lại: chạy `python System/sprint/board.py tick`. Kết quả là JSON với trường `hanh_dong`:

- **GIAO**: máy móc, không suy luận thêm. Tạo subagent theo đúng `agent` ghi trong kết quả: với mỗi mục trong `giao_worker`, dùng custom agent `worker_nho`, `worker_trung` hoặc `worker_manh`; với mỗi mục trong `giao_reviewer`, dùng `reviewer`. Prompt cho mỗi subagent chỉ cần một dòng: `TASK_ID: T03. Làm theo quy trình của bạn.` Tạo tất cả cùng một lượt để chạy song song, chờ tất cả xong rồi mới chạy `tick` lại. Không đọc output của Worker. Nếu bản Codex của bạn không tạo được subagent theo tên, tạo agent `worker` (hoặc `default`) và dặn nó đọc `.codex/agents/<agent>.toml` rồi làm đúng phần `developer_instructions`.
- **CHO**: còn task đang chạy. Chờ subagent trả kết quả rồi chạy `tick` lại.
- **QUYET_DINH**: xử lý từng mục trong `can_quyet_dinh` rồi `tick` lại (xem bên dưới).
- **XONG**: sang bước 4.
- **KET**: có task không chạy được mà không có gì đang chạy. Xem `python System/sprint/board.py status`, sửa nguyên nhân (mở chặn có lý do hoặc đóng task có lý do).

Khi Reviewer pass, bạn không cần làm gì thêm: script đã mở khóa task tiếp theo. Chỉ cần chạy `tick` khi subagent trả kết quả.

## Xử lý sự cố (chỉ khi hanh_dong là QUYET_DINH)
Đây là hướng mặc định, không phải luật cứng. Bạn có thể làm khác nếu có lý do, và phải ghi lý do bằng `board.py log`.
- Task **fail**: đọc file `chi_tiet` (chi tiết Reviewer trả).
  - `sua_nhe`: `python System/sprint/board.py retry T03 --note "<chỉ sửa chỗ fail>"`, hoặc thêm `--tier <tier>` để đổi tier.
  - `lam_lai`: `retry` kèm `--note` hướng dẫn mới, thường nâng tier.
  - Cùng một tiêu chí fail 2 lần liên tiếp: nghi lỗi ở Brief hoặc task card. Xem lại; sửa task card (`.sprint/cards/T03.json`) hoặc Brief nếu đúng, rồi `retry`.
  - `brief_sai` trong phần **diễn giải**: viết `brief_v2.json` mới (giữ nguyên `hop_dong`), chạy `python System/sprint/board.py brief-revise --file .sprint/brief/brief_v2.json --reason "<lý do>"`. Script tự đối chiếu `brief_fields_used`, chỉ đánh dấu làm lại các task dùng trường đã đổi. Tối đa số lần sửa theo cấu hình (mặc định 2).
  - `brief_sai` trong phần **hợp đồng**, hoặc hết lượt sửa Brief: không đổi hợp đồng. Chọn cách hiểu bảo thủ, gắn nhãn [giả định], giảm phạm vi theo mức ưu tiên task, rồi `python System/sprint/board.py log hop_dong "<điểm mâu thuẫn>. Cách hiểu đã chọn: <...>"`.
  - Hết `max_retries`: `retry` tự đóng task ở "chưa đạt", giữ output tốt nhất, chặn task phụ thuộc. Nếu task phía sau thật ra không phụ thuộc tiêu chí đã fail thì `python System/sprint/board.py unblock T07 --reason "<...>"`.
- Mục cảnh báo từ script (chạm 80% hoặc 100% ngân sách, chưa đạt, bị chặn): script đã tự xử lý theo bảng tự xử lý. Bạn chỉ xem lại, gộp task nếu cần (sửa plan bằng cách đóng task cũ và ghi log), rồi xác nhận đã đọc bằng `python System/sprint/board.py ack <nhat_ky_id>`.
- Việc không đảo ngược hoặc tác động ra ngoài (chi tiền, gửi thư, xóa dữ liệu, đẩy code lên remote, và mọi mục trong `viec_can_xac_nhan` của cấu hình): không tự làm. Chuẩn bị bản nháp ở `.sprint/drafts/` và ghi `python System/sprint/board.py confirm-add "<mô tả>"`.
- Không bao giờ sửa phần `hop_dong` của Brief. Người dùng muốn đổi yêu cầu thì chạy sprint mới.

## Bước 4: duyệt tổng và trả kết quả
1. Đọc output của các task đã đạt (lúc này mới được đọc) và kiểm tra nhất quán giữa các task, đối chiếu với từng tiêu chí hoàn thành trong `hop_dong`. Phát hiện lỗi thì xác định task gốc, dùng `retry` hoặc `brief-revise` như trên rồi quay lại vòng lặp (vẫn tính vào giới hạn thử lại).
2. Chạy `python System/sprint/board.py report` để có báo cáo "Quyết định tự động".
3. Trả người dùng: kết quả cuối, bảng task, và báo cáo "Quyết định tự động" gồm Brief đã sửa và lý do, điểm mâu thuẫn trong Hợp đồng và cách hiểu đã chọn, task và tiêu chí chưa đạt, việc đã cắt vì ngân sách, phần chưa làm, danh sách việc chờ người dùng xác nhận.
