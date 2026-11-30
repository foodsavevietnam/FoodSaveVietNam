// "Vũ trụ" dữ liệu giả MIO: một câu chuyện nhất quán cho mọi cổng (người mua, cửa hàng, tổ chức, TNV, admin).
// Tên hư cấu, không dùng thương hiệu thật. Thời gian tính tương đối theo lúc chụp.
// Tiền: số nguyên VND (field *_cents trong hệ thống MIO = VND nguyên).
import { asset, CLOCK } from '../lib.mjs';

// "Bây giờ" của câu chuyện = 17:45 hôm nay giờ VN (trùng đồng hồ cài trên mọi trang).
export const NOW = CLOCK;
const MIN = 60e3, HOUR = 3600e3, DAY = 86400e3;
export const iso = (offsetMs) => new Date(NOW + offsetMs).toISOString();
export const ago = (ms) => iso(-ms);
export const later = (ms) => iso(ms);
export const T = { MIN, HOUR, DAY };

// ---------- Cửa hàng (8) ----------
export const STORES = [
  { id: 'st-mocmien', name: 'Tiệm Bánh Mộc Miên', slug: 'moc-mien', emoji: '🥐', type: 'bakery', address: '18 Lê Văn Việt', district: 'TP. Thủ Đức', city: 'TP. Hồ Chí Minh', latitude: 10.8452, longitude: 106.7797, rating: 4.9, opening_hours: '07:00 - 22:00', owner: 'Phạm Ngọc Diệp', phone: '0903 418 226', email: 'mocmien.bakery@gmail.com', joined: 92, img: 'banh-sung-bo' },
  { id: 'st-xanhla', name: 'Siêu thị Xanh Lá Q.7', slug: 'xanh-la-q7', emoji: '🛒', type: 'supermarket', address: '102 Nguyễn Thị Thập', district: 'Quận 7', city: 'TP. Hồ Chí Minh', latitude: 10.7381, longitude: 106.7186, rating: 4.7, opening_hours: '06:30 - 22:30', owner: 'Võ Thành Long', phone: '0938 552 017', email: 'xanhla.q7@gmail.com', joined: 120, img: 'ke-rau-cu' },
  { id: 'st-nhasen', name: 'Bếp Nhà Sen', slug: 'bep-nha-sen', emoji: '🍱', type: 'restaurant', address: '45 Trần Quang Khải', district: 'Quận 1', city: 'TP. Hồ Chí Minh', latitude: 10.7915, longitude: 106.6913, rating: 4.8, opening_hours: '10:00 - 21:30', owner: 'Lê Hoài Thương', phone: '0909 731 450', email: 'bepnhasen@gmail.com', joined: 64, img: 'com-salad-dau-hu' },
  { id: 'st-vuonque', name: 'Trái Cây Vườn Quê', slug: 'vuon-que', emoji: '🍎', type: 'fruit', address: '210 Điện Biên Phủ', district: 'Bình Thạnh', city: 'TP. Hồ Chí Minh', latitude: 10.8017, longitude: 106.7121, rating: 4.6, opening_hours: '07:00 - 21:00', owner: 'Nguyễn Văn Tài', phone: '0918 225 664', email: 'vuonque.fruit@gmail.com', joined: 55, img: 'tao-do' },
  { id: 'st-phucloc', name: 'Cơm Tấm Phúc Lộc', slug: 'phuc-loc', emoji: '🍚', type: 'restaurant', address: '77 Cách Mạng Tháng 8', district: 'Quận 3', city: 'TP. Hồ Chí Minh', latitude: 10.7802, longitude: 106.6852, rating: 4.5, opening_hours: '06:00 - 20:00', owner: 'Trương Minh Phúc', phone: '0987 104 332', email: 'comtamphucloc@gmail.com', joined: 40, img: 'mon-an-nha-hang' },
  { id: 'st-anphu', name: 'Mini-mart 24h An Phú', slug: 'an-phu-24h', emoji: '🏪', type: 'convenience', address: '9 Song Hành', district: 'TP. Thủ Đức', city: 'TP. Hồ Chí Minh', latitude: 10.8021, longitude: 106.7425, rating: 4.4, opening_hours: '24/7', owner: 'Đặng Quốc Huy', phone: '0932 667 018', email: 'anphu24h@gmail.com', joined: 33, img: 'sua-tuoi' },
  { id: 'st-sakura', name: 'Sushi Hoa Anh Đào', slug: 'hoa-anh-dao', emoji: '🍣', type: 'restaurant', address: '15 Nguyễn Văn Linh', district: 'Quận 7', city: 'TP. Hồ Chí Minh', latitude: 10.7296, longitude: 106.7035, rating: 4.7, opening_hours: '11:00 - 22:00', owner: 'Hồ Gia Bảo', phone: '0976 210 845', email: 'hoaanhdao.sushi@gmail.com', joined: 21, img: 'sushi' },
  { id: 'st-ngocgia', name: 'Bánh Ngọt Ngọc Gia', slug: 'ngoc-gia', emoji: '🧁', type: 'bakery', address: '320 Võ Văn Tần', district: 'Quận 3', city: 'TP. Hồ Chí Minh', latitude: 10.7724, longitude: 106.6879, rating: 4.8, opening_hours: '08:00 - 21:00', owner: 'Mai Thùy Linh', phone: '0905 884 129', email: 'ngocgia.cake@gmail.com', joined: 18, img: 'cupcake' },
];
export const storeById = Object.fromEntries(STORES.map((s) => [s.id, s]));
export const PENDING_STORES = [
  { id: 'st-p1', name: 'Rau Sạch Đà Lạt Xanh', address: '58 Hoàng Diệu 2', district: 'TP. Thủ Đức', owner: 'Lý Thanh Hằng', phone: '0912 450 773', email: 'rausachdalat@gmail.com', created_at: ago(5 * HOUR), business_type: 'grocery' },
  { id: 'st-p2', name: 'Lò Bánh Mì Ông Bảy', address: '12 Phan Đăng Lưu', district: 'Phú Nhuận', owner: 'Huỳnh Văn Bảy', phone: '0908 331 902', email: 'lobanhmiongbay@gmail.com', created_at: ago(26 * HOUR), business_type: 'bakery' },
];

// ---------- Sản phẩm (~36) ----------
// label: green (còn hạn dài) / yellow (cận hạn) / red (sắp hết hạn)
const P = (id, store, name, cat, img, orig, price, label, hoursLeft, stock, extra = {}) => ({
  id, store_id: store, name, category: cat, image: img, original_price_cents: orig, price_cents: price, label,
  expires_at: later(hoursLeft * HOUR), stock_quantity: stock, sold_count: extra.sold ?? Math.round(stock * 2.3 + 7),
  rating: extra.rating ?? 4.7, description: extra.desc || '', estimated_weight_kg: extra.kg ?? 0.5, servings_count: extra.serv ?? 1,
  food_group: extra.fg || (['fruit', 'veggie', 'meat', 'dairy'].includes(cat) ? 'fresh' : 'ready'),
});
export const PRODUCTS = [
  P('p01', 'st-mocmien', 'Bánh sừng bò bơ Pháp (hộp 4)', 'bakery', 'banh-sung-bo', 120000, 48000, 'red', 3, 6, { desc: 'Nướng sáng nay, giòn xốp, dùng tốt nhất trong ngày.', kg: 0.4, serv: 4 }),
  P('p02', 'st-mocmien', 'Bánh mì nguyên cám ổ lớn', 'bakery', 'banh-mi-nguyen-cam', 65000, 32000, 'yellow', 20, 9, { desc: 'Bột nguyên cám, ít đường, tốt cho bữa sáng.', kg: 0.6, serv: 3 }),
  P('p03', 'st-mocmien', 'Bánh kem dâu tươi 16cm', 'sweet', 'banh-kem-dau', 320000, 160000, 'yellow', 26, 2, { desc: 'Kem tươi, dâu Đà Lạt, hợp sinh nhật nhỏ.', kg: 0.9, serv: 6 }),
  P('p04', 'st-mocmien', 'Sandwich gà nướng phô mai', 'meal', 'sandwich', 55000, 29000, 'red', 4, 8, { kg: 0.25 }),
  P('p05', 'st-mocmien', 'Panna cotta dâu (hũ 2)', 'sweet', 'panna-cotta-dau', 70000, 42000, 'green', 60, 12, { kg: 0.3, serv: 2 }),
  P('p06', 'st-xanhla', 'Rau củ hỗn hợp hữu cơ 1kg', 'veggie', 'ke-rau-cu', 89000, 45000, 'yellow', 30, 14, { kg: 1, serv: 4 }),
  P('p07', 'st-xanhla', 'Cải bó xôi Đà Lạt 500g', 'veggie', 'rau-cai-bo-xoi', 42000, 18000, 'red', 8, 11, { kg: 0.5, serv: 2 }),
  P('p08', 'st-xanhla', 'Sữa tươi thanh trùng 1L', 'dairy', 'sua-tuoi', 46000, 31000, 'yellow', 36, 20, { kg: 1 }),
  P('p09', 'st-xanhla', 'Trứng gà ta (vỉ 10)', 'dairy', 'trung-ga', 52000, 39000, 'green', 120, 18, { kg: 0.6, serv: 5 }),
  P('p10', 'st-xanhla', 'Thịt bò Úc thăn lát 300g', 'meat', 'thit-tuoi', 189000, 99000, 'red', 10, 5, { kg: 0.3, serv: 2 }),
  P('p11', 'st-xanhla', 'Phô mai bánh tròn 200g', 'dairy', 'pho-mai', 135000, 81000, 'green', 160, 7, { kg: 0.2, serv: 4 }),
  P('p12', 'st-nhasen', 'Cơm salad đậu hũ sốt mè', 'meal', 'com-salad-dau-hu', 75000, 35000, 'red', 2, 7, { desc: 'Suất chay đủ chất, nấu trong ngày.', kg: 0.45 }),
  P('p13', 'st-nhasen', 'Bún trộn rau thảo mộc', 'meal', 'bun-tron-rau', 65000, 32000, 'red', 3, 6, { kg: 0.4 }),
  P('p14', 'st-nhasen', 'Salad rau củ nướng', 'meal', 'salad-rau-cu', 69000, 41000, 'yellow', 12, 8, { kg: 0.35 }),
  P('p15', 'st-nhasen', 'Set cơm nhà 3 món', 'meal', 'mon-an-nha-hang', 120000, 59000, 'red', 2.5, 4, { kg: 0.7, serv: 2 }),
  P('p16', 'st-vuonque', 'Táo đỏ Mỹ 1kg', 'fruit', 'tao-do', 98000, 59000, 'yellow', 48, 16, { kg: 1, serv: 5 }),
  P('p17', 'st-vuonque', 'Táo Envy hộp 4 trái', 'fruit', 'tao', 140000, 98000, 'green', 140, 10, { kg: 0.9, serv: 4 }),
  P('p18', 'st-vuonque', 'Giỏ rau củ chợ sáng', 'veggie', 'cho-rau-cu', 110000, 49000, 'red', 9, 6, { kg: 2, serv: 6 }),
  P('p19', 'st-phucloc', 'Cơm tấm sườn bì chả', 'meal', 'mon-an-nha-hang', 60000, 30000, 'red', 3, 10, { kg: 0.5 }),
  P('p20', 'st-phucloc', 'Mì xào hải sản', 'meal', 'mi-xao', 70000, 38000, 'red', 2, 5, { kg: 0.45 }),
  P('p21', 'st-phucloc', 'Gạo ngũ cốc trộn 2kg', 'other', 'gao-ngu-coc', 120000, 84000, 'green', 400, 9, { kg: 2, serv: 16 }),
  P('p22', 'st-anphu', 'Sữa tươi ít đường (lốc 4)', 'drink', 'sua-tuoi', 36000, 25000, 'yellow', 30, 24, { kg: 0.8 }),
  P('p23', 'st-anphu', 'Sandwich trứng mayonnaise', 'meal', 'sandwich', 35000, 19000, 'red', 5, 9, { kg: 0.2 }),
  P('p24', 'st-anphu', 'Trứng gà công nghiệp vỉ 6', 'dairy', 'trung-ga', 28000, 21000, 'green', 150, 30, { kg: 0.36 }),
  P('p25', 'st-sakura', 'Sushi cá hồi mix 12 miếng', 'meal', 'sushi', 210000, 99000, 'red', 2, 4, { desc: 'Cá hồi Na Uy, làm lúc 17h, dùng trong tối nay.', kg: 0.4, serv: 2 }),
  P('p26', 'st-sakura', 'Mì Ý sốt cà chua bò bằm', 'meal', 'mi-y', 95000, 52000, 'yellow', 10, 6, { kg: 0.45 }),
  P('p27', 'st-sakura', 'Pizza hải sản 9 inch', 'meal', 'pizza', 169000, 85000, 'red', 3, 3, { kg: 0.6, serv: 3 }),
  P('p28', 'st-ngocgia', 'Cupcake kem dâu (hộp 6)', 'sweet', 'cupcake', 150000, 69000, 'yellow', 22, 8, { kg: 0.5, serv: 6 }),
  P('p29', 'st-ngocgia', 'Bánh kem mini 12cm', 'sweet', 'banh-kem-dau', 210000, 115000, 'yellow', 28, 3, { kg: 0.6, serv: 4 }),
  P('p30', 'st-ngocgia', 'Panna cotta xoài', 'sweet', 'panna-cotta-dau', 39000, 25000, 'green', 72, 15, { kg: 0.15 }),
  P('p31', 'st-xanhla', 'Mì Ý khô nguyên cám 500g', 'other', 'mi-y', 58000, 44000, 'green', 900, 22, { kg: 0.5, serv: 5 }),
  P('p32', 'st-vuonque', 'Salad trái cây tươi', 'fruit', 'salad-rau-cu', 49000, 25000, 'red', 4, 7, { kg: 0.3 }),
  P('p33', 'st-mocmien', 'Bánh mì sandwich lát', 'bakery', 'banh-mi-nguyen-cam', 38000, 24000, 'green', 70, 14, { kg: 0.4, serv: 6 }),
  P('p34', 'st-nhasen', 'Canh rau củ thanh đạm', 'meal', 'bun-tron-rau', 45000, 22000, 'red', 3, 6, { kg: 0.5 }),
  P('p35', 'st-anphu', 'Phô mai lát (gói 10)', 'dairy', 'pho-mai', 62000, 47000, 'green', 200, 12, { kg: 0.2 }),
  P('p36', 'st-phucloc', 'Rau cải luộc + trứng', 'meal', 'rau-cai-bo-xoi', 35000, 18000, 'red', 2, 8, { kg: 0.35 }),
];
export const productById = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
export const imgUrl = (p) => asset(p.image);

// ---------- Người mua ----------
export const BUYER = {
  id: 'cu-minhanh', full_name: 'Nguyễn Minh Anh', email: 'minhanh.ng@gmail.com', phone: '0912 345 678',
  points: 128, rank: 'Bạc', avatar: 'chan-dung-nu',
  address: '24 Nguyễn Hữu Cảnh, Phường 22, Bình Thạnh, TP. Hồ Chí Minh',
};
const BUYER_NAMES = ['Trần Quốc Bảo', 'Lê Thị Thu Hà', 'Phạm Gia Huy', 'Võ Ngọc Trâm', 'Đỗ Minh Tuấn', 'Bùi Thanh Tâm', 'Hoàng Mai Anh', 'Ngô Đức Thịnh',
  'Đinh Khánh Linh', 'Trịnh Bảo Ngọc', 'Lý Hoàng Nam', 'Phan Thùy Dung', 'Vũ Quang Khải', 'Tạ Như Ý', 'Châu Minh Khang', 'Kiều Phương Thảo', 'Lâm Tấn Phát',
  'Mạc Thu Trang', 'Quách Gia Hân', 'Từ Hải Đăng', 'Hà Thanh Vân', 'La Minh Châu', 'Âu Thế Vinh', 'Cao Ngọc Hân', 'Dương Thùy Chi', 'Giang Bảo Long',
  'Hứa Kim Ngân', 'Khổng Đức Anh', 'Lục Mỹ Duyên', 'Mã Thiên Ân', 'Nghiêm Khánh Vy', 'Ông Văn Lợi', 'Phùng Hải Yến', 'Sầm Quốc Việt', 'Tô Hoài An',
  'Ung Thị Mỹ', 'Văn Tuấn Kiệt', 'Yên Ngọc Bích', 'Lưu Thanh Sơn'];
const PROV = ['google', 'email', 'phone', 'google', 'email', 'google'];
export const BUYERS = [
  { id: BUYER.id, full_name: BUYER.full_name, email: BUYER.email, phone: '0912345678', provider: 'google', points: 128, rank: 'Bạc', orders_total: 23, orders_completed: 21, orders_cancelled: 1, last_sign_in_at: ago(12 * MIN), created_at: ago(64 * DAY), status: 'active', red_banned: false },
  ...BUYER_NAMES.map((n, i) => {
    const slug = n.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().split(' ');
    const total = 3 + ((i * 7) % 26);
    const cancelled = i % 9 === 3 ? 4 : i % 5 === 0 ? 1 : 0;
    return {
      id: 'cu-' + (i + 1), full_name: n, email: `${slug.at(-1)}.${slug[0]}${i + 3}@gmail.com`, phone: `09${String(10000000 + i * 7919337).slice(0, 8)}`,
      provider: PROV[i % PROV.length], points: i % 9 === 3 ? 42 : 80 + ((i * 13) % 90), rank: i % 9 === 3 ? 'Cần cải thiện' : ['Đồng', 'Bạc', 'Vàng'][i % 3],
      orders_total: total, orders_completed: Math.max(0, total - cancelled - (i % 4 === 0 ? 1 : 0)), orders_cancelled: cancelled,
      last_sign_in_at: ago((i + 1) * 47 * MIN), created_at: ago((10 + i * 3) * DAY), status: i === 17 ? 'suspended' : 'active', red_banned: i % 9 === 3,
    };
  }),
];

// ---------- Đơn hàng ----------
// Đơn chính của Minh Anh: #MIO-24816 (Mộc Miên, đã thanh toán, chờ lấy, có QR)
const O = (id, num, store, cust, items, status, pay, createdAgoMin, extra = {}) => {
  const sub = items.reduce((s, [pid, q]) => s + productById[pid].price_cents * q, 0);
  const discount = extra.discount || 0;
  const created = ago(createdAgoMin * MIN);
  return {
    id, order_number: num, store_id: store, customer_id: cust.id, customer_name: cust.full_name, customer_phone: cust.phone,
    status, payment_status: pay, payment_method: extra.method || 'momo',
    subtotal_cents: sub, discount_cents: discount, platform_fee_cents: 0, total_cents: sub - discount, voucher_code: extra.voucher || null,
    policy_label: extra.label || productById[items[0][0]].label,
    created_at: created, paid_at: pay === 'paid' ? ago((createdAgoMin - 2) * MIN) : null,
    pay_deadline: later(10 * MIN), pickup_deadline: extra.pickupIn != null ? later(extra.pickupIn * MIN) : ago((createdAgoMin - 120) * MIN),
    completed_at: status === 'completed' ? ago((createdAgoMin - 50) * MIN) : null,
    qr_code: extra.qr || null, distance_km: extra.km ?? null, cancel_reason: extra.cancelReason || null, cancelled_by: extra.cancelledBy || null,
    settlement_status: status === 'completed' ? 'settled' : 'pending',
    order_items: items.map(([pid, q]) => ({ product_id: pid, product_name: productById[pid].name, quantity: q, unit_price_cents: productById[pid].price_cents })),
    stores: { id: store, name: storeById[store].name, emoji: storeById[store].emoji, address: storeById[store].address + ', ' + storeById[store].district },
  };
};
const MA = { id: BUYER.id, full_name: BUYER.full_name, phone: '0912345678' };
const cust = (i) => BUYERS[i];
export const ORDERS = [
  O('o-24816', 'MIO-24816', 'st-mocmien', MA, [['p01', 1], ['p02', 1]], 'confirmed', 'paid', 18, { qr: 'MIO24816-K7Q2', pickupIn: 95, km: 2.4, voucher: 'XANHMOINGAY', discount: 8000 }),
  O('o-24809', 'MIO-24809', 'st-nhasen', MA, [['p12', 2]], 'ready', 'paid', 55, { qr: 'MIO24809-P3D8', pickupIn: 40, km: 3.1 }),
  O('o-24770', 'MIO-24770', 'st-xanhla', MA, [['p06', 1], ['p08', 2]], 'completed', 'paid', 2 * 1440 + 30),
  O('o-24702', 'MIO-24702', 'st-vuonque', MA, [['p16', 1]], 'completed', 'paid', 4 * 1440 + 200),
  O('o-24655', 'MIO-24655', 'st-sakura', MA, [['p25', 1]], 'completed', 'paid', 6 * 1440 + 90),
  O('o-24610', 'MIO-24610', 'st-phucloc', MA, [['p19', 2]], 'cancelled', 'refunded', 8 * 1440, { cancelReason: 'Khách đổi lịch, hủy trước giờ lấy', cancelledBy: 'customer' }),
  // đơn của khách khác (cho cửa hàng + admin)
  O('o-24821', 'MIO-24821', 'st-mocmien', cust(1), [['p04', 2]], 'pending', 'paid', 4, { qr: 'MIO24821-A9F1', pickupIn: 110, km: 1.2 }),
  O('o-24820', 'MIO-24820', 'st-mocmien', cust(2), [['p03', 1]], 'pending', 'paid', 7, { qr: 'MIO24820-H2L5', pickupIn: 150, km: 4.8 }),
  O('o-24818', 'MIO-24818', 'st-mocmien', cust(3), [['p05', 2], ['p33', 1]], 'ready', 'paid', 32, { qr: 'MIO24818-Z6R3', pickupIn: 25, km: 0.9 }),
  O('o-24812', 'MIO-24812', 'st-mocmien', cust(4), [['p01', 1]], 'completed', 'paid', 140),
  O('o-24806', 'MIO-24806', 'st-mocmien', cust(5), [['p02', 2]], 'no_show', 'paid', 300),
  O('o-24799', 'MIO-24799', 'st-mocmien', cust(6), [['p33', 2]], 'completed', 'paid', 380),
  O('o-24822', 'MIO-24822', 'st-xanhla', cust(7), [['p07', 2], ['p09', 1]], 'awaiting_payment', 'unpaid', 2),
  O('o-24819', 'MIO-24819', 'st-sakura', cust(8), [['p25', 1], ['p27', 1]], 'confirmed', 'paid', 15, { pickupIn: 70, km: 5.6 }),
  O('o-24817', 'MIO-24817', 'st-nhasen', cust(9), [['p13', 1], ['p15', 1]], 'ready', 'paid', 26, { pickupIn: 30, km: 1.7 }),
  O('o-24815', 'MIO-24815', 'st-phucloc', cust(10), [['p19', 3]], 'completed', 'paid', 75),
  O('o-24814', 'MIO-24814', 'st-vuonque', cust(11), [['p18', 1]], 'completed', 'paid', 98),
  O('o-24813', 'MIO-24813', 'st-ngocgia', cust(12), [['p28', 1]], 'confirmed', 'paid', 110, { pickupIn: 50, km: 3.3 }),
  O('o-24811', 'MIO-24811', 'st-anphu', cust(13), [['p23', 2], ['p22', 1]], 'completed', 'paid', 160),
  O('o-24810', 'MIO-24810', 'st-xanhla', cust(14), [['p10', 1]], 'cancelled', 'refunded', 200, { cancelReason: 'Quá hạn thanh toán', cancelledBy: 'system' }),
  O('o-24808', 'MIO-24808', 'st-sakura', cust(15), [['p26', 2]], 'completed', 'paid', 240),
  O('o-24807', 'MIO-24807', 'st-nhasen', cust(16), [['p14', 1]], 'no_show', 'paid', 290),
  O('o-24805', 'MIO-24805', 'st-ngocgia', cust(17), [['p29', 1]], 'completed', 'paid', 320),
  O('o-24804', 'MIO-24804', 'st-phucloc', cust(18), [['p20', 2]], 'completed', 'paid', 350),
  O('o-24803', 'MIO-24803', 'st-anphu', cust(19), [['p24', 2]], 'completed', 'paid', 400),
  O('o-24802', 'MIO-24802', 'st-vuonque', cust(20), [['p32', 2]], 'completed', 'paid', 430),
  O('o-24801', 'MIO-24801', 'st-xanhla', cust(21), [['p11', 1], ['p08', 1]], 'completed', 'paid', 470),
  O('o-24800', 'MIO-24800', 'st-sakura', cust(22), [['p25', 2]], 'completed', 'paid', 520),
  O('o-24798', 'MIO-24798', 'st-nhasen', cust(23), [['p12', 1]], 'completed', 'paid', 600),
  O('o-24797', 'MIO-24797', 'st-mocmien', cust(24), [['p04', 1], ['p01', 1]], 'completed', 'paid', 680),
];
export const orderById = Object.fromEntries(ORDERS.map((o) => [o.id, o]));

// Chat của đơn chính
export const MESSAGES = {
  'o-24816': [
    { id: 'm1', sender_role: 'system', body: 'Đơn đã thanh toán. Mã nhận hàng đã sẵn sàng.', created_at: ago(16 * MIN) },
    { id: 'm2', sender_role: 'customer', body: 'Chào shop, khoảng 18h mình ghé lấy được không ạ?', created_at: ago(14 * MIN) },
    { id: 'm3', sender_role: 'store', body: 'Dạ được ạ, tiệm giữ bánh ở quầy, chị đưa mã QR là nhận liền nha 🥐', created_at: ago(12 * MIN) },
    { id: 'm4', sender_role: 'customer', body: 'Cảm ơn shop nhiều!', created_at: ago(11 * MIN) },
  ],
};

// ---------- Khiếu nại ----------
export const COMPLAINTS = [
  { id: 'kn-031', code: 'KN-031', order_id: 'o-24770', order_number: 'MIO-24770', store_id: 'st-xanhla', customer: BUYER.full_name, customer_id: BUYER.id,
    reason_code: 'quality', issue: 'Sữa tươi bị chua dù còn hạn 1 ngày, hộp hơi phồng.', image_urls: [asset('sua-tuoi'), asset('ke-rau-cu')],
    status: 'in_review', store_response: 'Cửa hàng kiểm tra lô sữa, đúng là bảo quản lạnh bị gián đoạn. Đề nghị admin hoàn tiền phần sữa cho khách.',
    response_due_at: later(10 * HOUR), refund_cents: 0, total_cents: 107000, created_at: ago(20 * HOUR) },
  { id: 'kn-030', code: 'KN-030', order_id: 'o-24812', order_number: 'MIO-24812', store_id: 'st-mocmien', customer: cust(4).full_name, customer_id: cust(4).id,
    reason_code: 'missing_item', issue: 'Thiếu 1 bánh sừng bò trong hộp 4.', image_urls: [asset('banh-sung-bo')], status: 'open',
    store_response: null, response_due_at: later(20 * HOUR), refund_cents: 0, total_cents: 48000, created_at: ago(2 * HOUR) },
  { id: 'kn-029', code: 'KN-029', order_id: 'o-24808', order_number: 'MIO-24808', store_id: 'st-sakura', customer: cust(15).full_name, customer_id: cust(15).id,
    reason_code: 'wrong_item', issue: 'Nhận mì Ý sốt kem thay vì sốt cà chua.', image_urls: [asset('mi-y')], status: 'in_review',
    store_response: 'Bếp nhầm món. Tiệm đồng ý hoàn một phần 50%.', response_due_at: later(6 * HOUR), refund_cents: 0, total_cents: 104000, created_at: ago(9 * HOUR) },
  { id: 'kn-027', code: 'KN-027', order_id: 'o-24801', order_number: 'MIO-24801', store_id: 'st-xanhla', customer: cust(21).full_name, customer_id: cust(21).id,
    reason_code: 'quality', issue: 'Phô mai bị dập vỏ.', image_urls: [asset('pho-mai')], status: 'resolved', decision: 'refund_partial', refund_cents: 30000,
    store_response: 'Đồng ý hoàn 30.000đ.', total_cents: 112000, created_at: ago(3 * DAY) },
  { id: 'kn-025', code: 'KN-025', order_id: 'o-24798', order_number: 'MIO-24798', store_id: 'st-nhasen', customer: cust(23).full_name, customer_id: cust(23).id,
    reason_code: 'quality', issue: 'Cơm hơi nguội khi nhận.', image_urls: [asset('com-salad-dau-hu')], status: 'rejected', decision: 'reject', refund_cents: 0,
    store_response: 'Khách đến muộn 50 phút so với giờ hẹn.', total_cents: 35000, created_at: ago(4 * DAY) },
];

// ---------- Tổ chức từ thiện, TNV, lô tặng ----------
export const CHARITIES = [
  { id: 'ch-binhan', name: 'Mái ấm Bình An', address: '25 Nguyễn Hữu Thọ, Quận 7', rep: 'Nguyễn Thu Hà', phone: '0283 775 1206', email: 'maiambinhan@gmail.com', latitude: 10.7404, longitude: 106.7004, beneficiaries: 86 },
  { id: 'ch-huongduong', name: 'Nhà mở Hướng Dương', address: '112 Lê Đức Thọ, Gò Vấp', rep: 'Trần Văn Lực', phone: '0283 894 5521', email: 'nhamohuongduong@gmail.com', latitude: 10.8402, longitude: 106.6693, beneficiaries: 54 },
  { id: 'ch-comsaigon', name: 'Bếp Cơm Yêu Thương Sài Gòn', address: '8 Phạm Thế Hiển, Quận 8', rep: 'Lâm Ngọc Mai', phone: '0283 855 0912', email: 'bepcomyeuthuong@gmail.com', latitude: 10.7461, longitude: 106.6588, beneficiaries: 140 },
];
export const PENDING_CHARITIES = [
  { id: 'ch-p1', name: 'Quỹ Bữa Sáng Học Trò', address: '40 Tô Ký, Quận 12', rep: 'Đào Minh Nhật', phone: '0908 115 640', email: 'buasanghoctro@gmail.com', created_at: ago(7 * HOUR) },
];
export const VOLUNTEERS = [
  { id: 'v-khoa', name: 'Trần Minh Khoa', phone: '0901 234 567', email: 'khoa.tran@gmail.com', charity: 'ch-binhan', duty: 'both', vehicle: 'Xe máy + thùng giữ nhiệt', zones: ['Quận 7', 'TP. Thủ Đức'], runs: 18, kg: 42.5, rating: 4.9, status: 'active', lat: 10.8102, lng: 106.7512, joined: '12/03/2026' },
  { id: 'v-mai', name: 'Lê Ngọc Mai', phone: '0907 654 321', email: 'ngocmai.le@gmail.com', charity: 'ch-binhan', duty: 'distribute', vehicle: 'Xe máy', zones: ['Quận 7'], runs: 12, kg: 28, rating: 5, status: 'active', lat: 10.7445, lng: 106.7121, joined: '05/04/2026' },
  { id: 'v-dat', name: 'Phan Tiến Đạt', phone: '0935 118 024', email: 'tiendat.phan@gmail.com', charity: 'ch-binhan', duty: 'pickup', vehicle: 'Ô tô 4 chỗ', zones: ['Quận 1', 'Quận 3'], runs: 9, kg: 61.2, rating: 4.8, status: 'active', lat: 10.7795, lng: 106.6932, joined: '20/06/2026' },
  { id: 'v-ngan', name: 'Hồ Thanh Ngân', phone: '0976 432 118', email: 'thanhngan.ho@gmail.com', charity: 'ch-binhan', duty: 'both', vehicle: 'Xe máy', zones: ['Bình Thạnh'], runs: 6, kg: 14.8, rating: 4.9, status: 'active', lat: 10.8044, lng: 106.7089, joined: '02/09/2026' },
  { id: 'v-quan', name: 'Vương Minh Quân', phone: '0918 707 336', email: 'minhquan.vuong@gmail.com', charity: 'ch-huongduong', duty: 'pickup', vehicle: 'Xe máy', zones: ['Gò Vấp'], runs: 15, kg: 33.4, rating: 4.7, status: 'active', lat: 10.8312, lng: 106.6801, joined: '18/05/2026' },
  { id: 'v-tien', name: 'Lạc Thủy Tiên', phone: '0989 220 571', email: 'thuytien.lac@gmail.com', charity: 'ch-comsaigon', duty: 'distribute', vehicle: 'Xe đạp điện', zones: ['Quận 8'], runs: 21, kg: 39.9, rating: 5, status: 'inactive', lat: 10.7498, lng: 106.6623, joined: '30/01/2026' },
];
// Lô tặng: DN-2401 là sợi chỉ chính (Mộc Miên → Mái ấm Bình An → TNV Khoa)
const D = (id, code, store, charity, items, portions, kg, urgency, status, createdAgoH, extra = {}) => ({
  id, code, donation_code: code, store_id: store, charity_id: charity, items, portions, weight_kg: kg, urgency, status,
  created_at: ago(createdAgoH * HOUR), volunteer_id: extra.vol || null, note: extra.note || '', completed_at: extra.done ? ago(extra.done * HOUR) : null,
  pickup_start: extra.ps || '17:30', pickup_end: extra.pe || '19:00', img: extra.img || 'banh-mi-nguyen-cam',
});
export const DONATIONS = [
  D('dn-2401', 'DN-2401', 'st-mocmien', 'ch-binhan', 'Bánh mì nguyên cám + bánh sừng bò', 24, 6.5, 'red', 'in_route', 2, { vol: 'v-khoa', note: 'Nhận trước 19:00 tại quầy chính', img: 'banh-mi-nguyen-cam' }),
  D('dn-2402', 'DN-2402', 'st-xanhla', 'ch-binhan', 'Rau củ hữu cơ theo mùa', 36, 18, 'yellow', 'accepted', 3, { vol: 'v-mai', img: 'ke-rau-cu' }),
  D('dn-2403', 'DN-2403', 'st-nhasen', null, 'Cơm chay đóng hộp', 20, 9, 'red', 'open', 0.4, { note: 'Bếp nấu dư 20 suất, cần nhận trong 2 giờ', img: 'com-salad-dau-hu' }),
  D('dn-2399', 'DN-2399', 'st-phucloc', 'ch-comsaigon', 'Cơm tấm + canh', 30, 15, 'red', 'completed', 26, { vol: 'v-tien', done: 23, img: 'mon-an-nha-hang' }),
  D('dn-2397', 'DN-2397', 'st-vuonque', 'ch-huongduong', 'Táo + trái cây tươi', 40, 12, 'yellow', 'completed', 50, { vol: 'v-quan', done: 46, img: 'tao-do' }),
  D('dn-2395', 'DN-2395', 'st-anphu', 'ch-binhan', 'Sữa tươi + trứng gà', 48, 14.4, 'yellow', 'completed', 74, { vol: 'v-dat', done: 70, img: 'sua-tuoi' }),
  D('dn-2393', 'DN-2393', 'st-ngocgia', 'ch-binhan', 'Bánh ngọt các loại', 30, 4.2, 'red', 'completed', 98, { vol: 'v-ngan', done: 95, img: 'cupcake' }),
  D('dn-2390', 'DN-2390', 'st-sakura', null, 'Cơm cuộn rong biển', 12, 2.4, 'red', 'cancelled', 120, { note: 'Không có tổ chức nhận kịp, cửa hàng hủy lô', img: 'sushi' }),
];
export const NEEDS = [
  { id: 'nd-1', charity_id: 'ch-binhan', title: 'Bữa tối cho 40 em nhỏ', portions: 40, need_by: later(6 * HOUR), status: 'open', matched: 24, created_at: ago(5 * HOUR), category: 'meal' },
  { id: 'nd-2', charity_id: 'ch-comsaigon', title: 'Rau củ nấu bếp ăn tập thể', portions: 120, need_by: later(30 * HOUR), status: 'open', matched: 36, created_at: ago(20 * HOUR), category: 'veggie' },
  { id: 'nd-3', charity_id: 'ch-huongduong', title: 'Sữa cho người già', portions: 50, need_by: later(48 * HOUR), status: 'matched', matched: 50, created_at: ago(40 * HOUR), category: 'dairy' },
  { id: 'nd-4', charity_id: 'ch-binhan', title: 'Bánh ngọt cho buổi sinh hoạt', portions: 30, need_by: ago(20 * HOUR), status: 'matched', matched: 30, created_at: ago(70 * HOUR), category: 'bakery' },
];

// ---------- Tài chính ----------
export const WALLETS = { escrow: 1842000, platform_revenue: 3264000, charity_pool: 915000, stores_total: 48620000 };
export const WITHDRAWALS = [
  { id: 'wd-1', store_id: 'st-mocmien', amount_cents: 4200000, status: 'requested', bank_name: 'Techcombank', account_last4: '5678', account_holder: 'PHAM NGOC DIEP', created_at: ago(3 * HOUR) },
  { id: 'wd-2', store_id: 'st-xanhla', amount_cents: 12500000, status: 'approved', bank_name: 'Vietcombank', account_last4: '4321', account_holder: 'VO THANH LONG', created_at: ago(20 * HOUR) },
  { id: 'wd-3', store_id: 'st-sakura', amount_cents: 6800000, status: 'processing', bank_name: 'ACB', account_last4: '9087', account_holder: 'HO GIA BAO', created_at: ago(30 * HOUR) },
  { id: 'wd-4', store_id: 'st-nhasen', amount_cents: 3150000, status: 'paid', bank_name: 'MB Bank', account_last4: '1122', account_holder: 'LE HOAI THUONG', txn: 'FT26327845510', created_at: ago(3 * DAY) },
  { id: 'wd-5', store_id: 'st-phucloc', amount_cents: 2400000, status: 'failed', bank_name: 'BIDV', account_last4: '7766', account_holder: 'TRUONG MINH PHUC', created_at: ago(4 * DAY), reason: 'Ngân hàng trả về: sai tên chủ tài khoản' },
  { id: 'wd-6', store_id: 'st-anphu', amount_cents: 900000, status: 'rejected', bank_name: 'VPBank', account_last4: '3301', account_holder: 'DANG QUOC HUY', created_at: ago(5 * DAY), reason: 'Số dư khả dụng chưa đủ sau đối soát' },
];

// ---------- Tác động ----------
export const IMPACT = {
  platform: { food_saved_kg: 4826, co2_avoided_kg: 12065, meals_equivalent: 9652, water_saved_liters: 1930400, completed_orders: 3418, completed_donations: 286, stores: 8, charities: 3 },
  monthly: [ // 6 tháng gần nhất
    { label: 'T6', food_saved_kg: 410, co2_avoided_kg: 1025, meals_equivalent: 820 },
    { label: 'T7', food_saved_kg: 560, co2_avoided_kg: 1400, meals_equivalent: 1120 },
    { label: 'T8', food_saved_kg: 690, co2_avoided_kg: 1725, meals_equivalent: 1380 },
    { label: 'T9', food_saved_kg: 845, co2_avoided_kg: 2112, meals_equivalent: 1690 },
    { label: 'T10', food_saved_kg: 1030, co2_avoided_kg: 2575, meals_equivalent: 2060 },
    { label: 'T11', food_saved_kg: 1291, co2_avoided_kg: 3228, meals_equivalent: 2582 },
  ],
  buyer: { food_saved_kg: 18.4, co2_avoided_kg: 46, meals_equivalent: 37, water_saved_liters: 7360, money_saved_cents: 1286000, completed_orders: 21 },
};

export const ADMIN = { id: 'ad-trang', full_name: 'Lê Thu Trang', email: 'foodsavevietnam@gmail.com', role: 'admin', status: 'active' };
export const ADMIN2 = { id: 'ad-khang', full_name: 'Đoàn Minh Khang', email: 'khang.ops@mio.vn' };
