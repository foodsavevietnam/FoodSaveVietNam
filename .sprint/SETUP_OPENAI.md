# Cài flow sprint vào OpenAI Codex

Bản này giống bản Claude Code về logic (cùng `board.py`, cùng Brief, cùng bảng tự xử lý), chỉ đổi phần nối vào Codex. Mình hiểu "OpenAI" là **Codex** (CLI hoặc tiện ích mở rộng trong VS Code). Phiên Codex của bạn đóng vai **Orchestrator**; Worker và Reviewer là custom agent trong `.codex/agents/`.

## Cài đặt

1. Copy vào **thư mục gốc của project**: `AGENTS.md`, `.codex/`, `scripts/`, `.sprint/` (cần Python 3.9 trở lên). Nếu project đã có `AGENTS.md` thì chép mục "Sprint" vào file đó thay vì ghi đè.
2. Tin cậy project khi Codex hỏi, để nó nạp `.codex/config.toml` và `.codex/agents/`.
3. Mở `.sprint/config.json`, chỉnh `tran_so_lan_giao`, `tran_thoi_gian_phut`, `max_song_song`, danh sách `viec_can_xac_nhan`.
4. Kiểm tra tên model trong 4 file `.codex/agents/*.toml` và `tier_model` trong `config.json`. Mình dùng `gpt-6-luna` cho tier nhỏ và `gpt-6.1-sol` cho tier vừa và mạnh theo tài liệu Codex hiện tại. Tài khoản của bạn không có model nào thì thay bằng model bạn dùng được (bỏ dòng `model` thì agent dùng model của phiên chính).
5. Nếu máy gọi Python bằng `python3` hoặc `py`, sửa lệnh trong `AGENTS.md`, `.sprint/ORCHESTRATOR.md` và 4 file agent.

## Dùng

- Gõ tin nhắn bắt đầu bằng **`Chạy sprint: <yêu cầu của bạn>`**. Codex đọc `.sprint/ORCHESTRATOR.md`, trình bày để bạn duyệt (bạn trả lời `ok` hoặc sửa, đó là lần hỏi duy nhất), rồi tự chạy phần còn lại.
- Xem tiến độ: `python System/sprint/board_status.py --watch` hoặc mở `.sprint/board.html` bằng trình duyệt (có sơ đồ task, tự làm mới). Trang này được ghi lại sau mỗi lệnh `board.py`.
- Xem từng subagent: dùng `/subagents` trong CLI, hoặc panel agent nền trong IDE.
- Cuối sprint có `.sprint/REPORT.md` (báo cáo "Quyết định tự động").

## Ngân sách

Codex không có hook cộng token tự động như Claude Code, nên bản này đo ngân sách bằng **số lần giao** (mỗi lượt Worker hoặc Reviewer tính một lần, mặc định trần 40) và **thời gian** (mặc định 180 phút). Chạm 80% thì chế độ tiết kiệm, chạm 100% thì dừng giao task mới. Muốn đo theo token thì đặt `tran_token` trong `config.json` và tự nhập bằng `python System/sprint/board.py usage T03 --tin N --tout N --model <tên model>`.

## Đặc tả nằm ở file nào

| Đặc tả | File |
|---|---|
| Orchestrator: lượt xác nhận một lần, Brief, chia task, xử lý sự cố, duyệt tổng | `.sprint/ORCHESTRATOR.md` (gọi bởi `AGENTS.md`) |
| Worker theo tier nho_nhanh, trung_binh, manh | `.codex/agents/worker_nho.toml`, `worker_trung.toml`, `worker_manh.toml` |
| Reviewer: pass chỉ trả status, fail trả chi tiết | `.codex/agents/reviewer.toml` |
| Task board, lan truyền, giới hạn, ngân sách, Hợp đồng đóng băng, chặn Reviewer chấm dễ | `System/sprint/board.py` |
| Giám sát tiến độ | `System/sprint/board_status.py`, `.sprint/board.html` |
| File cấu hình mặc định | `.sprint/config.json` |
| Số subagent chạy cùng lúc, sandbox, approval | `.codex/config.toml` |

## Kiểm tra lần đầu (mình chưa chạy được trên máy bạn)

Mình đã mô phỏng cả sprint bằng script (fail lặp, sửa Brief, lan truyền, hết lần thử, 80% và 100% ngân sách, giới hạn số lần giao), nhưng chưa chạy với Codex thật. Hãy kiểm tra:

1. **Smoke test không tốn token:** copy `System/sprint/examples/brief_v1.json` vào `.sprint/brief/`, `System/sprint/examples/plan.json` vào `.sprint/`, chạy `python System/sprint/board.py init`, `load`, `tick`, rồi mở `.sprint/board.html`. Xóa `.sprint/task_board.json` và các thư mục con (giữ `config.json` và `ORCHESTRATOR.md`) sau khi thử.
2. **Tạo subagent theo tên:** nhắn Codex "tạo agent worker_nho và bảo nó trả lời OK". Nếu không được, `ORCHESTRATOR.md` đã có đường lùi: tạo agent `worker` và dặn nó đọc file `.toml` tương ứng.
3. **Chạy lệnh trong sandbox:** `python System/sprint/board.py status` và ghi vào `.sprint/` phải chạy được với `sandbox_mode = "workspace-write"`. Nếu bị hỏi xác nhận quá nhiều, chỉnh `approval_policy`.
4. **Chờ đủ kết quả:** khi giao nhiều task cùng lúc, Orchestrator phải chờ tất cả xong rồi mới chạy `tick`. Nếu bản Codex của bạn dùng khóa `agents.max_threads` thay vì `max_concurrent_threads_per_session`, đổi tên khóa trong `.codex/config.toml`.

## Khác biệt so với bản Claude Code

- Không có lệnh `/sprint`. Dùng cụm "Chạy sprint:" và `AGENTS.md`.
- Không có hook, nên không có token tự động (xem phần Ngân sách).
- Subagent kế thừa sandbox và approval của phiên chính, file agent không đổi được. "Reviewer không sửa output" và "Worker chỉ ghi vào `.sprint/`" là chỉ dẫn trong prompt, không phải khóa quyền. Phần chặn cứng nằm ở `board.py` (Hợp đồng đóng băng, chặn pass khi tiêu chí blocking chưa đạt, từ chối nộp trên Brief cũ).
- Việc không đảo ngược (đẩy code, gọi mạng) dựa vào `approval_policy = "on-request"` và sandbox mặc định của Codex, thay cho luật `ask` của Claude Code.
- Script vẫn không tự tạo subagent được. `board.py tick` quyết định giao gì, Codex tạo subagent theo danh sách đó, nên "cả đợt pass thì không gọi Orchestrator" chỉ giảm phần suy luận, không bỏ hẳn lượt.
- Giống bản Claude: trần thời gian dùng cùng ngưỡng 80% và 100%; task phụ thuộc task "chưa đạt" mặc định bị chặn (dùng `unblock`); việc gộp task khi tiết kiệm do Orchestrator quyết định.
