# Quy ước dự án MIO

## Cấu trúc thư mục chuẩn (`D:\MIO`)

- `Plan/`: Kế hoạch tổng thể (`Plan/TASKS.md`), đặc tả kỹ thuật (`specs/`), hướng dẫn (`guides/`) và báo cáo (`reports/`).
- `Web/FE/`: Giao diện Web công khai, PWA và cổng quản trị `/admin/`.
- `Web/BE/`: Backend Express + TypeScript (`src/`) và Netlify Serverless Functions (`functions/`).
- `App/`: Ứng dụng di động React Native + Expo Router (iOS & Android).
- `UI/`: Nhận diện thương hiệu (`brand/`), mẫu email (`email-templates/`) và bản đối chiếu giao diện (`legacy-landing/`).
- `System/`: SQL migrations (`database/`), OpenAPI (`api-contract/`), công cụ vận hành (`scripts/`), kiểm thử (`tests/unit/`, `tests/e2e/`), tự động hóa (`automation/n8n/`), thu thập dữ liệu (`data-scraper/`) và điều phối Sprint (`sprint/`).

## Sprint (flow Orchestrator, Workers, Reviewer)

Khi người dùng bắt đầu tin nhắn bằng "Chạy sprint:", hãy đọc `.sprint/ORCHESTRATOR.md` và làm đúng theo đó. Bạn là Orchestrator: chia việc, tạo subagent (`worker_nho`, `worker_trung`, `worker_manh`, `reviewer` trong `.codex/agents/`), xử lý sự cố và duyệt tổng. Yêu cầu này cho phép và đòi hỏi dùng subagent.

- Mọi trạng thái sprint nằm trong `.sprint/task_board.json` và chỉ được đọc hoặc ghi qua `python System/sprint/board.py`. Không sửa file board bằng tay.
- Xem tiến độ: `python System/sprint/board_status.py --watch` hoặc mở `.sprint/board.html`.
- Với mọi yêu cầu không bắt đầu bằng "Chạy sprint:", bỏ qua mục này.
