// Cổng NGƯỜI MUA: app PWA FOODSAVE_APP.html (mobile) + web FOODSAVE_USER.html (desktop).
// Dữ liệu lấy từ universe (Minh Anh, MIO-24816 tại Mộc Miên, KN-031…); phần riêng cho người mua viết ở đây.
import { openPage, shot, asset } from '../lib.mjs';
import { NOW, T, iso, ago, later, STORES, storeById, PRODUCTS, productById, BUYER, ORDERS, MESSAGES, COMPLAINTS, IMPACT } from '../data/universe.mjs';

const { MIN, HOUR, DAY } = T;
const ONLY = (process.env.BUYER_ONLY || '').split(',').filter(Boolean);   // chụp lại một phần: BUYER_ONLY=app,web
const want = (k) => !ONLY.length || ONLY.includes(k);

// Giờ chụp do lib.mjs cố định (CLOCK = 17:45 VN, universe.NOW = CLOCK)
const VN = 7 * 3600e3;
const SHOT_AT = NOW;

// Vị trí của Minh Anh: 24 Nguyễn Hữu Cảnh, Bình Thạnh
const ME = { latitude: 10.7935, longitude: 106.7185, label: '24 Nguyễn Hữu Cảnh, Bình Thạnh' };
const km = (a, b) => {
  const R = 6371, r = (d) => (d * Math.PI) / 180;
  const dLa = r(b.latitude - a.latitude), dLo = r(b.longitude - a.longitude);
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.latitude)) * Math.cos(r(b.latitude)) * Math.sin(dLo / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)) * 10) / 10;
};
const dText = (d) => (d < 1 ? Math.round(d * 1000) + 'm' : String(d).replace('.', ',') + ' km');
const pad2 = (n) => String(n).padStart(2, '0');
const viDT = (ms) => { const d = new Date(ms + VN); return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} ${pad2(d.getUTCDate())}/${pad2(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };

// ---------- cửa hàng / sản phẩm dạng API ----------
const img = (name) => asset(name);
const apiStore = (s) => {
  const d = km(ME, s);
  return {
    id: s.id, name: s.name, slug: s.slug, emoji: s.emoji, logo_url: img(s.img), address: `${s.address}, ${s.district}`, district: s.district, city: s.city,
    latitude: s.latitude, longitude: s.longitude, rating: s.rating, is_verified: true, is_open: true, opening_hours: s.opening_hours, status: 'active',
    distance_km: d, distance_text: dText(d),
  };
};
const API_STORES = STORES.map(apiStore);
const apiStoreById = Object.fromEntries(API_STORES.map((s) => [s.id, s]));

const INGR = {
  p01: 'Bột mì Pháp, bơ lạt, sữa tươi, trứng gà, men nở',
  p02: 'Bột mì nguyên cám, yến mạch, hạt hướng dương, men tự nhiên',
  p04: 'Bánh mì sandwich, ức gà nướng, phô mai cheddar, xà lách',
  p12: 'Gạo lứt, đậu hũ non, rau mầm, sốt mè rang',
  p25: 'Cá hồi Na Uy, gạo Nhật, rong biển, gừng hồng',
};
const apiProduct = (p) => {
  const s = apiStoreById[p.store_id];
  const made = new Date(SHOT_AT - (p.label === 'red' ? 5 : 20) * HOUR);
  return {
    id: p.id, store_id: p.store_id, name: p.name, description: p.description || `${p.name} từ ${s.name}, bảo quản đúng chuẩn, giá cuối ngày.`,
    price_cents: p.price_cents, original_price_cents: p.original_price_cents, stock_quantity: p.stock_quantity, sold_count: p.sold_count, rating: p.rating,
    category: p.category, food_group: p.food_group, label: p.label, expires_at: p.expires_at, effective_deadline_at: p.expires_at,
    image_url: img(p.image), image_urls: [img(p.image)], emoji: s.emoji, is_donation: false,
    estimated_weight_kg: p.estimated_weight_kg, servings_count: p.servings_count, distance_km: s.distance_km, distance_text: s.distance_text,
    metadata: { manufactured_at: viDT(made.getTime()), ingredients: INGR[p.id] || '' },
    created_at: ago(6 * HOUR), stores: s,
  };
};
// Khoảng cách tăng dần (như API sort=nearest), nhãn đỏ ưu tiên trong cùng cửa hàng
const API_PRODUCTS = PRODUCTS.map(apiProduct).sort((a, b) => a.distance_km - b.distance_km || (a.label === 'red' ? -1 : 1));
const apiProductById = Object.fromEntries(API_PRODUCTS.map((p) => [p.id, p]));

// ---------- đơn / chat / khiếu nại của Minh Anh ----------
const hm = (ms) => { const d = new Date(ms + VN); return pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()); };
const win = (o) => { const end = Date.parse(o.pickup_deadline || o.created_at) || Date.parse(o.created_at) + 2 * HOUR; return hm(Math.max(Date.parse(o.created_at), end - 2 * HOUR)) + ' - ' + hm(end); };
const MY_ORDERS = ORDERS.filter((o) => o.customer_id === BUYER.id).map((o) => ({
  ...o, pickup_window: win(o),
  complaint_deadline_at: o.status === 'completed' ? later(18 * HOUR) : null,
  cancel_reason: o.status === 'cancelled' ? 'customer_free_cancel' : null,
  cancel_free_until: o.status === 'confirmed' ? later(65 * MIN) : null,
  updated_at: o.created_at,
}));
// Lịch sử thêm (đơn đã lấy những tuần trước) để tổng khớp universe: 21 đơn hoàn tất
const HIST = [['p13', 1], ['p28', 1], ['p08', 2], ['p33', 1], ['p19', 1], ['p16', 1], ['p26', 1], ['p05', 2], ['p22', 1], ['p14', 1], ['p02', 1], ['p32', 2], ['p29', 1], ['p12', 1], ['p09', 1], ['p20', 1], ['p17', 1], ['p04', 2]];
HIST.forEach(([pid, q], i) => {
  const p = productById[pid], s = storeById[p.store_id], created = ago((7 + i * 3) * DAY + (i % 5) * HOUR);
  MY_ORDERS.push({
    id: 'o-h' + i, order_number: 'MIO-' + (24590 - i * 23), store_id: s.id, customer_id: BUYER.id, customer_name: BUYER.full_name, customer_phone: '0912345678',
    status: 'completed', payment_status: 'paid', payment_method: ['momo', 'zalopay', 'vnpay'][i % 3], subtotal_cents: p.price_cents * q, discount_cents: 0, platform_fee_cents: 0,
    total_cents: p.price_cents * q, voucher_code: null, policy_label: p.label, created_at: created, paid_at: created, completed_at: created, updated_at: created,
    complaint_deadline_at: created, qr_code: null, settlement_status: 'settled', pickup_window: hm(Date.parse(created)) + ' - ' + hm(Date.parse(created) + 2 * HOUR),
    order_items: [{ product_id: pid, product_name: p.name, quantity: q, unit_price_cents: p.price_cents }],
    stores: { id: s.id, name: s.name, emoji: s.emoji, address: s.address + ', ' + s.district },
  });
});
const orderOf = (id) => MY_ORDERS.find((o) => o.id === id);
const KN = COMPLAINTS.find((c) => c.code === 'KN-031');
// APP hiện mã "KN-" + 6 ký tự đầu của id -> id '031' cho ra đúng KN-031
const MY_COMPLAINTS = [{
  id: '031', order_id: KN.order_id, order_number: KN.order_number, customer_name: BUYER.full_name, reason_code: 'spoiled_expired',
  issue: KN.issue, image_urls: KN.image_urls, status: KN.status, store_response: KN.store_response, response_due_at: KN.response_due_at,
  refund_cents: 0, order_total: KN.total_cents, created_at: KN.created_at, product_names: ['Sữa tươi thanh trùng 1L'],
}];
const CHAT = {
  'o-24816': [...MESSAGES['o-24816'],
    { id: 'm5', sender_role: 'store', body: 'Tiệm vừa ra lò mẻ bánh mì nguyên cám, chị cần lấy thêm thì nhắn tiệm giữ nha.', created_at: ago(7 * MIN) },
    { id: 'm6', sender_role: 'customer', body: 'Dạ mình lấy đúng đơn thôi ạ. 17h50 mình tới nha shop.', created_at: ago(5 * MIN) },
    { id: 'm7', sender_role: 'store', body: 'Dạ tiệm đã đóng hộp sẵn ở quầy thu ngân, hẹn chị ạ!', created_at: ago(4 * MIN) }],
  'o-24809': [
    { id: 'n1', sender_role: 'system', body: 'Đơn đã thanh toán. Mã nhận hàng đã sẵn sàng.', created_at: ago(53 * MIN) },
    { id: 'n2', sender_role: 'store', body: 'Bếp đã đóng hộp xong 2 suất cơm salad, chị ghé quầy số 2 nhé.', created_at: ago(20 * MIN) },
  ],
};

const VOUCHERS = [
  { code: 'XANHMOINGAY', name: 'Xanh mỗi ngày', description: 'Giảm 8.000đ cho đơn cứu thực phẩm', percent_off: null, fixed_discount_cents: 8000, min_order_cents: 50000, expires_at: later(9 * DAY) },
  { code: 'BANHCUOINGAY', name: 'Bánh cuối ngày', description: 'Giảm 15% bánh mì, bánh ngọt sau 18h', percent_off: 15, fixed_discount_cents: 0, min_order_cents: 40000, expires_at: later(5 * DAY) },
  { code: 'CUUBUATOI', name: 'Cứu bữa tối', description: 'Giảm 20.000đ cho suất ăn nhãn Đỏ', percent_off: null, fixed_discount_cents: 20000, min_order_cents: 80000, expires_at: later(3 * DAY) },
  { code: 'MIOXANH10', name: 'Thành viên Bạc', description: 'Giảm 10% cho thành viên hạng Bạc', percent_off: 10, fixed_discount_cents: 0, min_order_cents: 60000, expires_at: later(20 * DAY) },
];

const POLICY = {
  labels: {
    green: { pay_minutes: 30, pickup_minutes: 480, cancel_free_before_pickup_minutes: 120 },
    yellow: { pay_minutes: 15, pickup_minutes: 240, cancel_free_before_pickup_minutes: 60 },
    red: { pay_minutes: 10, pickup_minutes: 120, cancel_free_before_pickup_minutes: 30 },
  },
  grace_cancel_minutes: 5, no_show_ban_count: 3, no_show_window_days: 30, red_ban_days: 7,
  complaint: { window_hours_cooked: 2, window_hours_other: 24, store_response_hours: 12 },
  reputation: { initial: 100, pickup_success: 2, no_show: -15, late_cancel: -5, false_complaint: -10, blocked_below: 40 },
};

const NOTIFS = [
  { id: 'nt1', type: 'order-chat', title: 'Tiệm Bánh Mộc Miên vừa nhắn tin', body: 'Dạ được ạ, tiệm giữ bánh ở quầy, chị đưa mã QR là nhận liền nha 🥐', created_at: ago(12 * MIN), read_at: null, related_type: 'order', related_id: 'o-24816' },
  { id: 'nt2', type: 'order-ready', title: 'Đơn #MIO-24809 đã sẵn sàng', body: 'Bếp Nhà Sen đã chuẩn bị xong 2 suất cơm salad đậu hũ. Nhận trước 40 phút nữa.', created_at: ago(20 * MIN), read_at: null, related_type: 'order', related_id: 'o-24809' },
  { id: 'nt3', type: 'order-paid', title: 'Thanh toán thành công #MIO-24816', body: 'Đã nhận 72.000đ qua MoMo. +25 giọt nước cho cây uy tín 💧', created_at: ago(16 * MIN), read_at: ago(15 * MIN), related_type: 'order', related_id: 'o-24816' },
  { id: 'nt4', type: 'label-red', title: 'Sushi cá hồi chuyển nhãn Đỏ', body: 'Sushi Hoa Anh Đào giảm còn 99.000đ (-53%), chỉ còn 4 phần.', created_at: ago(55 * MIN), read_at: null, related_type: 'product', related_id: 'p25' },
  { id: 'nt5', type: 'complaint-update', title: 'Khiếu nại KN-031 có phản hồi', body: 'Siêu thị Xanh Lá Q.7 đã phản hồi, MIO đang xem xét hoàn tiền phần sữa.', created_at: ago(5 * HOUR), read_at: ago(4 * HOUR), related_type: 'order', related_id: 'o-24770' },
  { id: 'nt6', type: 'voucher-new', title: 'Bạn có voucher mới CUUBUATOI', body: 'Giảm 20.000đ cho suất ăn nhãn Đỏ, hạn dùng 3 ngày.', created_at: ago(9 * HOUR), read_at: ago(8 * HOUR), related_type: null, related_id: null },
  { id: 'nt7', type: 'label-yellow', title: 'Món yêu thích đang giảm giá', body: 'Bánh kem dâu tươi 16cm tại Mộc Miên giảm còn 160.000đ.', created_at: ago(26 * HOUR), read_at: ago(25 * HOUR), related_type: 'product', related_id: 'p03' },
];

const B = IMPACT.buyer;
const ECO_ME = {
  scope: 'customer', period: 'all',
  totals: { food_saved_kg: B.food_saved_kg, co2_avoided_kg: B.co2_avoided_kg, water_saved_liters: B.water_saved_liters, meals_equivalent: B.meals_equivalent, money_saved_cents: B.money_saved_cents, completed_orders: B.completed_orders, completed_donations: 0, events_count: 23 },
  monthly_series: [
    { month: '2026-06', label: 'T6', food_saved_kg: 1.2, co2_avoided_kg: 3, meals_equivalent: 2 },
    { month: '2026-07', label: 'T7', food_saved_kg: 2.1, co2_avoided_kg: 5.2, meals_equivalent: 4 },
    { month: '2026-08', label: 'T8', food_saved_kg: 2.6, co2_avoided_kg: 6.5, meals_equivalent: 5 },
    { month: '2026-09', label: 'T9', food_saved_kg: 3.4, co2_avoided_kg: 8.5, meals_equivalent: 7 },
    { month: '2026-10', label: 'T10', food_saved_kg: 4.2, co2_avoided_kg: 10.5, meals_equivalent: 9 },
    { month: '2026-11', label: 'T11', food_saved_kg: 4.9, co2_avoided_kg: 12.3, meals_equivalent: 10 },
  ],
  badges: [
    { id: 'food-5', name: 'Người cứu 5kg', description: 'Cứu 5kg thực phẩm', threshold: 5, progress: 18.4, earned: true },
    { id: 'orders-10', name: '10 đơn xanh', description: 'Hoàn tất 10 đơn', threshold: 10, progress: 21, earned: true },
    { id: 'food-25', name: 'Chiến binh 25kg', description: 'Cứu 25kg thực phẩm', threshold: 25, progress: 18.4, earned: false },
    { id: 'food-100', name: 'Đại sứ 100kg', description: 'Cứu 100kg thực phẩm', threshold: 100, progress: 18.4, earned: false },
  ],
  goal: { target_kg: 6, current_kg: 4.9, percent: 81.7, remaining_kg: 1.1 },
};
const LEADER = [
  ['Trần Quốc Bảo', 31.2], ['Lê Thị Thu Hà', 27.5], ['Nguyễn Minh Anh', 18.4], ['Phạm Gia Huy', 16.9], ['Võ Ngọc Trâm', 14.3], ['Đỗ Minh Tuấn', 11.8],
].map(([n, kg], i) => ({ rank: i + 1, actor_id: n === BUYER.full_name ? BUYER.id : 'cu-' + (i + 1), display_name: n, avatar_url: null, food_saved_kg: kg, co2_avoided_kg: Math.round(kg * 2.5 * 10) / 10, meals_equivalent: Math.round(kg * 2) }));

const PROFILE = {
  id: BUYER.id, role: 'customer', email: BUYER.email, full_name: BUYER.full_name, phone: BUYER.phone, avatar_url: asset(BUYER.avatar),
  points: BUYER.points, rank: BUYER.rank, status: 'active', terms_accepted_at: ago(64 * DAY),
  metadata: { profile_completed_at: ago(64 * DAY), addresses: [{ label: 'Nhà', address: BUYER.address }] },
};
const TRUST = { points: BUYER.points, rank: BUYER.rank, red_ban_until: null, red_banned: false, blocked: false, no_show_count: 0, no_show_limit: 3, window_days: 30 };

// ---------- handler /api/v1/** ----------
function api(p, method) {
  const [path, qs] = p.split('?');
  const q = new URLSearchParams(qs || '');
  let m;
  if (path === '/profile/me') return PROFILE;
  if (path === '/catalog/products') return { items: API_PRODUCTS, pagination: { page: 1, limit: 100, total: API_PRODUCTS.length } };
  if ((m = path.match(/^\/catalog\/products\/([\w-]+)$/))) return apiProductById[m[1]] || { __status: 404 };
  if (path === '/catalog/stores') return { items: [...API_STORES].sort((a, b) => a.distance_km - b.distance_km) };
  if ((m = path.match(/^\/catalog\/stores\/([\w-]+)$/))) return apiStoreById[m[1]] || { __status: 404 };
  if (path === '/catalog/vouchers') { const c = q.get('code'); return c ? VOUCHERS.filter((v) => v.code === c.toUpperCase()) : VOUCHERS; }
  if (path === '/catalog/policy') return POLICY;
  if (path === '/orders' && method === 'GET') return { items: MY_ORDERS };
  if (path === '/orders/chat/unread') return { 'o-24816': 1 };
  if (path === '/orders/complaints/list') return MY_COMPLAINTS;
  if ((m = path.match(/^\/orders\/([\w-]+)\/messages\/read$/))) return {};
  if ((m = path.match(/^\/orders\/([\w-]+)\/messages$/))) return { messages: CHAT[m[1]] || [], can_send: ['o-24816', 'o-24809'].includes(m[1]) };
  if ((m = path.match(/^\/orders\/([\w-]+)$/))) return orderOf(m[1]) || { __status: 404 };
  if (path === '/notifications') return { items: [...NOTIFS].sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  if (/^\/notifications\//.test(path)) return {};
  if (path === '/eco-impact/me') return ECO_ME;
  if (path === '/eco-impact/leaderboard') return LEADER;
  if (path === '/eco-impact/platform') return { scope: 'platform', totals: IMPACT.platform, monthly_series: IMPACT.monthly, badges: [] };
  if (path === '/eco-impact/partner' || path === '/eco-impact/charity') return null;
  if (path === '/customers/me/trust') return TRUST;
  if (path === '/customers/favorites') return { products: [{ product_id: 'p01' }, { product_id: 'p03' }, { product_id: 'p25' }, { product_id: 'p16' }], stores: [{ store_id: 'st-mocmien' }] };
  if (path === '/customers/recent-views') return {};
  if (path === '/push/public-key') return { enabled: false, public_key: null };
  if (/^\/location(\/|$)/.test(path)) return {};
  if (path === '/donations') return { items: [] };
  return undefined;
}

// Leaflet có z-index 400+ nên bản đồ ở trang chủ đè lên thanh tab khi cuộn (lỗi thật của app) -> cô lập lớp bản đồ khi chụp
// #pushb ẩn chưa hết (bóng đổ lòi ở mép trên) và ảnh dọc tràn khung .pimg nhỏ: hai lỗi hiển thị thật, vá khi chụp
const MAP_CSS = '.mapbox{isolation:isolate}#tabs{z-index:1000}#pushb:not(.on){visibility:hidden}.pimg img{position:absolute;inset:0}';

// ---------- localStorage chung ----------
const SESSION = { role: 'customer', accessToken: 'tok', refreshToken: 'r', expiresAt: NOW + 30 * DAY, profile: { id: BUYER.id, full_name: BUYER.full_name, email: BUYER.email, phone: BUYER.phone, avatar_url: asset(BUYER.avatar) }, context: {}, savedAt: NOW };
const BASE_STORAGE = {
  'foodsave.auth.session.customer': SESSION,
  'mio.location.consent.v1': { choice: 'granted', version: '2026-11-22', at: 1, actor: 'customer:' + BUYER.id, pending: false },
  'foodsave.cookie.consent.v2': { necessary: true, analytics: false, marketing: false, savedAt: NOW, version: 2 },
  'foodsave.nearby.location': { latitude: ME.latitude, longitude: ME.longitude, radiusKm: 10 },
  'foodsave.app.locLabel': ME.label,
  'foodsave.nearby.notified': new Date(NOW).toISOString().slice(0, 10) + ':x',
  'foodsave.treeGame.v1': { currentTree: 3, water: 75, waterReserve: 50, donatedTrees: 2, totalWaterings: 11, totalOrdersCredited: 23, totalReputation: 105, lastOrderId: '#MIO-24816', lastWaterEarnedAt: ago(16 * MIN), lastWateredAt: ago(2 * DAY), lastDonatedAt: ago(9 * DAY) },
  'foodsave.treeGame.creditedOrders.v1': ['#MIO-24816', '#MIO-24809', '#MIO-24770', '#MIO-24702', '#MIO-24655'],
};

// ================= APP (mobile) =================
async function runApp() {
  const { page, ctx, errors } = await openPage('buyer', '/FOODSAVE_APP.html', {
    mobile: true, api,
    storage: { ...BASE_STORAGE, 'foodsave.app.cart.v1': [] },
    session: { 'cookie-consent': 'accept' },
  });
  // chờ app vào màn chính và có dữ liệu
  await page.waitForFunction(() => typeof S !== 'undefined' && S.user && S.loaded && PRODUCTS.length && ORD.length && document.querySelector('#tabs.on'), null, { timeout: 20000 }).catch(async (e) => {
    const st = await page.evaluate(() => ({ scr: typeof curScreen === 'function' && curScreen(), user: !!S.user, loaded: S.loaded, p: typeof PRODUCTS !== 'undefined' && PRODUCTS.length, o: typeof ORD !== 'undefined' && ORD.length }));
    console.log('   trạng thái APP:', JSON.stringify(st), errors.slice(0, 5));
    await page.screenshot({ path: 'C:/Users/khanh/AppData/Local/Temp/claude/1078555d4461485c/ad64c76b-b981-49e6-a9c8-ca185a7d71a4/scratchpad/dbg.png' });
    throw e;
  });
  await page.addStyleTag({ content: MAP_CSS });
  await page.waitForTimeout(1200);
  console.log('   giờ trên trang:', await page.evaluate(() => new Date().toLocaleString('vi-VN')));
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const scrollV = (y) => ev((y) => { document.getElementById('view').scrollTop = y; }, y);
  const scrollToEl = (sel, off = 70) => ev(([s, o]) => { const v = document.getElementById('view'), e = document.querySelector(s); if (e) v.scrollTop = e.getBoundingClientRect().top + v.scrollTop - o; }, [sel, off]);
  const tiles = async () => { await page.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length >= 4, null, { timeout: 20000 }).catch(() => console.log('   (bản đồ: chưa đủ ô tile)')); await page.waitForTimeout(1200); };

  // 1. Trang chủ
  await tiles();
  await shot(page, 'buyer-01-app-trang-chu');
  // Banner thông báo đẩy khi đơn sẵn sàng
  await ev((t) => push('ti-package', 'Đơn #MIO-24809 đã sẵn sàng', 'Bếp Nhà Sen đã chuẩn bị xong 2 suất cơm salad đậu hũ. Nhận trước ' + t + '.', ['order', 'o-24809']), hm(Date.parse(orderOf('o-24809').pickup_deadline)));
  await shot(page, 'buyer-19-app-thong-bao-day', { wait: 900 });
  await ev(() => document.getElementById('pushb').classList.remove('on'));
  await page.waitForTimeout(600);
  // 2. Gần bạn + flash deal
  await scrollToEl('#hmap', 60);
  await tiles();
  await shot(page, 'buyer-02-app-gan-ban');
  await scrollToEl('#hmap', -250);
  await shot(page, 'buyer-03-app-flash-deal');
  // 4. Lọc danh mục: Bữa ăn
  await ev(() => go('list', { t: 'Bữa ăn', cat: 'meal' }));
  await shot(page, 'buyer-04-app-danh-muc-bua-an');
  // 5. Chi tiết sản phẩm nhãn đỏ
  await ev(() => root('tab', 'home')); await ev(() => go('detail', 'p01'));
  await page.waitForFunction(() => S.raw['p:p01'], null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(500);
  await shot(page, 'buyer-05-app-chi-tiet-nhan-do');
  await scrollV(330);
  await shot(page, 'buyer-05b-app-chi-tiet-han-dung');
  // 6. Cửa hàng
  await ev(() => go('store', 'st-mocmien'));
  await page.waitForFunction(() => S.raw['s:st-mocmien'], null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400); await ev(() => softRefresh());
  await tiles();
  await shot(page, 'buyer-06-app-cua-hang');
  // 7. Bản đồ cửa hàng gần
  await ev(() => root('tab', 'home')); await ev(() => go('map'));
  await tiles();
  await shot(page, 'buyer-07-app-ban-do');
  // 8. Giỏ + xác nhận đơn có voucher
  await ev(() => { S.cart = [{ p: 'p01', q: 1 }, { p: 'p02', q: 1 }, { p: 'p04', q: 1 }]; saveCart(); root('tab', 'home'); go('cart'); });
  await shot(page, 'buyer-08-app-gio-hang');
  await ev(() => go('confirm'));
  await ev(() => applyV('XANHMOINGAY'));
  await page.waitForTimeout(2900);   // toast tự tắt
  await shot(page, 'buyer-09-app-xac-nhan-voucher');
  await ev(() => { S.cart = []; saveCart(); S.voucher = null; });
  // 10. Chi tiết đơn MIO-24816 có QR
  await ev(() => { root('tab', 'home'); go('order', 'o-24816'); });
  await page.waitForTimeout(800);
  await scrollToEl('.qrbox', 150);
  await shot(page, 'buyer-10-app-don-qr');
  await scrollV(0);
  await shot(page, 'buyer-10b-app-don-tien-trinh');
  // 11. Chat
  await ev(() => go('chat', 'o-24816'));
  await page.waitForFunction(() => S.chat['o-24816'], null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(600);
  await shot(page, 'buyer-11-app-chat');
  // 12. Khiếu nại có ảnh (đơn đã lấy MIO-24770, KN-031)
  await ev(() => { root('tab', 'orders'); S.filt.ot = 'done'; draw(); go('order', 'o-24770'); });
  await page.waitForTimeout(700);
  await scrollToEl('.stepper', 260); await ev(() => { document.getElementById('view').scrollTop += 170; });
  await shot(page, 'buyer-12b-app-khieu-nai-tien-trinh');
  await ev((u) => { complaintSheet('o-24770'); S.cp.reason = 'spoiled_expired'; S.cp.issue = 'Sữa tươi bị chua dù còn hạn 1 ngày, hộp hơi phồng.'; S.cp.urls = u; renderCP(); }, MY_COMPLAINTS[0].image_urls);
  await page.waitForTimeout(800);
  await shot(page, 'buyer-12-app-gui-khieu-nai');
  await ev(() => closeSheet());
  // 13. Điểm uy tín
  await ev(() => { root('tab', 'me'); });
  await shot(page, 'buyer-13-app-ca-nhan');
  await ev(() => go('rep'));
  await shot(page, 'buyer-14-app-diem-uy-tin');
  // 15. Tác động + cây
  await ev(() => go('impact'));
  await page.waitForTimeout(800);
  await shot(page, 'buyer-15-app-vuon-cay');
  await scrollV(1e6);
  await shot(page, 'buyer-15b-app-tac-dong');
  // 16. Thông báo
  await ev(() => { root('tab', 'home'); go('notifs'); });
  await shot(page, 'buyer-16-app-thong-bao');
  // 17. Voucher
  await ev(() => { root('tab', 'home'); go('vouchers'); });
  await shot(page, 'buyer-17-app-voucher');
  // 18. Danh sách đơn
  await ev(() => { S.filt.ot = 'done'; tab('orders'); });
  await shot(page, 'buyer-18-app-don-da-lay');

  if (errors.length) console.log('   lỗi trang APP:', [...new Set(errors)].slice(0, 8).join(' | '));
  await ctx.close();
}

// ================= WEB USER (desktop) =================
async function runWeb() {
  const sbProducts = API_PRODUCTS;
  const storage = { ...BASE_STORAGE, 'foodsave.location.prompt': { answer: 'allow', at: NOW } };
  // Không đặt vị trí gần: chợ dùng danh sách Supabase (thẻ có ảnh thật, khoảng cách lấy từ distance_km)
  delete storage['foodsave.nearby.location'];
  const { page, ctx, errors } = await openPage('buyer', '/FOODSAVE_USER.html', {
    api, storage, session: { 'cookie-consent': 'accept' },
    fakeSb: { tables: { products: sbProducts, profiles: [PROFILE] }, profile: PROFILE, token: 'tok',
      user: { id: BUYER.id, email: BUYER.email, phone: BUYER.phone, user_metadata: { full_name: BUYER.full_name, avatar_url: asset(BUYER.avatar) } } },
  });
  await page.waitForFunction(() => window.__foodsaveSupabaseProductsReady && typeof PRODUCTS !== 'undefined' && PRODUCTS.length && window.ECO_IMPACT, null, { timeout: 20000 }).catch(() => console.log('   (web: dữ liệu chưa đủ)'));
  await page.addStyleTag({ content: '.drawer:not(.active){visibility:hidden}' });   // drawer đóng vẫn đổ bóng ở mép phải
  await page.waitForTimeout(800);
  const nav = async (p) => { await page.evaluate((p) => navTo(p), p); await page.waitForTimeout(1200); await page.evaluate(() => window.scrollTo(0, 0)); };

  await nav('market');
  await page.waitForFunction(() => document.querySelectorAll('#product-container .product-card img').length > 4, null, { timeout: 10000 }).catch(() => {});
  await page.evaluate(() => { const g = document.getElementById('product-container'); window.scrollTo(0, g.getBoundingClientRect().top + scrollY - 230); });
  await shot(page, 'buyer-20-web-cho', { wait: 1000 });
  await nav('impact');
  await shot(page, 'buyer-21-web-tac-dong', { wait: 1000 });
  await page.evaluate(() => { const g = document.getElementById('impact-badge-grid'); if (g) window.scrollTo(0, g.getBoundingClientRect().top + scrollY - 300); });
  await shot(page, 'buyer-21b-web-huy-hieu', { wait: 800 });
  await nav('orders');
  await shot(page, 'buyer-22-web-don-hang', { wait: 1000 });

  if (errors.length) console.log('   lỗi trang WEB:', [...new Set(errors)].slice(0, 8).join(' | '));
  await ctx.close();
}

export default async function run() {
  if (want('app')) await runApp();
  if (want('web')) await runWeb();
}
