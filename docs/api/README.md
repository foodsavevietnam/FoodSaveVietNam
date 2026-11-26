# API app mobile (OpenAPI 3.1)

`openapi.json` được sinh tự động từ chính Zod schema đang validate request (một nguồn sự thật). Không sửa tay.

## Sinh lại

```bash
npx tsc
node scripts/gen-openapi.mjs
```

## Kiểm đồng bộ

```bash
node scripts/gen-openapi.mjs --check   # exit 1 nếu spec lệch Zod schema
node --test tests/wave7-openapi.test.mjs
```

Đổi schema trong `src/` thì phải chạy lại lệnh sinh và commit `openapi.json`.

## Quy tắc additive-only trên /api/v1

Chỉ được thêm endpoint, field response hoặc field request tùy chọn. Không đổi tên, đổi kiểu, xóa field cũ, và không siết validate làm request cũ bị từ chối. Thay đổi phá tương thích phải tạo `/api/v2`.

## Endpoint đã có trong spec

| Method | Path | Đăng nhập |
|---|---|---|
| GET | `/app/config` | Không |
| POST, DELETE | `/push/devices` | Có (người mua hoặc tình nguyện viên) |
| POST | `/orders` | Có (customer, admin), `Idempotency-Key` |
| POST | `/orders/complaints` | Có (customer, admin), `Idempotency-Key` |
| POST | `/partner/withdrawals` | Có (partner), `Idempotency-Key` |
| GET | `/health` | Không |

Shape `data` của response 2xx cho đơn hàng, khiếu nại, lệnh rút hiện để object tự do vì chưa có schema runtime; bổ sung dần khi có schema response.

## Việc còn lại

- SDK `packages/api-client` (sinh từ `openapi.json`) để đến APP-4, khi có dự án Expo.
- Mở rộng spec sang các endpoint còn lại khi app mobile cần.
