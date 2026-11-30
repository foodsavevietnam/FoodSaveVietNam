// Cổng CỬA HÀNG (FOODSAVE_PARTNER.html?demo=1) · Tiệm Bánh Mộc Miên.
// Vào bằng ?demo=1 (không gọi API), sau đó thay toàn bộ dữ liệu bằng "vũ trụ" MIO và vẽ lại từng trang.
// partner-v2.js / FOODSAVE_PARTNER.html được vá TRONG TRÌNH DUYỆT (page.route) để lộ các biến đóng trong IIFE; không sửa repo.
import path from 'node:path';
import { openPage, shot, ROOT } from '../lib.mjs';
import * as X from '../data/partner-extra.mjs';

const DATA = {
  orders: X.P_ORDERS, products: X.P_PRODUCTS, complaints: X.P_COMPLAINTS, donations: X.P_DONATIONS,
  store: X.STORE_PROFILE, eta: X.ETA, chs: X.CHS, lb: X.LEADERBOARD, eco: X.ECO,
  mktSettings: X.MKT_SETTINGS, posts: X.MKT_POSTS, mktContent: X.MKT_CONTENT,
};
const PX = { WAL: X.WAL, REP: X.REP, WEEK: X.WEEK, CUST: X.CUST, V: X.VOUCHERS, CHAT: X.CHAT, FEE: X.FEE.amount, FEE_TXT: X.FEE.txt };

function patchV2(src) {
  const rep = (a, b, all = false) => {
    if (!src.includes(a)) throw new Error('Không tìm thấy đoạn vá partner-v2.js: ' + a.slice(0, 50));
    src = all ? src.split(a).join(b) : src.replace(a, b);
  };
  rep('var WAL={avail:', 'var WAL=(window.__PX&&__PX.WAL)||{avail:');
  rep('var REP={', 'var REP=(window.__PX&&__PX.REP)||{');
  rep('var WEEK=[', 'var WEEK=(window.__PX&&__PX.WEEK)||[');
  rep('var CUST=[', 'var CUST=(window.__PX&&__PX.CUST)||[');
  rep('var V=[', 'var V=(window.__PX&&__PX.V)||[');
  rep('CHAT[o.id]=DEMO?[', 'CHAT[o.id]=(window.__PX&&__PX.CHAT&&__PX.CHAT[o.id])?__PX.CHAT[o.id].slice():DEMO?[');
  rep("money(14000),'7 đơn × 2.000đ'", "money(__PX.FEE),__PX.FEE_TXT");
  rep("Giá nhãn (Xanh −20% · Vàng −50% · Đỏ −80%) do hệ thống tự áp theo hạn sử dụng.", "Giá theo nhãn Xanh · Vàng · Đỏ do hệ thống tự áp theo hạn sử dụng.", true);
  rep(`value="'+WAL.avail+'"`, `value="2.000.000"`);
  // nhãn: hiện % giảm thực tế theo giá
  rep("lN(p.l)+' · '+lD(p.l)", "lN(p.l)+' · '+(p.po?'-'+Math.round((1-p.p/p.po)*100)+'%':lD(p.l))", true);
  return src;
}
function patchHtml(src) {
  src = src.split('Mã KH: ').join('Mã CH: ');
  src = src.replace(`Phí: <strong style="color:var(--yellow);font-family:'Plus Jakarta Sans'">12%</strong>`, `Phí: <strong style="color:var(--yellow);font-family:'Plus Jakarta Sans'">2.000đ/đơn</strong>`);
  src = src.split('${lN(p.l)} · ${lD(p.l)}').join("${lN(p.l)} · -${p.po?Math.round((1-p.p/p.po)*100):0}%");
  src = src.replace(`letter-spacing:-.025em">12%</div>`, `letter-spacing:-.025em">10%</div>`);
  return src;
}

// Chạy trong trang: thay dữ liệu toàn cục rồi vẽ lại.
function applyData(D) {
  /* global ORD, PRD, COMPLAINTS, DONATIONS, CHS, LEADERBOARD, VIOLATIONS, MKT, partnerStoreProfile, partnerEtaCache, R, pg, selO, oLab */
  ORD.length = 0; D.orders.forEach((o) => ORD.push(o));
  PRD = D.products.map((p) => ({ ...p }));
  COMPLAINTS.length = 0; D.complaints.forEach((c) => COMPLAINTS.push(c));
  DONATIONS = D.donations.map((d) => ({ ...d }));
  CHS.length = 0; D.chs.forEach((c) => CHS.push(c));
  LEADERBOARD.length = 0; D.lb.forEach((r) => LEADERBOARD.push(r));
  VIOLATIONS.length = 0;
  MKT.settings = D.mktSettings; MKT.posts = D.posts; MKT.tab = 'overview'; MKT.studio = null;
  partnerStoreProfile = D.store; window.partnerStoreProfile = D.store;
  window.ECO_IMPACT = D.eco;
  for (const [uuid, data] of Object.entries(D.eta)) partnerEtaCache[uuid] = { data, at: Date.now() + 864e5, loading: false };
  const old = window.FS && window.FS.sync;
  if (old) window.FS.sync = new Proxy({}, { get(_, k) {
    if (k === 'getMarketingContent') return async () => D.mktContent;
    if (k === 'getMarketingSettings') return async () => D.mktSettings;
    if (k === 'getMarketingPosts') return async () => ({ items: D.posts });
    return old[k];
  } });
  const tb = document.getElementById('tb'); if (tb) tb.innerHTML = '';
  pg = 'dash'; selO = null; oLab = 'all'; R();
}

export default async function run() {
  const { page, ctx, errors } = await openPage('partner', '/FOODSAVE_PARTNER.html?demo=1', {
    session: { 'cookie-consent': 'accept', 'mio.demo.partner': '1' },
    storage: { 'foodsave.cookie.consent.v2': { necessary: true, analytics: false, marketing: false, savedAt: Date.now(), version: 2 } },
    init: (px) => { window.__PX = px; }, initArg: PX, clock: X.CLOCK,
  });
  await page.route('**/frontend/partner-v2.js*', async (route) => {
    const r = await route.fetch(); route.fulfill({ response: r, body: patchV2(await r.text()), contentType: 'application/javascript' });
  });
  await page.route('**/FOODSAVE_PARTNER.html*', async (route) => {
    const r = await route.fetch(); route.fulfill({ response: r, body: patchHtml(await r.text()), contentType: 'text/html; charset=utf-8' });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.waitForFunction(() => typeof R === 'function' && document.getElementById('ct') && document.getElementById('ct').innerHTML.length > 100, null, { timeout: 15000 });
  await page.addStyleTag({ content: '.v2-ic img,.v2-ph-img img{width:100%!important;height:100%!important} .toast{display:none!important}' });

  const apply = async () => { await page.evaluate(applyData, DATA); await page.waitForTimeout(400); };
  const goPg = async (p, extra = '') => { await page.evaluate(([p, extra]) => { pg = p; selO = null; oLab = 'all'; if (extra) (0, eval)(extra); R(); document.getElementById('ct').scrollTop = 0; }, [p, extra]); await page.waitForTimeout(500); };
  const openOrder = async (id) => { await page.evaluate((id) => { const i = ORD.findIndex((o) => o.id === id); pg = 'orders'; selO = i; oP = ORD[i].st; R(); }, id); await page.waitForTimeout(700); await page.evaluate(() => { const m = document.getElementById('v2msgs'); if (m) m.scrollTop = m.scrollHeight; }); };

  await apply();
  await shot(page, 'partner-01-tong-quan');

  await goPg('orders');
  await shot(page, 'partner-02-don-hang');

  await openOrder('MIO-24816');
  await shot(page, 'partner-03-chi-tiet-don-chat');

  await openOrder('MIO-24818');
  await shot(page, 'partner-04-don-san-sang-qr');

  await goPg('inv');
  await shot(page, 'partner-05-kho-hang-hsd');

  // Thêm sản phẩm: giá tự đổi theo nhãn
  await page.evaluate(() => addProd());
  await page.waitForTimeout(400);
  await page.setInputFiles('#product-img-upload', [path.join(ROOT, 'assets/food/banh-sung-bo.jpg'), path.join(ROOT, 'assets/food/banh-mi-nguyen-cam.jpg')]);
  await page.fill('#input-prod-name', 'Bánh sừng bò hạnh nhân');
  await page.fill('#input-prod-sku', '8936045120417');
  await page.selectOption('#input-prod-cat', 'Bánh ngọt / bánh tươi');
  await page.fill('#input-prod-stock', '12');
  await page.fill('#input-original-price', '45.000');
  await page.evaluate(() => updateProductPricePreview());
  const pad = (n) => String(n).padStart(2, '0');
  const dtl = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const now = new Date(X.CLOCK);
  await page.fill('#input-mfg', dtl(new Date(now.getTime() - 3 * 3600e3)));
  await page.fill('#input-exp', dtl(new Date(now.getTime() + 4 * 3600e3)));
  const vnDt = (d) => { const v = new Date(d.getTime() + 7 * 3600e3); return `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}/${v.getUTCFullYear()} ${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`; };
  // hiển thị ngày giờ kiểu Việt Nam (trình duyệt headless mặc định định dạng Mỹ AM/PM)
  await page.evaluate(([a, b]) => { for (const [id, v] of [['input-mfg', a], ['input-exp', b]]) { const el = document.getElementById(id); el.type = 'text'; el.value = v; } document.activeElement && document.activeElement.blur(); },
    [vnDt(new Date(now.getTime() - 3 * 3600e3)), vnDt(new Date(now.getTime() + 4 * 3600e3))]);
  await shot(page, 'partner-06-them-san-pham');
  await page.evaluate(() => closeM());

  await goPg('complaints');
  await shot(page, 'partner-07-khieu-nai');

  await goPg('dona');
  await shot(page, 'partner-08-tang-thuc-pham');

  await goPg('customers');
  await shot(page, 'partner-09-khach-hang');

  await goPg('promo');
  await shot(page, 'partner-10-khuyen-mai');

  await goPg('wallet');
  await shot(page, 'partner-11-vi-doi-soat');
  await page.evaluate(() => v2Withdraw());
  await shot(page, 'partner-12-rut-tien');
  await page.evaluate(() => closeM());

  await goPg('marketing', "MKT.tab='overview'");
  await shot(page, 'partner-13-marketing');
  await page.evaluate(() => mktOpenStudio('p01'));
  await page.waitForTimeout(1500);
  await shot(page, 'partner-14-marketing-ai-viet-bai');

  await goPg('rank');
  await shot(page, 'partner-15-bang-xep-hang-xanh');

  // Dự phòng: màn Thống kê · AI là giao diện chưa nối dữ liệu thật
  await goPg('ana');
  await shot(page, 'partner-zz-du-phong-thong-ke');

  if (errors.length) console.log('Lỗi trang:', [...new Set(errors)].slice(0, 8).join('\n  '));
  await ctx.close();
}
