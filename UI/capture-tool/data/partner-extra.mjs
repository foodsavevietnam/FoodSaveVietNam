// Dữ liệu riêng cho cổng CỬA HÀNG (Tiệm Bánh Mộc Miên), dựng từ universe + vài bản ghi bổ sung nhất quán.
import { asset } from '../lib.mjs';
import { NOW, T, STORES, PRODUCTS, ORDERS, MESSAGES, COMPLAINTS, DONATIONS, CHARITIES, VOLUNTEERS, WITHDRAWALS, BUYERS, productById } from './universe.mjs';

const { MIN, HOUR, DAY } = T;
const TZ = { timeZone: 'Asia/Ho_Chi_Minh' };
// Đồng hồ hiển thị cố định 17:45 hôm nay (giờ VN): mọi mốc thời gian của universe được dời theo cùng độ lệch.
const _vn = new Date(NOW + 7 * 3600e3);
export const CLOCK = Date.UTC(_vn.getUTCFullYear(), _vn.getUTCMonth(), _vn.getUTCDate(), 10, 45);
export const SHIFT = CLOCK - NOW;
const N = CLOCK;
const hm = (ms) => new Date(ms).toLocaleTimeString('vi-VN', { ...TZ, hour: '2-digit', minute: '2-digit' });
const dm = (ms) => { const d = new Date(ms + 7 * 3600e3); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); };
const ms = (iso) => new Date(iso).getTime() + SHIFT;
const isoN = (t) => new Date(t).toISOString();
const maskPhone = (p) => { const d = String(p).replace(/\D/g, ''); return d.slice(0, 4) + ' ••• ' + d.slice(-3); };
const img = (name) => `<img src="${asset(name)}" alt="" style="width:36px;height:36px;border-radius:10px;object-fit:cover;display:block">`;

export const STORE = STORES.find((s) => s.id === 'st-mocmien');
export const STORE_PROFILE = {
  id: 'MM-0918', name: STORE.name, address: `${STORE.address}, ${STORE.district}, ${STORE.city}`,
  business_type: 'bakery', opening_hours: STORE.opening_hours, logo_url: asset('banh-sung-bo'),
  latitude: STORE.latitude, longitude: STORE.longitude,
  finance: { bank_name: 'Techcombank', bank_account_number: '190012345678', bank_account_holder: 'PHAM NGOC DIEP' }, metadata: {},
};

const EMO = { p01: '🥐', p02: '🥖', p03: '🎂', p04: '🥪', p05: '🍮', p33: '🥖' };
const ST = { pending: 'new', confirmed: 'confirmed', ready: 'ready', completed: 'done', no_show: 'no_show', cancelled: 'cancelled', awaiting_payment: 'awaiting_payment' };
const RATING = { 'o-24812': 5, 'o-24799': 5, 'o-24797': 4 };

// ---------- Đơn hàng (đúng các đơn st-mocmien trong universe) ----------
export const P_ORDERS = ORDERS.filter((o) => o.store_id === 'st-mocmien')
  .sort((a, b) => ms(b.created_at) - ms(a.created_at))
  .map((o) => {
    const st = ST[o.status];
    const created = ms(o.created_at), dl = ms(o.pickup_deadline);
    const lines = o.order_items.map((it) => ({ name: it.product_name, qty: it.quantity, price: it.unit_price_cents, emoji: EMO[it.product_id] || '🍞' }));
    const active = ['new', 'confirmed', 'ready'].includes(st);
    const slot = hm(created + 15 * MIN) + '–' + hm(dl);
    const mtTxt = active ? 'Nhận trước ' + hm(dl) : st === 'done' ? 'Đã nhận lúc ' + hm(ms(o.completed_at)) : 'Quá hạn nhận ' + hm(dl);
    return {
      id: o.order_number, uuid: o.id, st, l: o.policy_label,
      items: lines.map((l) => `${l.name} × ${l.qty}`).join(', '), lines,
      c: o.customer_name, ph: maskPhone(o.customer_phone), email: (BUYERS.find((b) => b.id === o.customer_id) || {}).email || '', accountName: o.customer_name,
      slot, mt: 'MoMo · ' + mtTxt, time: hm(created) + ' · ' + dm(created),
      createdIso: isoN(created), p: o.total_cents, subtotal: o.subtotal_cents, discount: o.discount_cents, voucher: o.voucher_code || '',
      fee: 0, donation: 0, note: '', pay: 'Đã thanh toán', payLabel: 'MoMo',
      code: o.qr_code || ('MIO' + o.order_number.slice(4) + '-' + o.id.slice(-2) + 'Q7'),
      paidAt: o.paid_at ? ms(o.paid_at) : null, pickupDeadline: active ? dl : 0,
      completedAt: o.completed_at ? ms(o.completed_at) : null, rating: RATING[o.id] || null,
      cancelReason: st === 'no_show' ? 'Khách không đến trong hạn lấy hàng' : '', distance_km: o.distance_km,
    };
  });

// Khách cách bao xa (đơn đang chờ lấy)
export const ETA = Object.fromEntries(ORDERS.filter((o) => o.store_id === 'st-mocmien' && o.distance_km != null)
  .map((o) => [o.id, { distance_km: o.distance_km, updated_at: new Date(N - 1 * MIN).toISOString() }]));

// Chat của đơn chính
const roleF = { system: 'sys', customer: 'c', store: 's' };
export const CHAT = Object.fromEntries(Object.entries(MESSAGES).map(([oid, list]) => {
  const o = ORDERS.find((x) => x.id === oid);
  return [o.order_number, list.map((m) => ({ f: roleF[m.sender_role], m: m.body, t: hm(ms(m.created_at)) }))];
}));
CHAT['MIO-24818'] = [
  { f: 'sys', m: 'Đơn đã thanh toán. Mã nhận hàng đã sẵn sàng.', t: hm(N - 30 * MIN) },
  { f: 's', m: 'Bánh đã đóng hộp xong, mời anh ghé quầy nhận nha.', t: hm(N - 6 * MIN) },
  { f: 'c', m: 'Mình đang tới, khoảng 5 phút nữa.', t: hm(N - 4 * MIN) },
];

// ---------- Sản phẩm · kho ----------
const CAT = { bakery: 'Bánh mì', sweet: 'Bánh ngọt / bánh tươi', meal: 'Món ăn chế biến sẵn' };
const SKU = { p01: 'MM-CR-004', p02: 'MM-BM-012', p03: 'MM-BK-016', p04: 'MM-SW-021', p05: 'MM-PC-007', p33: 'MM-BM-030' };
const MFG_H = { p01: 5, p02: 4, p03: 22, p04: 3, p05: 10, p33: 6 };
const leftTxt = (h) => h < 1 ? Math.round(h * 60) + ' phút' : h < 24 ? Math.floor(h) + 'h ' + String(Math.round((h % 1) * 60)).padStart(2, '0') + 'p' : Math.floor(h / 24) + ' ngày ' + Math.round(h % 24) + 'h';
export const P_PRODUCTS = PRODUCTS.filter((p) => p.store_id === 'st-mocmien')
  .map((p) => {
    const exp = ms(p.expires_at), h = (exp - N) / HOUR;
    return {
      id: p.id, n: p.name, img: img(p.image), image: asset(p.image), cat: CAT[p.category] || 'Bánh mì', sku: SKU[p.id],
      mfg: dm(N - MFG_H[p.id] * HOUR) + ' ' + hm(N - MFG_H[p.id] * HOUR), exp: dm(exp) + ' ' + hm(exp),
      left: leftTxt(h), leftMin: Math.round(h * 60), p: p.price_cents, po: p.original_price_cents, q: p.stock_quantity,
      l: p.label, serverLabel: true, sync: 'ok', blocked: false, donated: false,
    };
  })
  .sort((a, b) => a.leftMin - b.leftMin);

// ---------- Khiếu nại ----------
const kn030 = COMPLAINTS.find((c) => c.id === 'kn-030');
const c4 = BUYERS.find((b) => b.id === ORDERS.find((o) => o.id === 'o-24812').customer_id);
export const P_COMPLAINTS = [
  { id: 'KN-030', code: 'KN-030', img: '🥐', user: kn030.customer, product: 'Bánh sừng bò bơ Pháp (hộp 4) · MIO-24812', time: 'Hôm nay ' + hm(ms(kn030.created_at)),
    issue: kn030.issue, st: 'open', priority: 'medium', respondBy: ms(kn030.created_at) + 12 * HOUR, photos: 1, photoUrls: [asset('banh-sung-bo')],
    amount: kn030.total_cents, order: 'MIO-24812', reason: 'Thiếu hàng' },
  { id: 'KN-028', code: 'KN-028', img: '🥖', user: ORDERS.find((o) => o.id === 'o-24799').customer_name, product: 'Bánh mì sandwich lát · MIO-24799', time: 'Hôm nay ' + hm(N - 5 * HOUR),
    issue: 'Vài lát bánh ở hai đầu ổ bị khô cạnh.', st: 'in-review', priority: 'low', respondBy: 0, photos: 2, amount: 48000, order: 'MIO-24799', reason: 'Chất lượng',
    storeResponse: 'Bánh nướng sáng cùng ngày, khách nhận lúc 21h. Tiệm đề nghị admin xem xét hoàn 30%.' },
  { id: 'KN-024', code: 'KN-024', img: '🥪', user: 'Hứa Kim Ngân', product: 'Sandwich gà nướng phô mai · MIO-24688', time: dm(N - 3 * DAY),
    issue: 'Sandwich không còn mát khi nhận.', st: 'resolved', priority: 'low', respondBy: 0, photos: 1, amount: 29000, order: 'MIO-24688', reason: 'Chất lượng',
    resolution: 'Admin: hoàn 50% và nhắc cửa hàng kiểm tra nhiệt độ tủ mát.', refund: 14500 },
];
void c4;

// ---------- Tặng thực phẩm ----------
const binhAn = CHARITIES.find((c) => c.id === 'ch-binhan');
const khoa = VOLUNTEERS.find((v) => v.id === 'v-khoa');
const dn = DONATIONS.find((d) => d.id === 'dn-2401');
export const P_DONATIONS = [
  { id: 'dn-2404', code: 'DN-2404', status: 'new', items: 'Sandwich gà nướng phô mai', amount: '4 phần', weight: '1kg', img: '🥪', charityName: '', isAuto: true,
    createdAt: new Date(N - 6 * MIN).toISOString(), offerExpiresAt: new Date(N + 39 * MIN).toISOString(), quantity: 4, urgency: 'red', photos: [], team: { pickup: [], distribute: [] } },
  { id: dn.id, code: dn.code, status: 'in-route', items: dn.items, amount: dn.portions + ' phần', weight: dn.weight_kg + 'kg', img: '🥖', charityName: binhAn.name,
    createdAt: isoN(ms(dn.created_at)), storeConfirmedAt: new Date(N - 100 * MIN).toISOString(), volunteerId: khoa.id, packedAt: new Date(N - 20 * MIN).toISOString(),
    vol: khoa.name, volunteerPhone: khoa.phone, quantity: dn.portions, urgency: 'red', note: dn.note, photos: [], team: { pickup: [{ name: khoa.name }], distribute: [] } },
  { id: 'dn-2386', code: 'DN-2386', status: 'completed', items: 'Bánh ngọt các loại', amount: '30 phần', weight: '5.4kg', img: '🧁', charityName: binhAn.name,
    createdAt: new Date(N - 2 * DAY - 3 * HOUR).toISOString(), completedAt: new Date(N - 2 * DAY).toISOString(), storeConfirmedAt: 'x', volunteerId: 'v-mai', packedAt: 'x',
    photos: [{ url: asset('tre-em-1'), status: 'approved', name: 'Lê Ngọc Mai', stage: 'distribute' }, { url: asset('tre-em-2'), status: 'approved', name: 'Lê Ngọc Mai', stage: 'distribute' }], team: { pickup: [], distribute: [] } },
  { id: 'dn-2371', code: 'DN-2371', status: 'completed', items: 'Bánh mì nguyên cám', amount: '20 phần', weight: '6kg', img: '🥖', charityName: 'Bếp Cơm Yêu Thương Sài Gòn',
    createdAt: new Date(N - 5 * DAY - 2 * HOUR).toISOString(), completedAt: new Date(N - 5 * DAY).toISOString(), storeConfirmedAt: 'x', volunteerId: 'v-tien', packedAt: 'x',
    photos: [{ url: asset('tinh-nguyen-vien'), status: 'approved', name: 'Lạc Thủy Tiên', stage: 'distribute' }], team: { pickup: [], distribute: [] } },
];

// ---------- Ví · đối soát ----------
const wd = WITHDRAWALS.find((w) => w.store_id === 'st-mocmien');
const doneOrd = P_ORDERS.filter((o) => o.st === 'done');
const held = P_ORDERS.filter((o) => ['new', 'confirmed', 'ready'].includes(o.st)).reduce((s, o) => s + o.p, 0);
export const WAL = {
  avail: 6385000, escrow: held, pendingW: wd.amount_cents, withdrawn: 8600000, bank: `${wd.bank_name} ••••${wd.account_last4}`,
  tx: [
    ...doneOrd.map((o) => ({ t: 'Doanh thu đơn', o: o.id, a: o.p - 2000, s: 'Đã vào ví', d: hm(o.completedAt) + ' · ' + dm(o.completedAt), k: 'in' })),
    ...P_ORDERS.filter((o) => o.st === 'ready' || o.st === 'confirmed').map((o) => ({ t: 'Giữ chờ (escrow)', o: o.id, a: o.p, s: 'Chờ khách nhận', d: o.time, k: 'hold' })),
    { t: 'Khách không đến nhận · chuyển cửa hàng', o: 'MIO-24806', a: P_ORDERS.find((o) => o.id === 'MIO-24806').p - 2000, s: 'Đã vào ví', d: P_ORDERS.find((o) => o.id === 'MIO-24806').time, k: 'in' },
    { t: `Rút về ${wd.bank_name} ••••${wd.account_last4}`, o: 'RT-0187', a: -wd.amount_cents, s: 'Chờ duyệt', d: hm(ms(wd.created_at)) + ' · ' + dm(ms(wd.created_at)), k: 'out' },
    { t: 'Hoàn tiền khiếu nại KN-024', o: 'MIO-24688', a: -14500, s: 'Admin quyết định', d: dm(N - 3 * DAY), k: 'out' },
  ],
};
export const FEE = { amount: (doneOrd.length + 1) * 2000, txt: `${doneOrd.length + 1} đơn × 2.000đ hôm nay` };
export const REP = { score: 96, tier: 'Vàng', onTime: 98, complaint: 0.8, streak: '21 ngày không vi phạm' };

// Doanh thu 7 ngày (triệu đồng), cột cuối = hôm nay
const todayRev = doneOrd.reduce((s, o) => s + o.p, 0) / 1e6;
const DN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const past = [1.42, 1.68, 1.55, 1.91, 2.36, 2.12];
export const WEEK = [...past.map((v, i) => [DN[new Date(N - (6 - i) * DAY).getDay()], v]), [DN[new Date(N).getDay()], Math.round(todayRev * 100) / 100]];

// ---------- Khách hàng ----------
const byName = (n) => BUYERS.find((b) => b.full_name === n);
export const CUST = [
  ['Nguyễn Minh Anh', maskPhone('0912345678'), 14, '5,0', 0, 'Khách thân thiết · Hạng Bạc'],
  [byName('Bùi Thanh Tâm').full_name, maskPhone(byName('Bùi Thanh Tâm').phone), 11, '4,8', 0, 'Thường mua bánh mì sáng'],
  [byName('Võ Ngọc Trâm').full_name, maskPhone(byName('Võ Ngọc Trâm').phone), 9, '4,9', 0, 'Đang có khiếu nại KN-030'],
  [byName('Cao Ngọc Hân').full_name, maskPhone(byName('Cao Ngọc Hân').phone), 7, '4,7', 0, 'Hay đặt bánh kem cuối tuần'],
  [byName('Phạm Gia Huy').full_name, maskPhone(byName('Phạm Gia Huy').phone), 6, '4,8', 0, 'Khách mới tháng này'],
  [byName('Trần Quốc Bảo').full_name, maskPhone(byName('Trần Quốc Bảo').phone), 4, '4,6', 0, 'Đơn mới hôm nay'],
  [byName('Đỗ Minh Tuấn').full_name, maskPhone(byName('Đỗ Minh Tuấn').phone), 3, '4,0', 1, 'Vắng mặt đơn MIO-24806'],
];

// ---------- Voucher ----------
export const VOUCHERS = [
  ['XANHMOINGAY', 'Giảm 8.000đ cho đơn từ 60.000đ', '8.000đ', 'Đang chạy', '37/100'],
  ['MOCMIEN10', 'Giảm 10% cho khách lần đầu', '10%', 'Đang chạy', '22/50'],
  ['BANHTOI5K', 'Giảm thêm 5.000đ bánh nhãn đỏ sau 20h', '5.000đ', 'Đang chạy', '15/60'],
  ['CUOITUAN8', 'Cuối tuần giảm 8% bánh kem', '8%', 'Sắp chạy', '0/80'],
];

// ---------- Bảng xếp hạng Xanh ----------
const LB = [['st-mocmien', 96, 328, 24, '🌿'], ['st-xanhla', 93, 512, 31, '♻️'], ['st-nhasen', 91, 286, 18, '🤝'], ['st-ngocgia', 88, 174, 12, '🏆'], ['st-vuonque', 85, 241, 15, '🌱'], ['st-phucloc', 82, 205, 14, '⭐']];
export const LEADERBOARD = LB.map(([id, score, kg, lots, badge], i) => {
  const s = STORES.find((x) => x.id === id);
  return { rank: i + 1, name: s.name, score, saved: kg + ' kg', donated: lots + ' lô', rating: s.rating, commission: i < 3 ? 10 : 12, badge };
});

export const CHS = CHARITIES.map((c) => ({ id: c.id, n: c.name, av: c.name.split(' ').slice(-2).map((w) => w[0]).join(''), d: '—', desc: '', rep: c.rep, phone: c.phone, addr: c.address, members: c.beneficiaries, need: '' }));

// ---------- Marketing (AI viết bài) ----------
const hot = PRODUCTS.filter((p) => p.store_id === 'st-mocmien' && p.label !== 'green');
const CH = ['facebook', 'instagram', 'zalo', 'facebook', 'zalo', 'facebook', 'instagram'];
export const MKT_POSTS = [];
for (let d = 0; d < 7; d++) {
  const n = [3, 4, 2, 3, 5, 3, 2][d];
  for (let k = 0; k < n; k++) {
    const p = hot[(d + k) % hot.length];
    MKT_POSTS.push({ id: `mk-${d}-${k}`, channel: CH[(d * 3 + k) % CH.length], status: d === 0 && k === 1 ? 'ready' : 'posted', kind: k % 3 === 2 ? 'manual' : 'auto', variant: p.label === 'red' && k === 0 ? 'reminder' : '',
      created_at: new Date(N - d * DAY - (k * 95 + 25) * MIN).toISOString(), products: { name: p.name, label: p.label }, title: p.name, content: '' });
  }
}
const p01 = productById.p01;
const dl = hm(ms(p01.expires_at) - 30 * MIN);
export const MKT_CONTENT = {
  store: { name: STORE.name },
  product: { name: 'Sừng bò bơ Pháp hộp 4', emoji: '🥐', label: 'red', price_vnd: p01.price_cents, original_price_vnd: p01.original_price_cents, image_url: asset('banh-sung-bo'), deadline_text: dl + ' hôm nay' },
  content: {
    discount_percent: Math.round((1 - p01.price_cents / p01.original_price_cents) * 100), deadline_text: dl + ' hôm nay',
    facebook: `🥐 Mẻ sừng bò bơ Pháp nướng lúc 5h sáng nay vẫn còn giòn thơm!\n\nHộp 4 bánh chỉ còn 48.000đ (giá gốc 120.000đ) trên MIO. Tiệm còn ${p01.stock_quantity} hộp, nhận tại 18 Lê Văn Việt trước ${dl} hôm nay.\n\nMua bánh ngon, giúp tiệm không bỏ phí thực phẩm 💚 #MocMien #MIO #CuuThucPham`,
    instagram: `Sừng bò bơ Pháp ra lò sáng nay 🥐✨ Hộp 4 bánh còn 48K trên MIO, lấy trước ${dl}. #MocMien #MIO #ZeroWaste #BanhNgonThuDuc`,
    tiktok: `[0-3s] Cận cảnh bánh sừng bò bẻ đôi, lớp bơ tách lớp.\n[3-8s] Chữ to: "Hộp 4 bánh 120K → 48K".\n[8-15s] Quầy Mộc Miên, khách quét QR nhận bánh. Lời thoại: "Đặt trên MIO, ghé lấy trước ${dl} nha!"`,
    zalo: `Mộc Miên báo nhóm khách quen: sừng bò bơ Pháp hộp 4 còn ${p01.stock_quantity} hộp, giá 48.000đ trên MIO, nhận trước ${dl} hôm nay ạ.`,
  },
};
export const MKT_SETTINGS = {
  marketing_auto: true,
  channels: {
    buyers: { enabled: true, connected: true },
    facebook: { enabled: true, connected: true, info: { page_id: '61580034418226', page_name: 'Tiệm Bánh Mộc Miên' } },
    instagram: { enabled: true, connected: true, info: { username: '@mocmien.bakery', hashtag: '#MocMien' } },
    tiktok: { enabled: false, connected: false, info: {} },
    zalo: { enabled: true, connected: true, info: { oa_name: 'Mộc Miên Bakery', phone: STORE.phone } },
  },
};

export const ECO = { partner: { totals: { co2_avoided_kg: 820, food_saved_kg: 328, completed_donations: 24 } } };
