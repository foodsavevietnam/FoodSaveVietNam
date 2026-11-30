// Dữ liệu riêng cho cổng TỔ CHỨC (Mái ấm Bình An) và app TÌNH NGUYỆN VIÊN (Trần Minh Khoa).
// Dựng từ universe.mjs: cùng mã lô DN-24xx, cùng cửa hàng, cùng TNV. Chỉ thêm các lô/nhu cầu cần cho màn hình.
import { asset, CLOCK } from '../lib.mjs';
import { STORES, storeById, CHARITIES, VOLUNTEERS } from './universe.mjs';

const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
// Giờ chụp: dùng chung CLOCK của lib.mjs (17:45 giờ VN hôm nay).
export const BASE_MS = CLOCK;
const iso = (off) => new Date(BASE_MS + off).toISOString();
export const CH = CHARITIES[0]; // ch-binhan
const vol = Object.fromEntries(VOLUNTEERS.map((v) => [v.id, v]));
const fixZone = (z) => (z === 'TP. Thủ Đức' ? 'TP Thủ Đức' : z);

// ---------- Hồ sơ tổ chức ----------
export const CHARITY_PROFILE = {
  id: CH.id, owner_id: 'u-thuha', name: CH.name, email: CH.email,
  address: CH.address + ', TP. Hồ Chí Minh',
  metadata: { organization_info: { representative_name: CH.rep, representative_position: 'Giám đốc', representative_email: CH.email, tax_id: 'MST 0317 845 120', address: CH.address + ', TP. Hồ Chí Minh' } },
};

// ---------- TNV (dạng hiển thị của cổng tổ chức) ----------
const av = (n) => { const p = n.split(' '); return (p[p.length - 2][0] + p[p.length - 1][0]).toUpperCase(); };
const SCHED = { 'v-khoa': 'Tối T2 - T6, cả ngày Chủ nhật', 'v-mai': 'Chiều T3 - T7', 'v-dat': 'Cuối tuần', 'v-ngan': 'Linh hoạt' };
export const CHARITY_VOLUNTEERS = [
  ...VOLUNTEERS.filter((v) => v.charity === CH.id).map((v) => ({
    id: v.id, name: v.name, phone: v.phone, email: v.email, role: 'Tình nguyện viên', status: 'active', isNew: false, activeToday: true,
    avatarUrl: '', dutyRole: v.duty, vehicle: v.vehicle, zones: v.zones.map(fixZone), schedule: SCHED[v.id] || 'Linh hoạt',
    runs: v.runs, kg: v.kg, rating: v.rating, joined: v.joined, av: av(v.name),
  })),
  { id: 'v-bao', name: 'Đoàn Gia Bảo', phone: '0938 406 217', email: 'giabao.doan@gmail.com', role: 'Tình nguyện viên', status: 'active', isNew: true, activeToday: false, avatarUrl: '', dutyRole: 'distribute', vehicle: 'Xe đạp + giỏ', zones: ['Quận 7', 'Nhà Bè'], schedule: 'Sáng thứ Bảy', runs: 0, kg: 0, rating: 5, joined: '19/11/2026', av: 'GB' },
  { id: 'v-vy', name: 'Kim Thảo Vy', phone: '0965 118 340', email: 'thaovy.kim@gmail.com', role: 'Tình nguyện viên', status: 'active', isNew: false, activeToday: false, avatarUrl: '', dutyRole: 'pickup', vehicle: 'Xe máy', zones: ['Quận 4', 'Quận 7'], schedule: 'Tối cuối tuần', runs: 7, kg: 16.3, rating: 4.8, joined: '14/07/2026', av: 'TV' },
];

// ---------- Lô tặng (dạng hiển thị của cổng tổ chức) ----------
const fmtDT = (offset) => { const d = new Date(BASE_MS + offset + 7 * HOUR); const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())} · ${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`; };
const AV = { 'st-mocmien': 'MM', 'st-xanhla': 'XL', 'st-nhasen': 'NS', 'st-vuonque': 'VQ', 'st-phucloc': 'PL', 'st-anphu': 'AP', 'st-sakura': 'HĐ', 'st-ngocgia': 'NG' };
const L = (code, storeId, o) => {
  const s = storeById[storeId];
  return {
    id: code, code, store: s.name, storeAv: AV[storeId], d: o.distance, img: s.emoji,
    items: o.items, amount: o.amount, quantity: o.quantity, portions: o.portions, weight: o.weight, urgency: o.urgency, status: o.status,
    exp: fmtDT(o.expIn), expiresAt: iso(o.expIn), left: 0, note: o.note || '', distance: o.distance,
    pickupStart: o.ps || '17:30', pickupEnd: o.pe || '19:00', time: fmtDT(-(o.createdAgo || HOUR)), createdAt: iso(-(o.createdAgo || HOUR)),
    offerExpiresAt: o.offerIn ? iso(o.offerIn) : '', charityId: o.status === 'new' ? '' : CH.id, charityName: o.status === 'new' ? '' : CH.name,
    storeAddress: s.address + ', ' + s.district, storeDistrict: fixZone(s.district),
    vol: o.vol ? vol[o.vol]?.name || o.volName : null, volunteerId: o.vol || '', volunteerPhone: o.vol ? vol[o.vol]?.phone || '' : '',
    storeConfirmedAt: o.confirmed ? iso(-(o.createdAgo || HOUR) + 15 * MIN) : '', packedAt: o.packed ? iso(-40 * MIN) : '',
    pickupCode: o.code || '', distributeVolunteerId: o.distVol || '', distributionDoneAt: o.distDone ? iso(-o.distDone) : '',
    team: o.team || { pickup: [], distribute: [] }, photos: o.photos || [], proofPhotos: [],
    completedAt: o.doneAgo ? iso(-o.doneAgo) : '',
  };
};
const M = (vid, share, done) => ({ vid, name: vol[vid]?.name || '', share, done: !!done });
const PH = (id, vid, stage, img, agoMs, status = 'approved') => ({ id, vid, name: vol[vid]?.name || '', stage, url: asset(img), status, takenAt: iso(-agoMs), gpsFlag: false, note: '', deadline: '', isDemo: false });

export const CHARITY_DONATIONS = [
  // Inbox: lô mới chờ tổ chức nhận
  L('DN-2403', 'st-nhasen', { items: 'Cơm chay đóng hộp', amount: '20 suất', quantity: 20, portions: 20, weight: '9kg', urgency: 'red', status: 'new', distance: '6,2 km', expIn: 2 * HOUR, offerIn: 38 * MIN, createdAgo: 25 * MIN, ps: '17:45', pe: '19:15', note: 'Bếp nấu dư 20 suất, cần nhận trong 2 giờ. Có sẵn hộp giấy và túi giữ nhiệt.' }),
  L('DN-2404', 'st-ngocgia', { items: 'Bánh bông lan + bánh mì ngọt', amount: '30 phần', quantity: 30, portions: 30, weight: '5.4kg', urgency: 'yellow', status: 'new', distance: '5,1 km', expIn: 9 * HOUR, offerIn: 3 * HOUR, createdAgo: 50 * MIN, ps: '18:00', pe: '20:30', note: 'Bánh nướng sáng nay, đóng hộp sẵn theo phần.' }),
  L('DN-2405', 'st-vuonque', { items: 'Táo đỏ + cam sành theo mùa', amount: '40 phần', quantity: 40, portions: 40, weight: '12kg', urgency: 'green', status: 'new', distance: '7,4 km', expIn: 30 * HOUR, offerIn: 6 * HOUR, createdAgo: 2 * HOUR, ps: '08:00', pe: '11:00', note: 'Trái cây còn tươi, vỏ hơi xước nhẹ. Nhận sáng mai cũng được.' }),
  // Đang chạy
  L('DN-2401', 'st-mocmien', { items: 'Bánh mì nguyên cám + bánh sừng bò', amount: '24 phần', quantity: 24, portions: 24, weight: '6.5kg', urgency: 'red', status: 'in-route', distance: '12,8 km', expIn: 3 * HOUR, createdAgo: 2 * HOUR, confirmed: true, packed: true, vol: 'v-khoa', code: 'K7Q2M9', note: 'Nhận trước 19:00 tại quầy chính',
    team: { pickup: [M('v-khoa', 24)], distribute: [M('v-khoa', 12), M('v-mai', 12)] } }),
  L('DN-2402', 'st-xanhla', { items: 'Rau củ hữu cơ theo mùa', amount: '36 phần', quantity: 36, portions: 36, weight: '18kg', urgency: 'yellow', status: 'accepted', distance: '2,1 km', expIn: 20 * HOUR, createdAgo: 3 * HOUR, confirmed: true, vol: 'v-mai', code: 'R4X8B2', ps: '18:00', pe: '19:30', note: 'Rau đã nhặt và chia túi 500g.',
    team: { pickup: [M('v-mai', 36)], distribute: [M('v-khoa', 18), M('v-mai', 18)] } }),
  L('DN-2406', 'st-anphu', { items: 'Sữa tươi + sandwich trứng', amount: '20 sản phẩm', quantity: 20, portions: 60, weight: '7.2kg', urgency: 'yellow', status: 'accepted', distance: '9,6 km', expIn: 14 * HOUR, createdAgo: 70 * MIN, confirmed: true, ps: '18:30', pe: '20:00', note: 'Sữa giữ lạnh, mang thùng giữ nhiệt giúp cửa hàng.' }),
  // Hoàn thành
  L('DN-2395', 'st-anphu', { items: 'Sữa tươi + trứng gà', amount: '48 phần', quantity: 48, portions: 48, weight: '14.4kg', urgency: 'yellow', status: 'completed', distance: '9,6 km', expIn: -2 * DAY, createdAgo: 74 * HOUR, doneAgo: 70 * HOUR, confirmed: true, packed: true, vol: 'v-dat', code: 'P2T7W4', distVol: 'v-mai', distDone: 66 * HOUR,
    team: { pickup: [M('v-dat', 48, 1)], distribute: [M('v-mai', 24, 1), M('v-ngan', 24, 1)] },
    photos: [PH('ph-1', 'v-dat', 'pickup', 'sua-tuoi', 70 * HOUR), PH('ph-2', 'v-mai', 'distribute', 'tre-em-1', 66 * HOUR), PH('ph-3', 'v-ngan', 'distribute', 'trung-ga', 66 * HOUR, 'auto_approved')] }),
  L('DN-2393', 'st-ngocgia', { items: 'Bánh ngọt các loại', amount: '30 phần', quantity: 30, portions: 30, weight: '4.2kg', urgency: 'red', status: 'completed', distance: '5,1 km', expIn: -3 * DAY, createdAgo: 98 * HOUR, doneAgo: 95 * HOUR, confirmed: true, packed: true, vol: 'v-ngan', code: 'C9L3D5', distVol: 'v-ngan', distDone: 93 * HOUR,
    team: { pickup: [M('v-ngan', 30, 1)], distribute: [M('v-ngan', 30, 1)] }, photos: [PH('ph-4', 'v-ngan', 'pickup', 'cupcake', 95 * HOUR), PH('ph-5', 'v-ngan', 'distribute', 'tre-em-2', 93 * HOUR)] }),
  L('DN-2391', 'st-xanhla', { items: 'Rau cải + củ quả', amount: '32 phần', quantity: 32, portions: 32, weight: '11.5kg', urgency: 'yellow', status: 'completed', distance: '2,1 km', expIn: -4 * DAY, createdAgo: 5 * DAY, note: 'Rau đã nhặt sạch, chia túi 1kg. Nhận ở cửa sau siêu thị.', doneAgo: 5 * DAY - 3 * HOUR, confirmed: true, packed: true, vol: 'v-khoa', code: 'H5N8Q1', distVol: 'v-khoa', distDone: 5 * DAY - 5 * HOUR,
    team: { pickup: [M('v-khoa', 32, 1)], distribute: [M('v-khoa', 16, 1), M('v-mai', 16, 1)] },
    photos: [PH('ph-6', 'v-khoa', 'pickup', 'ke-rau-cu', 5 * DAY - 3 * HOUR), PH('ph-7', 'v-khoa', 'pickup', 'cho-rau-cu', 5 * DAY - 3 * HOUR, 'auto_approved'), PH('ph-7b', 'v-khoa', 'distribute', 'salad-rau-cu', 5 * DAY - 5 * HOUR), PH('ph-8', 'v-mai', 'distribute', 'tre-em-2', 5 * DAY - 5 * HOUR)] }),
  L('DN-2388', 'st-mocmien', { items: 'Bánh mì sandwich lát', amount: '28 phần', quantity: 28, portions: 28, weight: '5.6kg', urgency: 'red', status: 'completed', distance: '12,8 km', expIn: -5 * DAY, createdAgo: 6 * DAY, doneAgo: 6 * DAY - 2 * HOUR, confirmed: true, packed: true, vol: 'v-khoa', code: 'B3M6Z8', distVol: 'v-khoa', distDone: 6 * DAY - 4 * HOUR,
    team: { pickup: [M('v-khoa', 28, 1)], distribute: [M('v-khoa', 28, 1)] }, photos: [PH('ph-9', 'v-khoa', 'pickup', 'banh-mi-nguyen-cam', 6 * DAY - 2 * HOUR), PH('ph-10', 'v-khoa', 'distribute', 'tre-em-1', 6 * DAY - 4 * HOUR)] }),
  L('DN-2385', 'st-nhasen', { items: 'Cơm salad đậu hũ', amount: '18 suất', quantity: 18, portions: 18, weight: '8.1kg', urgency: 'red', status: 'completed', distance: '6,2 km', expIn: -8 * DAY, createdAgo: 9 * DAY, doneAgo: 9 * DAY - 2 * HOUR, confirmed: true, packed: true, vol: 'v-khoa', code: 'S8D2K4', distVol: 'v-khoa', distDone: 9 * DAY - 3 * HOUR,
    team: { pickup: [M('v-khoa', 18, 1)], distribute: [M('v-khoa', 18, 1)] }, photos: [] }),
];

// ---------- Người hưởng lợi, báo cáo, gallery, thông báo ----------
export const BENEFICIARIES = [
  { id: 'bg-1', group: 'Trẻ em 6-15 tuổi', count: 48, meals: 'Bữa tối mỗi ngày', lastFed: 'Hôm nay', dietary: 'Ưu tiên sữa, trứng và rau xanh; hạn chế đồ ngọt' },
  { id: 'bg-2', group: 'Người cao tuổi', count: 22, meals: 'Bữa trưa + bữa tối', lastFed: 'Hôm nay', dietary: 'Món mềm, ít muối, ít dầu mỡ' },
  { id: 'bg-3', group: 'Người khuyết tật', count: 16, meals: 'Bữa trưa hằng ngày', lastFed: 'Hôm qua', dietary: 'Cần cắt nhỏ, dễ nuốt; một số người ăn chay' },
];
export const REPORTS = [
  { month: '11/2026', meals: 480, kg: '132,6 kg', co2: '331 kg', partners: 6, donors: 3, beneficiaries: 86, status: 'draft' },
  { month: '10/2026', meals: 420, kg: '118,2 kg', co2: '296 kg', partners: 6, donors: 3, beneficiaries: 84, status: 'published' },
  { month: '09/2026', meals: 365, kg: '104,5 kg', co2: '261 kg', partners: 5, donors: 3, beneficiaries: 80, status: 'published' },
  { month: '08/2026', meals: 310, kg: '88,7 kg', co2: '222 kg', partners: 4, donors: 2, beneficiaries: 78, status: 'published' },
  { month: '07/2026', meals: 260, kg: '73,9 kg', co2: '185 kg', partners: 4, donors: 2, beneficiaries: 75, status: 'published' },
];
export const IMPACT_TOTAL = { meals_equivalent: 2148, food_saved_kg: 612.4, co2_avoided_kg: 1531, completed_donations: 46, water_saved_liters: 244960 };
export const IMPACT_MONTH = { meals_equivalent: 480, food_saved_kg: 132.6, co2_avoided_kg: 331, completed_donations: 11, water_saved_liters: 53040 };

const dDay = (n) => new Date(BASE_MS - n * DAY).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export const GALLERY = [
  { id: 'g1', title: 'Bữa tối ấm áp cho các em', image: asset('tre-em-1'), emoji: '🍲', org: CH.name, date: dDay(0) },
  { id: 'g2', title: 'Bánh mì Mộc Miên về tới mái ấm', image: asset('banh-mi-nguyen-cam'), emoji: '🥐', org: CH.name, date: dDay(1) },
  { id: 'g3', title: 'Rau củ hữu cơ chia phần', image: asset('ke-rau-cu'), emoji: '🥬', org: CH.name, date: dDay(5) },
  { id: 'g4', title: 'Giờ sinh hoạt chiều thứ Bảy', image: asset('tre-em-2'), emoji: '🎈', org: CH.name, date: dDay(3) },
  { id: 'g5', title: 'Sữa tươi cho bữa sáng', image: asset('sua-tuoi'), emoji: '🥛', org: CH.name, date: dDay(3) },
  { id: 'g6', title: 'Bánh ngọt Ngọc Gia cho buổi sinh hoạt', image: asset('cupcake'), emoji: '🧁', org: CH.name, date: dDay(4) },
  { id: 'g7', title: 'Suất cơm chay Bếp Nhà Sen', image: asset('com-salad-dau-hu'), emoji: '🍱', org: CH.name, date: dDay(9) },
  { id: 'g8', title: 'Giỏ rau chợ sáng', image: asset('cho-rau-cu'), emoji: '🧺', org: CH.name, date: dDay(10) },
];
export const NOTIFS = [
  { unread: true, icon: 'ti-bolt', title: 'Lô GẤP mới: DN-2403 · Bếp Nhà Sen', desc: '20 suất cơm chay, cần nhận trong 2 giờ', time: '25 phút trước' },
  { unread: true, icon: 'ti-bike', title: 'Trần Minh Khoa đang tới Tiệm Bánh Mộc Miên', desc: 'Lô DN-2401 · 24 phần bánh mì, mã nhận hàng K7Q2M9', time: '12 phút trước' },
  { unread: false, icon: 'ti-building-store', title: 'Mini-mart 24h An Phú đã chấp nhận lô DN-2406', desc: 'Hãy phân công đội lấy hàng và phát hàng', time: '55 phút trước' },
  { unread: false, icon: 'ti-photo-check', title: 'Lê Ngọc Mai gửi 2 ảnh phát hàng', desc: 'Lô DN-2395 · đã tự động gửi cửa hàng', time: '3 ngày trước' },
  { unread: false, icon: 'ti-file-analytics', title: 'Báo cáo ESG tháng 10/2026 đã gửi nhà tài trợ', desc: '420 suất ăn · 118,2 kg thực phẩm · 296 kg CO₂', time: '18 ngày trước' },
];

// ---------- Ghép đơn ----------
const S_ = (seq, id, qty, inMin) => ({ seq, storeName: storeById[id].name, address: storeById[id].address + ', ' + storeById[id].district, qty, arriveAt: iso(inMin * MIN) });
export const MATCH_NEEDS = [
  { id: 'nd-1', title: 'Bữa tối cho 40 em nhỏ', status: 'open', quantity: 40, category_codes: ['bakery', 'meal'], needed_by: iso(6 * HOUR) },
  { id: 'nd-5', title: 'Bữa sáng cho các cụ', status: 'open', quantity: 25, category_codes: ['bakery'], needed_by: iso(15 * HOUR) },
  { id: 'nd-4', title: 'Bánh ngọt cho buổi sinh hoạt', status: 'matched', quantity: 30, category_codes: ['bakery'], needed_by: iso(-20 * HOUR) },
];
export const MATCH_PLANS = {
  plans: [
    { rank: 1, shortfallQty: 0, coveredQty: 40, requestedQty: 40, redLots: 1, stopCount: 2, estDistanceKm: 9.4, estMinutes: 38, donationIds: ['DN-2403', 'DN-2404'], stops: [S_(1, 'st-nhasen', 20, 30), S_(2, 'st-ngocgia', 20, 52)] },
    { rank: 2, shortfallQty: 0, coveredQty: 40, requestedQty: 40, redLots: 1, stopCount: 2, estDistanceKm: 11.2, estMinutes: 44, donationIds: ['DN-2404', 'DN-2407'], stops: [S_(1, 'st-ngocgia', 30, 28), S_(2, 'st-phucloc', 10, 47)] },
    { rank: 3, shortfallQty: 10, coveredQty: 30, requestedQty: 40, redLots: 0, stopCount: 1, estDistanceKm: 5.1, estMinutes: 22, donationIds: ['DN-2404'], stops: [S_(1, 'st-ngocgia', 30, 28)] },
  ],
  dropped: [
    { offerId: 'DN-2390', reason: 'expired' },
    { offerId: 'DN-2405', reason: 'category_mismatch' },
  ],
};

// ---------- Bản đồ ----------
const vLoc = (id, lat, lng, code, storeId, agoMin) => ({ actor_id: id, name: vol[id].name, lat, lng, context_code: code, updated_at: iso(-agoMin * MIN), destination: { label: storeById[storeId].name, lat: storeById[storeId].latitude, lng: storeById[storeId].longitude } });
export const LIVE_ROWS = [
  vLoc('v-khoa', 10.8231, 106.7608, 'DN-2401', 'st-mocmien', 0.3),
  vLoc('v-mai', 10.7545, 106.7052, 'DN-2402', 'st-xanhla', 1),
];
export const MAP_STORES = ['st-mocmien', 'st-xanhla', 'st-anphu'].map((id) => storeById[id]);

// ---------- App TNV (Khoa) ----------
export const KHOA = vol['v-khoa'];
export const VOL_ME = {
  id: KHOA.id, full_name: KHOA.name, phone: KHOA.phone, email: KHOA.email, charity_name: CH.name, vehicle: KHOA.vehicle,
  zones: KHOA.zones.map(fixZone), schedule: SCHED['v-khoa'], duty_role: KHOA.duty, active_today: true, avatar_url: '',
  demo_mode: false, runs: KHOA.runs, kg_collected: KHOA.kg, rating: KHOA.rating,
};
const st = (id) => { const s = storeById[id]; return { name: s.name, address: s.address + ', ' + s.district, latitude: s.latitude, longitude: s.longitude, emoji: s.emoji, public_hotline: s.phone }; };
const vp = (id, stage, img, agoMs, status = 'approved') => ({ id, stage, photo_url: asset(img), status, taken_at: iso(-agoMs) });
export const VOL_TASKS = [
  { id: 'dn-2401', donation_code: 'DN-2401', items: 'Bánh mì nguyên cám + bánh sừng bò', amount_text: '24 phần', weight_kg: 6.5, portions: 24, status: 'in_route', packed_at: iso(-40 * MIN), pickup_code: 'K7Q2M9', expires_at: iso(75 * MIN), completed_at: null,
    does_pickup: true, does_distribute: true, my_pickup: { share: 24, done_at: null }, my_distribute: { share: 12, done_at: null },
    team: { pickup: [{ name: 'Trần Minh Khoa', share: 24, done: false }], distribute: [{ name: 'Trần Minh Khoa', share: 12, done: false }, { name: 'Lê Ngọc Mai', share: 12, done: false }] },
    my_photos: [], pickup_photo_count: 0, stores: st('st-mocmien') },
  { id: 'dn-2402', donation_code: 'DN-2402', items: 'Rau củ hữu cơ theo mùa', amount_text: '36 phần', weight_kg: 18, portions: 36, status: 'accepted', packed_at: null, pickup_code: null, expires_at: iso(20 * HOUR), completed_at: null,
    does_pickup: false, does_distribute: true, my_pickup: null, my_distribute: { share: 18, done_at: null },
    team: { pickup: [{ name: 'Lê Ngọc Mai', share: 36, done: false }], distribute: [{ name: 'Trần Minh Khoa', share: 18, done: false }, { name: 'Lê Ngọc Mai', share: 18, done: false }] },
    my_photos: [], pickup_photo_count: 0, stores: st('st-xanhla') },
  { id: 'dn-2406', donation_code: 'DN-2406', items: 'Sữa tươi + sandwich trứng', amount_text: '15 sản phẩm', weight_kg: 5.4, portions: 30, status: 'accepted', packed_at: iso(-10 * MIN), pickup_code: 'A6F3J7', expires_at: iso(14 * HOUR), completed_at: null,
    does_pickup: true, does_distribute: false, my_pickup: { share: 15, done_at: null }, my_distribute: null,
    team: { pickup: [{ name: 'Trần Minh Khoa', share: 15 }, { name: 'Phan Tiến Đạt', share: 5 }], distribute: [] },
    my_photos: [], pickup_photo_count: 0, stores: st('st-anphu') },
  { id: 'dn-2391', donation_code: 'DN-2391', items: 'Rau cải + củ quả', amount_text: '32 phần', weight_kg: 11.5, portions: 32, status: 'completed', packed_at: iso(-5 * DAY), pickup_code: 'H5N8Q1', expires_at: iso(-4 * DAY), completed_at: iso(-(5 * DAY - 3 * HOUR)),
    does_pickup: true, does_distribute: true, my_pickup: { share: 32, done_at: iso(-(5 * DAY - 3 * HOUR)) }, my_distribute: { share: 16, done_at: iso(-(5 * DAY - 5 * HOUR)) },
    team: { pickup: [{ name: 'Trần Minh Khoa', share: 32, done: true }], distribute: [{ name: 'Trần Minh Khoa', share: 16, done: true }, { name: 'Lê Ngọc Mai', share: 16, done: true }] },
    my_photos: [vp('vp-1', 'pickup', 'ke-rau-cu', 5 * DAY - 3 * HOUR), vp('vp-2', 'pickup', 'cho-rau-cu', 5 * DAY - 3 * HOUR, 'auto_approved'), vp('vp-3', 'distribute', 'tre-em-2', 5 * DAY - 5 * HOUR), vp('vp-4', 'distribute', 'salad-rau-cu', 5 * DAY - 5 * HOUR)],
    pickup_photo_count: 2, stores: st('st-xanhla') },
  { id: 'dn-2388', donation_code: 'DN-2388', items: 'Bánh mì sandwich lát', amount_text: '28 phần', weight_kg: 5.6, portions: 28, status: 'completed', packed_at: iso(-6 * DAY), pickup_code: 'B3M6Z8', expires_at: iso(-5 * DAY), completed_at: iso(-(6 * DAY - 2 * HOUR)),
    does_pickup: true, does_distribute: false, my_pickup: { share: 28, done_at: iso(-(6 * DAY - 2 * HOUR)) }, my_distribute: null, team: { pickup: [], distribute: [] },
    my_photos: [vp('vp-5', 'pickup', 'banh-mi-nguyen-cam', 6 * DAY - 2 * HOUR)], pickup_photo_count: 1, stores: st('st-mocmien') },
  { id: 'dn-2385', donation_code: 'DN-2385', items: 'Cơm salad đậu hũ', amount_text: '18 suất', weight_kg: 8.1, portions: 18, status: 'completed', packed_at: iso(-9 * DAY), pickup_code: 'S8D2K4', expires_at: iso(-8 * DAY), completed_at: iso(-(9 * DAY - 2 * HOUR)),
    does_pickup: true, does_distribute: false, my_pickup: { share: 18, done_at: iso(-(9 * DAY - 2 * HOUR)) }, my_distribute: null, team: { pickup: [], distribute: [] },
    my_photos: [vp('vp-6', 'pickup', 'com-salad-dau-hu', 9 * DAY - 2 * HOUR)], pickup_photo_count: 1, stores: st('st-nhasen') },
  { id: 'dn-2380', donation_code: 'DN-2380', items: 'Trứng gà + sữa tươi', amount_text: '40 phần', weight_kg: 9.8, portions: 40, status: 'completed', packed_at: iso(-12 * DAY), pickup_code: 'E4W9P2', expires_at: iso(-11 * DAY), completed_at: iso(-(12 * DAY - 2 * HOUR)),
    does_pickup: true, does_distribute: false, my_pickup: { share: 40, done_at: iso(-(12 * DAY - 2 * HOUR)) }, my_distribute: null, team: { pickup: [], distribute: [] },
    my_photos: [vp('vp-7', 'pickup', 'trung-ga', 12 * DAY - 2 * HOUR)], pickup_photo_count: 1, stores: st('st-anphu') },
];
export const VOL_NOTIFS = [
  { id: 'n1', type: 'ready', title: 'Hàng đã sẵn sàng', body: 'Mini-mart 24h An Phú đã đóng gói xong. Mã nhận hàng đã hiện, bạn có thể đến lấy.', ts: BASE_MS - 10 * MIN, unread: true },
  { id: 'n2', type: 'new', title: 'Có nhiệm vụ mới', body: 'Sữa tươi + sandwich trứng tại Mini-mart 24h An Phú.', ts: BASE_MS - 50 * MIN, unread: true },
  { id: 'n3', type: 'ready', title: 'Hàng đã sẵn sàng', body: 'Tiệm Bánh Mộc Miên đã đóng gói xong. Mã nhận hàng đã hiện, bạn có thể đến lấy.', ts: BASE_MS - 40 * MIN, unread: false },
  { id: 'n4', type: 'done', title: 'Hoàn thành chuyến', body: 'Cảm ơn bạn đã chuyển 11,5kg từ Siêu thị Xanh Lá Q.7.', ts: BASE_MS - 5 * DAY, unread: false },
];
export { STORES, storeById };
