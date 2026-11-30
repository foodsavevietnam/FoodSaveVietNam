-- 045: Hạ tầng cho App di động iOS/Android (APP-1 + APP-3 phần dữ liệu). Chạy SAU 044. Chạy lại nhiều lần không lỗi.
--
-- Làm gì:
--  1. Bảng mobile_push_tokens: mỗi thiết bị di động (token FCM/APNs) một dòng, token duy nhất. Thuộc về MỘT người dùng
--     (user_id) hoặc MỘT tình nguyện viên (volunteer_id). KHÔNG đụng bảng push_subscriptions (Web Push) cũ.
--  2. Bảng idempotency_keys: lưu kết quả các lệnh POST có header Idempotency-Key (đặt đơn, khiếu nại, rút tiền)
--     trong 24 giờ, để app bấm lại / mạng 4G gửi lại không tạo bản ghi trùng.
--  Cả hai bảng bật RLS và KHÔNG tạo policy: trình duyệt/app không đọc trực tiếp được, chỉ Backend (service role).
-- Quay lại (nếu cần): `drop table if exists public.mobile_push_tokens;` `drop table if exists public.idempotency_keys;`
-- Không đổi dữ liệu hiện có.

BEGIN;

SET LOCAL lock_timeout = '5s';

create table if not exists public.mobile_push_tokens (
  id uuid primary key default gen_random_uuid(),
  token text not null unique check (char_length(token) between 16 and 4096),
  platform text not null check (platform in ('ios', 'android')),
  provider text not null check (provider in ('fcm', 'apns')),
  device_id text check (device_id is null or char_length(device_id) <= 200),
  user_id uuid references public.profiles(id) on delete cascade,
  volunteer_id uuid references public.volunteers(id) on delete cascade,
  role text not null check (role in ('customer', 'volunteer', 'partner', 'admin', 'charity')),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  locale text check (locale is null or char_length(locale) <= 20),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint mobile_push_owner_one check ((user_id is not null) <> (volunteer_id is not null))
);
create index if not exists mobile_push_user_idx on public.mobile_push_tokens(user_id);
create index if not exists mobile_push_volunteer_idx on public.mobile_push_tokens(volunteer_id);

alter table public.mobile_push_tokens enable row level security;
revoke all on table public.mobile_push_tokens from anon, authenticated;

create table if not exists public.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  scope text not null check (char_length(scope) between 1 and 100),
  idem_key text not null check (char_length(idem_key) between 8 and 255),
  request_hash text not null check (char_length(request_hash) = 64),
  status text not null default 'processing' check (status in ('processing', 'completed')),
  response_status integer,
  response_body jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint idempotency_keys_owner_scope_key unique (owner_id, scope, idem_key)
);
create index if not exists idempotency_keys_expires_idx on public.idempotency_keys(expires_at);

alter table public.idempotency_keys enable row level security;
revoke all on table public.idempotency_keys from anon, authenticated;

COMMIT;
