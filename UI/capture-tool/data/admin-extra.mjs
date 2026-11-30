// Dữ liệu riêng cho cổng quản trị (/admin/): dựng đúng shape của demo/fixtures nhưng lấy từ universe.
// api(path, method, body) trả `data` cho lib.openPage (path đã bỏ /api/v1, còn query).
import {
  NOW, iso, ago, later, T, STORES, storeById, PENDING_STORES, PRODUCTS, BUYER, BUYERS, ORDERS, MESSAGES,
  COMPLAINTS, CHARITIES, PENDING_CHARITIES, VOLUNTEERS, DONATIONS, NEEDS, WALLETS, WITHDRAWALS, IMPACT, ADMIN, ADMIN2,
} from './universe.mjs';

const { MIN, HOUR, DAY } = T;
// Ảnh qua https (màn admin chỉ nhận https://); lib.mjs phục vụ mọi đường dẫn /__assets/ từ thư mục assets.
export const himg = (name) => `https://anh.mio.vn/__assets/food/${name}.jpg`;
const clone = (v) => structuredClone(v);
const charityById = Object.fromEntries(CHARITIES.map((c) => [c.id, c]));
const volById = Object.fromEntries(VOLUNTEERS.map((v) => [v.id, v]));
const buyerById = Object.fromEntries(BUYERS.map((b) => [b.id, b]));
const storeAddr = (s) => `${s.address}, ${s.district}`;

// ---------- Hôm nay ----------
const LOCKED_IDX = BUYERS.map((b, i) => (b.red_banned ? i : -1)).filter((i) => i >= 0);
export const WORK = {
  verification_pending: PENDING_STORES.length + PENDING_CHARITIES.length,
  complaints_waiting_admin: 2,
  withdrawals_requested: 2,
  payout_accounts_pending: 2,
  withdrawals_pending: 3,
  fraud_open: 5,
  customers_locked: LOCKED_IDX.length,
  orders_today: { new: 46, completed: 31, no_show: 2 },
  donations_open: 1,
  tracking_active: 6,
  ledger_unbalanced: 0,
  automation_failed: 1,
  marketing_queue: 0,
};

// ---------- Tiền ----------
const external = -(WALLETS.escrow + WALLETS.platform_revenue + WALLETS.charity_pool + WALLETS.stores_total);
const RECONCILE = { total_balance: 0, mismatched_wallets: 0, entry_count: 18426, ok: true };
const FINANCE = {
  wallets: { external, escrow: WALLETS.escrow, platform_revenue: WALLETS.platform_revenue, charity_pool: WALLETS.charity_pool },
  store_wallets_total: WALLETS.stores_total,
  refunded_total: 2135000, forfeited_total: 384000, released_total: 61240000,
  pending_withdrawals_count: 2, pending_withdrawals_total: 6350000, withdrawn_total: 12600000, accounts_pending: 2,
  reconcile: RECONCILE,
};
const W = (name) => `Ví ${name}`;
const LEDGER_ITEMS = [
  ['charge', 'MIO-24822', 'Bên ngoài (khách / ngân hàng)', 'Giữ chờ (escrow)', 75000, null, 2],
  ['charge', 'MIO-24821', 'Bên ngoài (khách / ngân hàng)', 'Giữ chờ (escrow)', 58000, null, 4],
  ['charge', 'MIO-24820', 'Bên ngoài (khách / ngân hàng)', 'Giữ chờ (escrow)', 160000, null, 7],
  ['charge', 'MIO-24819', 'Bên ngoài (khách / ngân hàng)', 'Giữ chờ (escrow)', 184000, null, 15],
  ['charge', 'MIO-24816', 'Bên ngoài (khách / ngân hàng)', 'Giữ chờ (escrow)', 74000, null, 18],
  ['release', 'MIO-24815', 'Giữ chờ (escrow)', W('Cơm Tấm Phúc Lộc'), 88000, 'completed', 25],
  ['release', 'MIO-24815', 'Giữ chờ (escrow)', 'Doanh thu nền tảng', 2000, 'completed', 25],
  ['release', 'MIO-24814', 'Giữ chờ (escrow)', W('Trái Cây Vườn Quê'), 47000, 'completed', 48],
  ['release', 'MIO-24814', 'Giữ chờ (escrow)', 'Quỹ từ thiện', 2000, 'completed', 48],
  ['release', 'MIO-24812', 'Giữ chờ (escrow)', W('Tiệm Bánh Mộc Miên'), 46000, 'completed', 90],
  ['refund', 'MIO-24801', 'Giữ chờ (escrow)', 'Bên ngoài (khách / ngân hàng)', 30000, 'complaint_partial', 160],
  ['refund', 'MIO-24810', 'Giữ chờ (escrow)', 'Bên ngoài (khách / ngân hàng)', 99000, 'late_payment', 200],
  ['release', 'MIO-24806', 'Giữ chờ (escrow)', W('Tiệm Bánh Mộc Miên'), 64000, 'no_show', 250],
  ['withdraw', null, W('Bếp Nhà Sen'), 'Bên ngoài (khách / ngân hàng)', 3150000, null, 3 * 24 * 60],
  ['release', 'MIO-24808', 'Giữ chờ (escrow)', W('Sushi Hoa Anh Đào'), 102000, 'completed', 3 * 24 * 60 + 40],
].map(([type, order_number, from, to, amount, reason, minAgo], i) => ({
  id: `e2000001-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, type, order_number, from, to, amount, reason, created_at: ago(minAgo * MIN),
}));

// ---------- Nhãn / hàng đang bán ----------
const LABELS = (() => {
  const counts = { green: 0, yellow: 0, red: 0 };
  PRODUCTS.forEach((p) => { counts[p.label] += 1; });
  const lots = PRODUCTS.map((p, i) => ({
    id: p.id, name: p.name, store_name: storeById[p.store_id].name, label: p.label, stock_quantity: p.stock_quantity,
    expires_at: p.expires_at, effective_deadline_at: p.label === 'red' ? new Date(new Date(p.expires_at).getTime() - 30 * MIN).toISOString() : null,
    price_cents: p.price_cents, original_price_cents: p.original_price_cents,
    label_changed_at: p.label === 'green' ? null : ago((15 + i * 11) * MIN),
  }));
  return { counts, total: PRODUCTS.length, lots };
})();

// ---------- ESG ----------
const sums = (m, money) => ({ food_saved_kg: m.food_saved_kg, co2_avoided_kg: m.co2_avoided_kg, water_saved_liters: m.food_saved_kg * 150, meals_equivalent: m.meals_equivalent, money_saved_cents: money });
const MONTHS = IMPACT.monthly;
function esgFor(month) {
  // Tháng hiện tại = T11 (phần tử cuối); lùi tháng thì lấy phần tử tương ứng.
  const cur = new Date(NOW);
  const [y, m] = month.split('-').map(Number);
  const back = (cur.getFullYear() - y) * 12 + (cur.getMonth() + 1 - m);
  const idx = MONTHS.length - 1 - back;
  const it = MONTHS[Math.max(0, Math.min(MONTHS.length - 1, idx))];
  const prev = MONTHS[Math.max(0, idx - 1)];
  const k = it.food_saved_kg / 1291;
  const top = [
    ['st-xanhla', 286.4], ['st-mocmien', 241.8], ['st-nhasen', 198.2], ['st-phucloc', 164.5], ['st-vuonque', 142.9], ['st-sakura', 97.3], ['st-anphu', 88.6], ['st-ngocgia', 71.3],
  ].map(([id, kg]) => ({ store_id: id, store_name: storeById[id].name, food_saved_kg: Math.round(kg * k * 10) / 10, meals_equivalent: Math.round(kg * k * 2) }));
  return {
    month, from: iso(-20 * DAY), to: iso(8 * DAY),
    total: sums(it, Math.round(it.food_saved_kg * 51000)), previous: sums(prev, Math.round(prev.food_saved_kg * 51000)),
    by_source: { order: sums({ ...it, food_saved_kg: Math.round(it.food_saved_kg * 0.72) }, 0), donation: sums({ ...it, food_saved_kg: Math.round(it.food_saved_kg * 0.28) }, 0), manual_adjustment: sums({ food_saved_kg: 0, co2_avoided_kg: 0, meals_equivalent: 0 }, 0) },
    top_stores: top, orders_completed: Math.round(it.meals_equivalent * 0.29), donations_delivered: Math.round(it.food_saved_kg / 22),
    has_data: true,
    note: 'Quy đổi theo hệ số của MIO: 1 kg thực phẩm ≈ 2 suất ăn, 2,5 kg CO₂ tránh phát thải và 150 lít nước.',
  };
}

// ---------- Tác vụ tự động ----------
const run = (id, job, ok, startedAt, error = null) => ({ id, job, trigger: 'schedule', started_at: startedAt, finished_at: startedAt, ok, summary: { processed: 4 }, error });
const AUTOMATION = (() => {
  const labelRun = run('r-1', 'label-automation', true, ago(3 * MIN));
  const orderRun = run('r-2', 'order-automation', true, ago(3 * MIN));
  const pushRun = run('r-4', 'push-reminders', true, ago(3 * MIN));
  const failRun = run('r-3', 'complaint-escalation', false, ago(52 * MIN), 'Hết thời gian chờ cơ sở dữ liệu (lần chạy kế tiếp sẽ thử lại)');
  return [
    { job: 'label-automation', name: 'Đổi nhãn / giá / chia hàng đỏ', schedule: 'mỗi 5 phút', last_run: labelRun, last_failure: null, runs_7d: 2016, failures_7d: 0, recent: [labelRun] },
    { job: 'order-automation', name: 'Đơn hàng: quá hạn thanh toán, vắng mặt, nhắc lấy hàng', schedule: 'mỗi 5 phút', last_run: orderRun, last_failure: null, runs_7d: 2016, failures_7d: 0, recent: [orderRun] },
    { job: 'complaint-escalation', name: 'Khiếu nại: tự chuyển Admin sau 12 giờ, hoàn tất hoàn tiền dang dở', schedule: 'chạy cùng tác vụ đơn hàng (5 phút)', last_run: failRun, last_failure: { started_at: failRun.started_at, error: failRun.error }, runs_7d: 2016, failures_7d: 1, recent: [failRun] },
    { job: 'push-reminders', name: 'Thông báo đẩy: nhắc nhiệm vụ tình nguyện viên', schedule: 'chạy cùng tác vụ đơn hàng (5 phút)', last_run: pushRun, last_failure: null, runs_7d: 2016, failures_7d: 0, recent: [pushRun] },
  ];
})();

const POLICY = {
  stored: true, updated_at: ago(3 * DAY), updated_by: ADMIN.full_name,
  labels: {
    green: { payMinutes: 10, pickupMinutes: 120, cancelFreeBeforePickupMinutes: 30, finalReminderMinutes: 15 },
    yellow: { payMinutes: 10, pickupMinutes: 90, cancelFreeBeforePickupMinutes: 20, finalReminderMinutes: 15 },
    red: { payMinutes: 5, pickupMinutes: 60, cancelFreeBeforePickupMinutes: 15, finalReminderMinutes: 10 },
  },
  grace_cancel_minutes: 3, min_pickup_window_minutes: 15, platform_fee: 2000, no_show_ban_count: 3, no_show_window_days: 30, red_ban_days: 7,
  reputation: { initialScore: 100, maxScore: 100, pickupSuccessDelta: 5, noShowDelta: -15, lateCancelDelta: -5, falseComplaintDelta: -10, trustedThreshold: 85, blockedBelow: 40 },
  time_scale: 1,
};

// ---------- Khiếu nại ----------
const REASON = { quality: 'spoiled_expired', missing_item: 'missing_items', wrong_item: 'wrong_item' };
const EXTRA_COMPLAINTS = [
  { id: 'kn-028', code: 'KN-028', order_id: 'o-24813', order_number: 'MIO-24813', store_id: 'st-ngocgia', customer: BUYERS[12].full_name, customer_id: BUYERS[12].id,
    reason_code: 'quality', issue: 'Kem trên cupcake bị chảy, hộp móp một góc.', image_urls: [asset2('cupcake')], status: 'open', store_response: null,
    response_due_at: later(7 * HOUR + 20 * MIN), refund_cents: 0, total_cents: 69000, created_at: ago(5 * HOUR) },
  { id: 'kn-026', code: 'KN-026', order_id: 'o-24804', order_number: 'MIO-24804', store_id: 'st-phucloc', customer: BUYERS[18].full_name, customer_id: BUYERS[18].id,
    reason_code: 'missing_item', issue: 'Thiếu 1 phần mì xào trong đơn 2 phần.', image_urls: [asset2('mi-xao')], status: 'resolved', decision: 'refund_full', refund_cents: 76000,
    store_response: 'Tiệm xác nhận quên bỏ món, đồng ý hoàn đủ.', total_cents: 76000, created_at: ago(2 * DAY) },
];
function asset2(n) { return himg(n); }
const CHAT_031 = [
  { id: 'c1', sender_role: 'customer', body: 'Shop ơi, 2 hộp sữa tươi mình nhận hôm kia bị chua, hộp còn hơi phồng nữa.', created_at: ago(21 * HOUR) },
  { id: 'c2', sender_role: 'partner', body: 'Dạ siêu thị xin lỗi chị, cho em xin ảnh hộp sữa và mã lô in trên nắp ạ.', created_at: ago(20.8 * HOUR) },
  { id: 'c3', sender_role: 'customer', body: 'Mình gửi ảnh trong khiếu nại rồi nha, lô in ngày 20/11.', created_at: ago(20.5 * HOUR) },
  { id: 'c4', sender_role: 'system', body: 'Khiếu nại KN-031 đã được tạo kèm 2 ảnh.', created_at: ago(20 * HOUR) },
  { id: 'c5', sender_role: 'partner', body: 'Tủ mát quầy sữa bị ngắt điện 3 tiếng tối 20/11. Siêu thị đề nghị hoàn phần sữa cho chị.', created_at: ago(9 * HOUR) },
];
const COMPLAINT_ROWS = [...COMPLAINTS, ...EXTRA_COMPLAINTS].map((c) => {
  const prio = c.code === 'KN-031' ? 'high' : c.status === 'in_review' ? 'medium' : c.status === 'open' ? 'medium' : 'low';
  const responded = c.store_response && c.status !== 'open';
  const accept = c.code === 'KN-031' || /đồng ý/i.test(c.store_response || '');
  return {
    id: c.code.slice(3), // màn hiện mã = "KN-" + 6 ký tự đầu của id
    order_id: c.order_id, order_number: c.order_number, order_total: c.total_cents,
    customer_name: c.customer, store_name: storeById[c.store_id].name,
    status: c.status, priority: prio, reason_code: REASON[c.reason_code] || 'other', issue: c.issue,
    image_urls: (c.image_urls || []).map((u) => himg(u.split('/').pop().replace('.jpg', ''))),
    store_response: c.store_response || null, store_response_action: responded ? (accept ? 'accept' : 'dispute') : null, store_response_images: [],
    store_responded_at: responded ? ago(9 * HOUR) : null, response_due_at: c.status === 'open' ? c.response_due_at : null,
    escalated_at: c.status === 'in_review' ? ago(8 * HOUR) : null,
    decision: c.decision || null, refund_cents: c.refund_cents || null, is_false_claim: false,
    admin_note: c.status === 'resolved' ? `Đã hoàn ${(c.refund_cents || 0).toLocaleString('vi-VN')}đ cho khách. Cảm ơn cửa hàng đã hợp tác.` : c.status === 'rejected' ? 'Khách đến trễ 50 phút so với giờ hẹn nên món nguội là hợp lý.' : null,
    resolution: null, created_at: c.created_at,
  };
});

// ---------- Duyệt hồ sơ ----------
const VERIFY = {
  stores: PENDING_STORES.map((s) => ({ id: s.id, kind: 'store', name: s.name, address: `${s.address}, ${s.district}`, district: s.district, owner_id: 'u-' + s.id, owner_name: s.owner, phone: s.phone, created_at: s.created_at })),
  charities: PENDING_CHARITIES.map((c) => ({ id: c.id, kind: 'charity', name: c.name, address: c.address, district: 'Quận 12', phone: c.phone, email: c.email, beneficiaries_count: 75, created_at: c.created_at })),
  history: [
    ['ad-trang', 'verification.approve', 'store', 'st-ngocgia', 'Bánh Ngọt Ngọc Gia', null, 18 * DAY],
    ['ad-khang', 'verification.approve', 'store', 'st-sakura', 'Sushi Hoa Anh Đào', null, 21 * DAY],
    ['ad-trang', 'verification.reject', 'store', 'st-r1', 'Quán Ăn Vặt Cô Ba', 'Ảnh mặt tiền không khớp địa chỉ đăng ký', 24 * DAY],
    ['ad-khang', 'verification.approve', 'store', 'st-anphu', 'Mini-mart 24h An Phú', null, 33 * DAY],
    ['ad-trang', 'verification.reject', 'charity', 'ch-r1', 'Nhóm Thiện Nguyện Phố Xanh', 'Thiếu giấy xác nhận của địa phương', 36 * DAY],
    ['ad-trang', 'verification.approve', 'store', 'st-phucloc', 'Cơm Tấm Phúc Lộc', null, 40 * DAY],
  ].map(([actor, action, type, target, name, reason, at], i) => ({ id: 'h-' + i, actor_name: actor === 'ad-trang' ? ADMIN.full_name : ADMIN2.full_name, action, target_type: type, target_id: target, detail: { name, reason }, created_at: ago(at - (i * 3 + 2) * HOUR - i * 17 * MIN) })),
};
const ACCOUNTS = [
  { id: 'pa-1', store_id: 'st-ngocgia', store_name: 'Bánh Ngọt Ngọc Gia', bank_name: 'ACB', account_holder_name: 'TRAN QUOC TOAN', account_last4: '2208', status: 'pending_verification', warning: 'name_mismatch', registered_name: 'MAI THUY LINH', created_at: ago(6 * HOUR) },
  { id: 'pa-2', store_id: 'st-vuonque', store_name: 'Trái Cây Vườn Quê', bank_name: 'Sacombank', account_holder_name: 'NGUYEN VAN TAI', account_last4: '6613', status: 'pending_verification', warning: null, registered_name: 'NGUYEN VAN TAI', created_at: ago(14 * HOUR) },
];

// ---------- Rút tiền ----------
const WDS = [
  ...WITHDRAWALS,
  { id: 'wd-7', store_id: 'st-vuonque', amount_cents: 2150000, status: 'requested', bank_name: 'Sacombank', account_last4: '0917', account_holder: 'NGUYEN VAN TAI', created_at: ago(7 * HOUR) },
  { id: 'wd-8', store_id: 'st-ngocgia', amount_cents: 1850000, status: 'approved', bank_name: 'ACB', account_last4: '1580', account_holder: 'MAI THUY LINH', created_at: ago(26 * HOUR) },
].map((w) => ({
  id: w.id, store_id: w.store_id, stores: { name: storeById[w.store_id].name }, status: w.status, amount_cents: w.amount_cents, bank_name: w.bank_name, account_last4: w.account_last4,
  requested_at: w.created_at, failure_reason: w.status === 'failed' ? w.reason : null, admin_note: w.status === 'rejected' ? w.reason : null, bank_txn_ref: w.txn || null,
}));
const REVEAL = {
  'wd-2': { bank_name: 'Vietcombank', account_holder_name: 'VO THANH LONG', account_number: '0071 0018 4321' },
  'wd-3': { bank_name: 'ACB', account_holder_name: 'HO GIA BAO', account_number: '2163 8819 087' },
  'wd-8': { bank_name: 'ACB', account_holder_name: 'MAI THUY LINH', account_number: '2190 4471 580' },
};

// ---------- Cảnh báo gian lận ----------
const B = (i) => BUYERS[i];
const ALERTS = {
  alerts: [
    { key: `high_cancel_rate:${B(4).id}`, type: 'high_cancel_rate', severity: 'high', subject_type: 'customer', subject_id: B(4).id, subject_name: B(4).full_name, description: '5/6 đơn trong 30 ngày bị hủy hoặc vắng mặt (83%)', metrics: {}, status: 'open', handled_at: null, note: null },
    { key: `repeat_no_show:${B(5).id}`, type: 'repeat_no_show', severity: 'high', subject_type: 'customer', subject_id: B(5).id, subject_name: B(5).full_name, description: 'Vắng mặt 3 lần trong 60 ngày (gần nhất: đơn MIO-24806 ở Tiệm Bánh Mộc Miên)', metrics: {}, status: 'open', handled_at: null, note: null },
    { key: `repeat_no_show:${B(16).id}`, type: 'repeat_no_show', severity: 'medium', subject_type: 'customer', subject_id: B(16).id, subject_name: B(16).full_name, description: 'Vắng mặt 2 lần trong 60 ngày (gần nhất: đơn MIO-24807 ở Bếp Nhà Sen)', metrics: {}, status: 'open', handled_at: null, note: null },
    { key: 'shared_ip:113.161.72.45', type: 'shared_ip', severity: 'medium', subject_type: 'ip', subject_id: '113.161.72.45', subject_name: '113.161.72.45', description: '5 tài khoản đăng nhập từ cùng một địa chỉ IP trong 7 ngày (có thể chỉ là wifi dùng chung)', metrics: {}, status: 'open', handled_at: null, note: null },
    { key: 'long_pending_payment:o-24822', type: 'long_pending_payment', severity: 'low', subject_type: 'order', subject_id: 'o-24822', subject_name: '#MIO-24822', description: 'Đơn #MIO-24822 ở Siêu thị Xanh Lá Q.7 chờ thanh toán hơn 30 phút (đã quá hạn nhưng chưa bị hủy)', metrics: {}, status: 'open', handled_at: null, note: null },
    { key: `high_cancel_rate:${B(13).id}`, type: 'high_cancel_rate', severity: 'medium', subject_type: 'customer', subject_id: B(13).id, subject_name: B(13).full_name, description: '3/5 đơn trong 30 ngày bị hủy hoặc vắng mặt (60%)', metrics: {}, status: 'handled', handled_at: ago(26 * HOUR), note: 'Đã gọi nhắc khách' },
    { key: 'shared_ip:171.244.10.8', type: 'shared_ip', severity: 'low', subject_type: 'ip', subject_id: '171.244.10.8', subject_name: '171.244.10.8', description: '3 tài khoản đăng nhập từ cùng một địa chỉ IP trong 7 ngày (có thể chỉ là wifi dùng chung)', metrics: {}, status: 'dismissed', handled_at: ago(2 * DAY), note: 'Wifi ký túc xá' },
  ],
  not_detected: [
    'Thiết bị dùng chung / vân tay thiết bị: hệ thống chưa thu thập nên không phát hiện được.',
    'Địa chỉ IP chỉ là tín hiệu yếu (wifi công cộng, mạng nhà dùng chung có thể trùng).',
  ],
};

// ---------- Khuyến mãi ----------
const vbase = { description: '', percent_off: null, fixed_discount_cents: null, min_order_cents: 0, max_redemptions: null, redemption_count: 0, is_active: true, created_at: ago(40 * DAY) };
const VOUCHERS = [
  { ...vbase, id: 'v-1', store_id: null, store_name: 'Toàn sàn', code: 'XANHMOINGAY', name: 'Xanh mỗi ngày giảm 8.000đ', fixed_discount_cents: 8000, min_order_cents: 50000, max_redemptions: 1000, redemption_count: 418, starts_at: ago(25 * DAY), expires_at: later(35 * DAY), state: 'live' },
  { ...vbase, id: 'v-2', store_id: null, store_name: 'Toàn sàn', code: 'GIOVANG10', name: 'Giờ vàng 18h–20h giảm 10%', percent_off: 10, min_order_cents: 60000, max_redemptions: 500, redemption_count: 237, starts_at: ago(18 * DAY), expires_at: later(42 * DAY), state: 'live' },
  { ...vbase, id: 'v-3', store_id: 'st-mocmien', store_name: 'Tiệm Bánh Mộc Miên', code: 'MOCMIEN15', name: 'Bánh chiều giảm 15%', percent_off: 15, redemption_count: 64, starts_at: ago(9 * DAY), expires_at: later(21 * DAY), state: 'live' },
  { ...vbase, id: 'v-4', store_id: null, store_name: 'Toàn sàn', code: 'BANMOI20K', name: 'Bạn mới giảm 20.000đ', fixed_discount_cents: 20000, min_order_cents: 80000, redemption_count: 156, starts_at: ago(30 * DAY), expires_at: later(60 * DAY), state: 'live' },
  { ...vbase, id: 'v-5', store_id: null, store_name: 'Toàn sàn', code: 'CUOITUAN30', name: 'Cuối tuần giảm 30%', percent_off: 30, max_redemptions: 200, redemption_count: 200, starts_at: ago(12 * DAY), expires_at: later(16 * DAY), state: 'used_up' },
  { ...vbase, id: 'v-6', store_id: null, store_name: 'Toàn sàn', code: 'NOEL2026', name: 'Giáng sinh xanh giảm 25.000đ', fixed_discount_cents: 25000, min_order_cents: 100000, max_redemptions: 800, starts_at: later(28 * DAY), expires_at: later(40 * DAY), state: 'scheduled' },
  { ...vbase, id: 'v-7', store_id: 'st-nhasen', store_name: 'Bếp Nhà Sen', code: 'NHASEN5', name: 'Cơm chay giảm 5%', percent_off: 5, redemption_count: 21, is_active: false, starts_at: ago(15 * DAY), expires_at: later(45 * DAY), state: 'off' },
  { ...vbase, id: 'v-8', store_id: null, store_name: 'Toàn sàn', code: 'TRUNGTHU', name: 'Trung thu đoàn viên giảm 12%', percent_off: 12, max_redemptions: 300, redemption_count: 287, starts_at: ago(70 * DAY), expires_at: ago(50 * DAY), state: 'expired' },
];

// ---------- Người mua ----------
const USERS = {
  counts: { customers: BUYERS.length, partners: STORES.length + PENDING_STORES.length, charities: CHARITIES.length + PENDING_CHARITIES.length, volunteers: VOLUNTEERS.length, admins: 2, stores: STORES.length },
  buyers: BUYERS.map((b, i) => ({
    id: b.id, full_name: b.full_name, email: b.email, phone: b.phone, status: b.status, provider: b.provider, points: b.points, rank: b.red_banned ? 'Chặn' : b.rank,
    red_ban_until: b.red_banned ? later((2 + (i % 4)) * DAY + 5 * HOUR) : null,
    created_at: i >= BUYERS.length - 3 ? ago((2 + (BUYERS.length - 1 - i) * 2) * DAY) : b.created_at,
    last_sign_in_at: b.last_sign_in_at, orders_total: b.orders_total, orders_completed: b.orders_completed, orders_cancelled: b.orders_cancelled,
  })),
};

// ---------- Cửa hàng ----------
const catalogStore = (s) => ({
  id: s.id, owner_id: 'u-' + s.id, name: s.name, slug: s.slug, emoji: s.emoji, address: storeAddr(s), city: s.city, district: s.district, rating: s.rating,
  is_verified: true, is_open: true, opening_hours: s.opening_hours, status: 'active', service_tier: 'standard', created_at: ago(s.joined * DAY),
});
const PENDING_PARTNERS = PENDING_STORES.map((s) => ({
  userId: 'u-' + s.id, profile: { id: 'u-' + s.id, full_name: s.owner, phone: s.phone.replace(/\s/g, ''), status: 'pending' },
  store: { id: s.id, owner_id: 'u-' + s.id, name: s.name, address: `${s.address}, ${s.district}`, district: s.district, city: 'TP. Hồ Chí Minh', status: 'pending', is_verified: false, is_open: false, rating: null, created_at: s.created_at },
}));
const TRUST = { 'st-mocmien': 97, 'st-xanhla': 88, 'st-nhasen': 95, 'st-vuonque': 92, 'st-phucloc': 90, 'st-anphu': 86, 'st-sakura': 93, 'st-ngocgia': 96 };

// ---------- Đơn hàng ----------
const SETTLE = (o) => (o.status === 'completed' || o.status === 'no_show' ? 'released' : o.payment_status === 'refunded' ? 'refunded' : o.payment_status === 'paid' ? 'held' : null);
const CANCEL_CODE = { 'o-24610': 'customer_free_cancel', 'o-24810': 'payment_timeout' };
const PAYM = ['momo', 'zalopay', 'vnpay', 'momo', 'vietqr', 'card'];
const orderRow = (o, i) => ({
  id: o.id, order_number: o.order_number, status: o.status, payment_status: o.payment_status === 'unpaid' ? 'pending' : o.payment_status,
  payment_method: o.id === 'o-24816' ? 'momo' : PAYM[i % PAYM.length], subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents, platform_fee_cents: 0,
  donation_cents: o.id === 'o-24816' ? 2000 : i % 4 === 1 ? 1000 : 0, total_cents: o.total_cents + (o.id === 'o-24816' ? 2000 : i % 4 === 1 ? 1000 : 0),
  policy_label: o.policy_label, pickup_deadline: o.pickup_deadline, created_at: o.created_at, paid_at: o.paid_at, completed_at: o.completed_at,
  no_show_at: o.status === 'no_show' ? o.pickup_deadline : null, cancelled_at: o.status === 'cancelled' ? new Date(new Date(o.created_at).getTime() + 20 * MIN).toISOString() : null,
  cancel_reason: CANCEL_CODE[o.id] || null, cancelled_by: o.cancelled_by, settlement_status: SETTLE(o),
  stores: { id: o.store_id, name: storeById[o.store_id].name },
  customer: { full_name: o.customer_name, phone: String(o.customer_phone || '').replace(/\s/g, '') },
  order_items: o.order_items.map((it, k) => ({ id: `${o.id}-i${k}`, product_name: it.product_name, quantity: it.quantity, unit_price_cents: it.unit_price_cents })),
});
const ORDER_ROWS = ORDERS.map(orderRow).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
const CHATS = {
  'o-24816': MESSAGES['o-24816'].map((m) => ({ ...m, sender_role: m.sender_role === 'store' ? 'partner' : m.sender_role })),
  'o-24770': CHAT_031,
  'o-24808': [
    { id: 'x1', sender_role: 'customer', body: 'Mình đặt mì Ý sốt cà chua mà nhận sốt kem ạ.', created_at: ago(9.5 * HOUR) },
    { id: 'x2', sender_role: 'partner', body: 'Bếp nhầm món, tiệm xin lỗi bạn. Tiệm đồng ý hoàn 50% nha.', created_at: ago(8.5 * HOUR) },
  ],
};

// ---------- Lô tặng ----------
const VOL = (id) => { const v = volById[id]; return v ? { id: v.id, full_name: v.name, phone: v.phone.replace(/\s/g, '') } : null; };
const LOTS = DONATIONS.map((d) => {
  const s = storeById[d.store_id];
  const c = d.charity_id ? charityById[d.charity_id] : null;
  const assignments = d.id === 'dn-2401'
    ? [
      { volunteer_id: 'v-khoa', stage: 'pickup', share: 24, done_at: ago(12 * MIN), volunteers: { ...VOL('v-khoa'), vehicle: volById['v-khoa'].vehicle } },
      { volunteer_id: 'v-ngan', stage: 'distribute', share: 24, done_at: null, volunteers: { ...VOL('v-ngan'), vehicle: volById['v-ngan'].vehicle } },
    ]
    : d.volunteer_id ? [{ volunteer_id: d.volunteer_id, stage: 'pickup', share: d.portions, done_at: d.completed_at, volunteers: { ...VOL(d.volunteer_id), vehicle: volById[d.volunteer_id].vehicle } }] : [];
  return {
    id: d.id, donation_code: d.code, status: d.status, urgency: d.urgency, items: d.items, amount_text: `${d.portions} phần`, quantity: d.portions, weight_kg: d.weight_kg,
    expires_at: later((d.urgency === 'red' ? 4 : 20) * HOUR), pickup_start: d.pickup_start, pickup_end: d.pickup_end, note: d.note || null,
    offer_expires_at: d.status === 'open' ? later(95 * MIN) : null, created_at: d.created_at,
    charity_id: d.charity_id, stores: { id: s.id, name: s.name }, charity_profiles: c ? { id: c.id, name: c.name } : null,
    volunteers: VOL(d.volunteer_id), donation_assignments: assignments,
  };
});
const PHOTOS_2401 = [
  { id: 'ph-1', volunteer_id: 'v-khoa', stage: 'pickup', photo_url: himg('banh-mi-nguyen-cam'), status: 'auto_approved', taken_at: ago(13 * MIN), gps_flag: false, gps_distance_m: 18, is_demo: false, review_note: null, volunteers: { full_name: 'Trần Minh Khoa' } },
  { id: 'ph-2', volunteer_id: 'v-khoa', stage: 'pickup', photo_url: himg('banh-sung-bo'), status: 'auto_approved', taken_at: ago(12 * MIN), gps_flag: false, gps_distance_m: 21, is_demo: false, review_note: null, volunteers: { full_name: 'Trần Minh Khoa' } },
];
function reportFor(lot) {
  const timeline = [{ at: lot.created_at, label: `${lot.stores.name} đăng lô tặng` }];
  if (lot.charity_profiles) timeline.push({ at: new Date(new Date(lot.created_at).getTime() + 14 * MIN).toISOString(), label: `${lot.charity_profiles.name} nhận lô` });
  if (lot.id === 'dn-2401') {
    timeline.push({ at: ago(70 * MIN), label: 'TNV Trần Minh Khoa nhận nhiệm vụ lấy hàng' });
    timeline.push({ at: ago(12 * MIN), label: 'Khoa đã lấy hàng tại quầy, đang chở tới Mái ấm Bình An' });
  }
  return { donation: { id: lot.id, code: lot.donation_code, status: lot.status, items: lot.items, portions: lot.quantity, completed_at: lot.id === 'dn-2401' ? ago(12 * MIN) : null, distribution_done_at: null }, timeline };
}
const NEED_ROWS = NEEDS.map((n) => ({ id: n.id, charity_id: n.charity_id, title: n.title, category_codes: [n.category], quantity: n.portions, needed_by: n.need_by, status: n.status, note: null, matched_donation_ids: n.status === 'matched' ? ['dn-2395'] : ['dn-2401'], created_at: n.created_at }));

// ---------- Bản đồ ----------
const gmaps = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
const binhAn = charityById['ch-binhan'];
const LIVE = [
  { actor_kind: 'volunteer', actor_id: 'v-khoa', name: 'Trần Minh Khoa', context_kind: 'donation', context_id: 'dn-2401', context_code: 'DN-2401', lat: 10.7921, lng: 106.7262, accuracy_m: 12, updated_at: ago(0.4 * MIN), destination: { lat: binhAn.latitude, lng: binhAn.longitude, label: 'Mái ấm Bình An' }, directions_url: gmaps(binhAn.latitude, binhAn.longitude) },
  { actor_kind: 'volunteer', actor_id: 'v-ngan', name: 'Hồ Thanh Ngân', context_kind: 'donation', context_id: 'dn-2401', context_code: 'DN-2401', lat: 10.7512, lng: 106.7068, accuracy_m: 15, updated_at: ago(1.5 * MIN), destination: { lat: binhAn.latitude, lng: binhAn.longitude, label: 'Mái ấm Bình An' }, directions_url: gmaps(binhAn.latitude, binhAn.longitude) },
  { actor_kind: 'volunteer', actor_id: 'v-mai', name: 'Lê Ngọc Mai', context_kind: 'donation', context_id: 'dn-2402', context_code: 'DN-2402', lat: 10.7445, lng: 106.7121, accuracy_m: 10, updated_at: ago(2 * MIN), destination: { lat: 10.7381, lng: 106.7186, label: 'Siêu thị Xanh Lá Q.7' }, directions_url: gmaps(10.7381, 106.7186) },
  { actor_kind: 'volunteer', actor_id: 'v-dat', name: 'Phan Tiến Đạt', context_kind: 'donation', context_id: 'dn-2402', context_code: 'DN-2402', lat: 10.7682, lng: 106.6951, accuracy_m: 20, updated_at: ago(3 * MIN), destination: { lat: 10.7381, lng: 106.7186, label: 'Siêu thị Xanh Lá Q.7' }, directions_url: gmaps(10.7381, 106.7186) },
  { actor_kind: 'customer', actor_id: BUYER.id, name: BUYER.full_name, context_kind: 'order', context_id: 'o-24816', context_code: 'MIO-24816', lat: 10.8017, lng: 106.7189, accuracy_m: 25, updated_at: ago(1 * MIN), destination: { lat: 10.8452, lng: 106.7797, label: 'Tiệm Bánh Mộc Miên' }, directions_url: null },
  { actor_kind: 'customer', actor_id: BUYERS[3].id, name: BUYERS[3].full_name, context_kind: 'order', context_id: 'o-24818', context_code: 'MIO-24818', lat: 10.8398, lng: 106.7702, accuracy_m: 30, updated_at: ago(4 * MIN), destination: { lat: 10.8452, lng: 106.7797, label: 'Tiệm Bánh Mộc Miên' }, directions_url: null },
];

// ---------- Marketing ----------
const PICK = ['p25', 'p12', 'p01', 'p27', 'p13', 'p07', 'p03', 'p28'];
const MK_ITEMS = PICK.map((id) => {
  const p = PRODUCTS.find((x) => x.id === id);
  const s = storeById[p.store_id];
  const hours = Math.max(0.5, (new Date(p.expires_at) - NOW) / HOUR);
  const dl = new Date(new Date(p.expires_at).getTime() - 30 * MIN);
  return {
    product_id: p.id, name: p.name, emoji: s.emoji, store_name: s.name, label: p.label, food_group: p.food_group,
    discount_percent: Math.round((1 - p.price_cents / p.original_price_cents) * 100), price_vnd: p.price_cents, original_price_vnd: p.original_price_cents,
    deadline_text: dl.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }), hours_left: Math.round(hours * 10) / 10, image_url: himg(p.image),
  };
});
const mkMessage = (items) => [
  `🌿 Tối nay trên MIO có ${MK_ITEMS.length} món nhãn đỏ/vàng đang chờ bạn giải cứu!`, '',
  ...items.map((i) => `${i.label === 'red' ? '🔥' : '⏰'} ${i.name} · ${i.store_name} · giảm ${i.discount_percent}% · chỉ ${i.price_vnd.toLocaleString('vi-VN')}đ · lấy trước ${i.deadline_text}`), '',
  'Mua sớm để không lãng phí, nhận hàng trước giờ hết hạn nhé 💚', '📍 Tự đến cửa hàng nhận, không giao hàng',
].join('\n');
const mix = (items) => ({ red: items.filter((i) => i.label === 'red').length, yellow: items.filter((i) => i.label === 'yellow').length });
const bundleOf = (items) => ({ items, more_count: Math.max(0, MK_ITEMS.length - items.length), message: mkMessage(items), link: 'https://mio.vn', hero_image_url: (items.find((i) => !/sushi/.test(i.image_url)) || {}).image_url || himg('banh-sung-bo'), labels: mix(items) });
const dayOf = (back) => { const d = new Date(NOW - back * DAY); return { date: d.toISOString().slice(0, 10), label: d.toLocaleDateString('vi-VN', { weekday: 'short', timeZone: 'Asia/Ho_Chi_Minh' }) }; };
const MARKETING = {
  central: { id: '104729553318207', name: 'MIO – Giải cứu đồ ăn ngon' },
  integrations: { n8n_configured: true, n8n_central_configured: true, ai_enabled: true, direct_fallback: false },
  mode: 'ai', auto_enabled: true, limits: { per_run: 5, per_day: 12 },
  kpi: { today: 4, success_rate: 92, tried_7d: 26, ok_7d: 24, failed_7d: 2, ai_7d: 19, template_7d: 4, direct_7d: 1, fallback_7d: 3, platforms_7d: { facebook: 24, instagram: 9, tiktok: 0, zalo: 6, buyers: 312 } },
  days: [6, 5, 4, 3, 2, 1, 0].map((back, i) => ({ ...dayOf(back), red: [5, 7, 4, 8, 6, 9, 7][i], yellow: [3, 4, 5, 3, 6, 4, 5][i] })),
  top_stores: [{ name: 'Sushi Hoa Anh Đào', count: 14 }, { name: 'Bếp Nhà Sen', count: 12 }, { name: 'Tiệm Bánh Mộc Miên', count: 11 }],
  queue: MK_ITEMS.map((i, k) => ({ ...i, recently_posted: k === 6 })),
  posts: [
    [22, 'sent', 'ai', 0, 3, null, 'https://www.facebook.com/mio.giaicuu/posts/1047295533182071'],
    [140, 'sent', 'ai', 2, 5, null, 'https://www.facebook.com/mio.giaicuu/posts/1047295533182066'],
    [320, 'posted', 'ai', 1, 4, null, null],
    [610, 'failed', null, 3, 5, 'Fanpage tạm giới hạn đăng bài, hệ thống tự thử lại sau 30 phút', null],
    [1480, 'sent', 'ai', 4, 7, null, 'https://www.facebook.com/mio.giaicuu/posts/1047295533182051'],
    [1700, 'queued', null, 5, 8, null, null],
  ].map(([m, status, tier, a, b, error, url], i) => {
    const items = MK_ITEMS.slice(a, b);
    return { id: `c3000000-0000-4000-8000-00000000000${i + 1}`, created_at: ago(m * MIN), status, tier, content: mkMessage(items), error, external_url: url, items, labels: mix(items) };
  }),
};

// ---------- Nhật ký ----------
const A1 = { actor_id: ADMIN.id, actor_name: ADMIN.full_name };
const A2 = { actor_id: ADMIN2.id, actor_name: ADMIN2.full_name };
const SYS = { actor_id: null, actor_name: null };
const AUDIT = [
  [A1, 'payout_account.reveal', 'withdrawal', 'wd-2', {}, 6],
  [A1, 'withdrawal.approve', 'withdrawal', 'wd-2', {}, 9],
  [SYS, 'automation.run', 'automation', 'label-automation', {}, 12],
  [A2, 'fraud.handled', 'fraud_alert', B(13).full_name, { note: 'Đã gọi nhắc khách' }, 38],
  [A1, 'complaint.refund_partial', 'complaint', 'KN-027', { refund_cents: 30000, note: 'Hoàn phần phô mai bị dập vỏ' }, 55],
  [A1, 'verification.approve', 'store', 'Bánh Ngọt Ngọc Gia', { name: 'Bánh Ngọt Ngọc Gia' }, 80],
  [A2, 'withdrawal.pay', 'withdrawal', 'wd-4', { bank_txn_ref: 'FT26327845510' }, 120],
  [A2, 'customer.unlock', 'customer', B(22).full_name, { note: 'Khách giải trình lý do vắng mặt hợp lệ' }, 150],
  [A1, 'voucher.create', 'voucher', 'v-6', { code: 'NOEL2026' }, 190],
  [A1, 'complaint.reject', 'complaint', 'KN-025', { note: 'Khách đến trễ 50 phút so với giờ hẹn' }, 230],
  [SYS, 'automation.run', 'automation', 'order-automation', {}, 260],
  [A2, 'withdrawal.fail', 'withdrawal', 'wd-5', { note: 'Ngân hàng trả về: sai tên chủ tài khoản' }, 300],
  [A1, 'payout_account.verify', 'payout_account', 'Cơm Tấm Phúc Lộc', { note: 'Tên khớp giấy phép kinh doanh' }, 360],
  [A1, 'policy.update', 'order_policy', 'order-policy', { before: 'Nhãn đỏ: lấy hàng 45 phút', after: 'Nhãn đỏ: lấy hàng 60 phút' }, 3 * 24 * 60],
  [A2, 'withdrawal.reject', 'withdrawal', 'wd-6', { note: 'Số dư khả dụng chưa đủ sau đối soát' }, 5 * 24 * 60],
  [A2, 'voucher.disable', 'voucher', 'v-7', { code: 'NHASEN5' }, 5 * 24 * 60 + 30],
  [A1, 'complaint.refund_full', 'complaint', 'KN-026', { refund_cents: 76000 }, 2 * 24 * 60],
  [A1, 'fraud.dismissed', 'fraud_alert', 'IP 171.244.10.8', { note: 'Wifi ký túc xá' }, 2 * 24 * 60 + 15],
  [A2, 'verification.approve', 'store', 'Sushi Hoa Anh Đào', { name: 'Sushi Hoa Anh Đào' }, 21 * 24 * 60],
  [A1, 'verification.reject', 'charity', 'Nhóm Thiện Nguyện Phố Xanh', { name: 'Nhóm Thiện Nguyện Phố Xanh', reason: 'Thiếu giấy xác nhận của địa phương' }, 36 * 24 * 60],
  [A1, 'settings.update', 'app_setting', 'marketing.ai_enabled', { before: 'Tắt', after: 'Bật' }, 7 * 24 * 60],
  [A2, 'voucher.enable', 'voucher', 'v-2', { code: 'GIOVANG10' }, 18 * 24 * 60],
].map(([who, action, target_type, target_id, detail, minAgo], i) => ({ id: 'au-' + i, ...who, action, target_type, target_id, detail, created_at: ago((minAgo > 1440 ? minAgo + i * 41 : minAgo) * MIN) }))
  .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

// ---------- Bộ định tuyến ----------
const list = (items, total = items.length, page = 1, limit = 20) => ({ items, pagination: { page, limit, total, has_next_page: total > page * limit } });

export function adminApi(rawPath, method = 'GET', body) {
  const [path, qs = ''] = rawPath.split('?');
  const q = new URLSearchParams(qs);
  if (method === 'GET') {
    switch (path) {
      case '/profile/me': return { id: ADMIN.id, role: 'admin', status: 'active', full_name: ADMIN.full_name, email: ADMIN.email };
      case '/admin/dashboard/work': return clone(WORK);
      case '/admin/finance/summary': return clone(FINANCE);
      case '/admin/labels': return clone(LABELS);
      case '/admin/esg': return esgFor(q.get('month') || '2026-11');
      case '/admin/automation': return clone(AUTOMATION);
      case '/admin/order-policy': return clone(POLICY);
      case '/admin/complaints': return clone(COMPLAINT_ROWS);
      case '/admin/verification': return clone(VERIFY);
      case '/admin/payout-accounts': return clone(ACCOUNTS);
      case '/admin/withdrawals': { const s = q.get('status'); return clone(s ? WDS.filter((w) => w.status === s) : WDS); }
      case '/admin/fraud-alerts': return clone(ALERTS);
      case '/admin/vouchers': return clone(VOUCHERS);
      case '/admin/users': return clone(USERS);
      case '/catalog/stores': return { items: STORES.map(catalogStore), pagination: { page: 1, limit: 100, total: STORES.length, has_next_page: false } };
      case '/admin/pending-partners': return clone(PENDING_PARTNERS);
      case '/admin/live-locations': { const k = q.get('kind'); return clone(k ? LIVE.filter((r) => r.actor_kind === k) : LIVE); }
      case '/admin/ledger': return { total: 18426, items: clone(LEDGER_ITEMS) };
      case '/marketing/admin/overview': return clone(MARKETING);
      case '/matching/needs': return clone(NEED_ROWS);
      case '/health': return { service: 'foodsave-backend', environment: 'production', uptime_seconds: 1209600 + 3 * 3600 + 1240, checked_at: ago(1 * MIN) };
      case '/admin/audit-log': { const lim = Number(q.get('limit')) || 100; return clone(AUDIT.slice(0, lim)); }
      case '/orders': {
        let rows = ORDER_ROWS;
        if (q.get('store_id')) rows = rows.filter((o) => o.stores.id === q.get('store_id'));
        if (q.get('status')) rows = rows.filter((o) => o.status === q.get('status'));
        const limit = Number(q.get('limit')) || 20;
        const total = q.get('store_id') || q.get('status') ? rows.length : 3612;
        return clone(list(rows.slice(0, limit), total, 1, limit));
      }
      case '/donations': {
        let rows = LOTS;
        if (q.get('status')) rows = rows.filter((d) => d.status === q.get('status'));
        return clone(list(rows, rows.length, 1, Number(q.get('limit')) || 20));
      }
      default: break;
    }
    let m;
    if ((m = /^\/orders\/([^/]+)\/messages$/.exec(path))) return { messages: clone(CHATS[m[1]] || []), can_send: false };
    if ((m = /^\/orders\/([^/]+)$/.exec(path))) { const o = ORDER_ROWS.find((x) => x.id === m[1]); if (!o) return undefined; const { customer, ...rest } = clone(o); return rest; }
    if ((m = /^\/seller-reputation\/([^/]+)$/.exec(path))) { const s = storeById[m[1]]; return { seller_id: m[1], trust_score: TRUST[m[1]] ?? 90, rating_avg: s?.rating ?? 4.6, status: 'Active', restricted_until: null, created_at: ago((s?.joined || 30) * DAY), updated_at: ago(2 * HOUR) }; }
    if ((m = /^\/charity\/profiles\/([^/]+)\/volunteers$/.exec(path))) {
      return VOLUNTEERS.filter((v) => v.charity === m[1]).map((v) => ({ id: v.id, full_name: v.name, phone: v.phone.replace(/\s/g, ''), role: 'Tình nguyện viên', duty_role: v.duty, status: v.status, runs: v.runs, kg_collected: String(v.kg) }));
    }
    if ((m = /^\/donations\/([^/]+)\/photos$/.exec(path))) return { items: m[1] === 'dn-2401' ? clone(PHOTOS_2401) : [] };
    if ((m = /^\/donations\/([^/]+)\/report$/.exec(path))) { const lot = LOTS.find((l) => l.id === m[1]); return lot ? reportFor(lot) : undefined; }
    return undefined;
  }
  // Ghi
  let m;
  if ((m = /^\/admin\/withdrawals\/([^/]+)\/reveal-account$/.exec(path))) return clone(REVEAL[m[1]] || REVEAL['wd-2']);
  if (method === 'POST' && path === '/marketing/admin/preview') {
    const ids = Array.isArray(body?.product_ids) ? body.product_ids : [];
    const picked = ids.length ? MK_ITEMS.filter((i) => ids.includes(i.product_id)) : MK_ITEMS.slice(0, 3);
    return bundleOf(picked.length ? picked : MK_ITEMS.slice(0, 3));
  }
  if (method === 'POST' && path === '/admin/finance/reconcile') return { synced_orders: 0, ...RECONCILE };
  return { ok: true };
}
