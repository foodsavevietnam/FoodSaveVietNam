-- ============================================================================
-- 046_volunteer_sessions_and_account_deletion.sql (Wave 8B — APP-2b & phiên TNV)
-- Chạy SAU 045. Chạy lại nhiều lần an toàn (idempotent 100%).
--
-- Làm gì:
--   1. Bổ sung cột `deleted_at` và `deletion_reason` trên `public.profiles` để phục vụ
--      tự xóa tài khoản (Apple App Store 5.1.1(v) & Google Play Data Safety) theo cơ chế
--      ẩn danh hóa PII nhưng giữ nguyên toàn vẹn chứng từ `orders`, `wallets`, `ledger_entries`,
--      `withdrawals`. Đồng thời gỡ ràng buộc khóa ngoại `profiles_id_fkey` (`ON DELETE CASCADE`
--      tới `auth.users`) để việc xóa danh tính `auth.users` không kéo xóa dòng `profiles` đã ẩn danh.
--   2. Tạo bảng `public.volunteer_refresh_sessions` lưu băm SHA-256 của refresh token cho TNV,
--      bật RLS không tạo policy và thu hồi toàn bộ quyền của `anon, authenticated` (chỉ Backend
--      dùng `service_role` truy cập).
--
-- Hướng dẫn hoàn tác (xem thêm khối SQL hoàn tác ở cuối tệp):
--   Xóa bảng `public.volunteer_refresh_sessions` và gỡ hai cột `deleted_at`, `deletion_reason`
--   trên `public.profiles` nếu cần quay lui trước khi phát sinh dữ liệu thật.
-- ============================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

-- Gỡ mọi khóa ngoại từ public.profiles -> auth.users (ON DELETE CASCADE) qua pg_constraint để khi gọi
-- auth.admin.deleteUser(), dòng hồ sơ đã ẩn danh cùng đơn hàng / ví / bút toán sổ cái vẫn bảo toàn 100%
-- ngay cả khi tên ràng buộc khác `profiles_id_fkey`.
DO $$
DECLARE
  fk_rec RECORD;
BEGIN
  FOR fk_rec IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class src ON src.oid = c.conrelid
    JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
    JOIN pg_class dst ON dst.oid = c.confrelid
    JOIN pg_namespace dst_ns ON dst_ns.oid = dst.relnamespace
    WHERE c.contype = 'f'
      AND src_ns.nspname = 'public' AND src.relname = 'profiles'
      AND dst_ns.nspname = 'auth' AND dst.relname = 'users'
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS %I', fk_rec.conname);
  END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS public.volunteer_refresh_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  volunteer_id uuid NOT NULL REFERENCES public.volunteers(id) ON DELETE CASCADE,
  charity_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  amr text NOT NULL DEFAULT 'otp' CHECK (amr IN ('otp', 'demo')),
  device_info text CHECK (device_info IS NULL OR char_length(device_info) <= 240),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS volunteer_refresh_sessions_vid_idx
  ON public.volunteer_refresh_sessions (volunteer_id);

CREATE INDEX IF NOT EXISTS volunteer_refresh_sessions_expires_idx
  ON public.volunteer_refresh_sessions (expires_at);

ALTER TABLE public.volunteer_refresh_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.volunteer_refresh_sessions FROM anon, authenticated;

COMMIT;

-- ============================================================================
-- Rollback / Hoàn tác (chỉ chạy thủ công khi cần quay lui và chưa có phiên/hồ sơ xóa cần giữ):
--
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- DROP TABLE IF EXISTS public.volunteer_refresh_sessions;
-- ALTER TABLE public.profiles
--   DROP COLUMN IF EXISTS deletion_reason,
--   DROP COLUMN IF EXISTS deleted_at;
-- -- Chỉ khôi phục khóa ngoại auth.users nếu chưa có hồ sơ ẩn danh nào đã xóa auth.users:
-- -- ALTER TABLE public.profiles
-- --   ADD CONSTRAINT profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;
-- COMMIT;
-- ============================================================================
