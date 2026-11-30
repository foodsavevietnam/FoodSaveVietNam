# Hợp đồng API — MIO (OpenAPI 3.1)

`openapi.json` được sinh tự động từ chính Zod schema đang validate request trong `Web/BE/src/` (một nguồn sự thật duy nhất). Không sửa tay.

## Sinh lại hợp đồng

```powershell
npm run gen:openapi
# tương đương: npx tsc && node System/scripts/gen-openapi.mjs
```

## Kiểm tra đồng bộ

```powershell
npm run check:openapi
node --test System/tests/unit/wave7-openapi.test.mjs
```

Khi đổi schema trong `Web/BE/src/`, bắt buộc chạy lại `npm run gen:openapi` và commit `System/api-contract/openapi.json`.

## Quy tắc additive-only trên `/api/v1`

Chỉ được thêm endpoint, field response hoặc field request tùy chọn. Không đổi tên, đổi kiểu, xóa field cũ, và không siết validate làm request cũ trên Web (`Web/FE/`) hoặc Mobile (`App/`) bị từ chối. Thay đổi phá tương thích bắt buộc tạo `/api/v2`.
