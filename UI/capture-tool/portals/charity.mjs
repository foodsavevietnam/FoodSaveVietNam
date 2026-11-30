// Cổng TỔ CHỨC từ thiện (FOODSAVE_CHARITY.html) · desktop 1600×900 @2x · Mái ấm Bình An.
// Bật chế độ không cần máy chủ bằng sessionStorage, rồi thay toàn bộ dữ liệu bằng "vũ trụ" MIO.
import { openPage, shot } from '../lib.mjs';
import * as X from '../data/charity-extra.mjs';
import { CHARITIES } from '../data/universe.mjs';

const DATA = {
  profile: X.CHARITY_PROFILE, donations: X.CHARITY_DONATIONS, volunteers: X.CHARITY_VOLUNTEERS, bene: X.BENEFICIARIES,
  reports: X.REPORTS, gallery: X.GALLERY, notifs: X.NOTIFS, total: X.IMPACT_TOTAL, month: X.IMPACT_MONTH,
  needs: X.MATCH_NEEDS, plans: X.MATCH_PLANS, live: X.LIVE_ROWS,
  stores: X.MAP_STORES.map((s) => ({ name: s.name, emoji: s.emoji, lat: s.latitude, lng: s.longitude })),
  home: { name: CHARITIES[0].name, lat: CHARITIES[0].latitude, lng: CHARITIES[0].longitude },
};

// Chạy trong trang: nạp dữ liệu, vá vài chuỗi cố định lệch thời gian/thương hiệu.
function inject(d) {
  window.charityProfile = d.profile; charityProfile = d.profile;
  DONATIONS.splice(0, DONATIONS.length, ...d.donations);
  VOLUNTEERS.splice(0, VOLUNTEERS.length, ...d.volunteers);
  BENEFICIARIES.splice(0, BENEFICIARIES.length, ...d.bene); BEN_LOADED = true;
  REPORTS.splice(0, REPORTS.length, ...d.reports);
  GALLERY.splice(0, GALLERY.length, ...d.gallery);
  NOTIFS = d.notifs;
  window.ECO_IMPACT = { charity: { totals: d.total } };

  const swap = (fn, pairs, pre) => function () {
    if (pre) pre(true);
    let html = fn.apply(this, arguments);
    if (pre) pre(false);
    for (const [a, b] of pairs) html = html.split(a).join(b);
    return html;
  };
  // Tổng quan: số liệu "tháng này" dùng số tháng, không dùng số cộng dồn
  window.pDash = swap(pDash, [
    ['+18% vs T4/2026', '+14% so với T10/2026'],
    ['Báo cáo ESG T5/2026 đang hoàn thiện', 'Báo cáo ESG T11/2026 đang hoàn thiện'],
    ['vào ngày 5/6', 'vào ngày 5/12'],
  ], (on) => { window.ECO_IMPACT = { charity: { totals: on ? d.month : d.total } }; });
  window.charityProfileInitials = () => 'BA';
  window.inboxDetail = swap(inboxDetail, [['Còn 0 phút', 'Đã giao trước hạn']]);
  const css = document.createElement('style');
  css.textContent = '.charity-live-map{height:470px!important}.mio-tt{font:800 11px/1.2 Inter,sans-serif!important;padding:3px 8px!important;border-radius:8px!important;color:#14532d!important}';
  document.head.appendChild(css);
  window.pReports = swap(pReports, [
    ['Tập đoàn ABC Holdings', 'Công ty CP Thực phẩm An Khang'], ['csr@abc.com', 'csr@ankhangfood.vn'],
    ['Tải báo cáo T5', 'Tải báo cáo T10'],
  ]);
  window.pImpact = swap(pImpact, [
    ['Cửa hàng thực phẩm đóng góp 32%', 'Tiệm Bánh Mộc Miên đóng góp 32%'],
    ['Q.2 và Q.5 có nhiều', 'Quận 4 và Nhà Bè có nhiều'],
  ]);
  // Tuyến hôm nay: theo đúng các lô đang chạy
  const stop = (cls, when, title, sub, now) => `<div class="route-stop ${cls}"><div style="font-size:11px;color:${now ? 'var(--rose)' : 'var(--muted)'};font-weight:${now ? 800 : 700};text-transform:uppercase;letter-spacing:.04em">${now ? '<i class="ti ti-clock"></i> ' : ''}${when}</div><div style="font-family:'Plus Jakarta Sans';font-size:14px;font-weight:900;color:var(--green-950)">${title}</div><div style="font-size:11.5px;color:var(--muted);font-weight:600">${sub}</div></div>`;
  const timeline = '<div class="route-timeline">' + [
    stop('done', '16:50 · ĐÃ XONG', 'Tiệm Bánh Mộc Miên đóng gói xong', '🥐 24 phần · DN-2401'),
    stop('', '17:20 · ĐANG ĐI', 'TNV Khoa tới Tiệm Bánh Mộc Miên', '18 Lê Văn Việt, TP. Thủ Đức · mã K7Q2M9', true),
    stop('', '18:05 · CHỜ', 'Siêu thị Xanh Lá Q.7', '🥬 36 phần rau củ · TNV Mai · DN-2402'),
    stop('', '18:40 · CHỜ', 'Mini-mart 24h An Phú', '🥛 20 sản phẩm · đội Khoa + Đạt · DN-2406'),
    stop('', '19:30 · CHỜ', 'Về Mái ấm Bình An · phát 84 suất', '25 Nguyễn Hữu Thọ, Quận 7'),
  ].join('') + '</div>';
  const oRoutes = pRoutes;
  window.pRoutes = function () { const h = oRoutes(); return h.replace(/<div class="route-timeline">[\s\S]*?<\/div>\s*<\/div>\s*<\/div><\/div>/, timeline + '</div></div>'); };

  // Ghép đơn: thay cổng API của chế độ không máy chủ bằng dữ liệu nhu cầu/phương án
  const base = window.FS.sync;
  window.FS.sync = new Proxy({}, { get(_, k) {
    if (k === 'request') return async (path) => {
      if (/\/plans$/.test(path)) return d.plans;
      if (path === '/matching/needs') return d.needs;
      if (path === '/charity/volunteers/live') return d.live;
      return { items: [] };
    };
    return base[k];
  } });
  charityLiveRows = d.live;
  window.__MIO_MAP_EXTRA = d;
}

// Thêm điểm cửa hàng, mái ấm và đường đi của Khoa lên bản đồ Leaflet đang mở.
function drawExtras() {
  const d = window.__MIO_MAP_EXTRA, map = charityLiveMap, L = window.L;
  if (!map || !L) return false;
  map.invalidateSize();
  charityLiveRows = d.live; charityLiveFailed = false; charityLiveDraw();
  const pin = (html, bg) => L.divIcon({ className: '', html: `<div style="width:38px;height:38px;border-radius:12px;background:${bg};display:flex;align-items:center;justify-content:center;font-size:20px;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.28)">${html}</div>`, iconSize: [38, 38], iconAnchor: [19, 19] });
  const pts = [];
  d.stores.forEach((s) => { L.marker([s.lat, s.lng], { icon: pin(s.emoji, '#fff7ed') }).bindTooltip(s.name, { permanent: true, direction: 'top', offset: [0, -20], className: 'mio-tt' }).addTo(map); pts.push([s.lat, s.lng]); });
  L.marker([d.home.lat, d.home.lng], { icon: pin('🏠', '#ffe4e6') }).bindTooltip(d.home.name, { permanent: true, direction: 'bottom', offset: [0, 20], className: 'mio-tt' }).addTo(map);
  pts.push([d.home.lat, d.home.lng]);
  const khoa = d.live[0], mai = d.live[1];
  L.polyline([[khoa.lat, khoa.lng], [khoa.destination.lat, khoa.destination.lng]], { color: '#e11d48', weight: 5, opacity: 0.85, dashArray: '10 8' }).addTo(map);
  L.polyline([[khoa.destination.lat, khoa.destination.lng], [10.8021, 106.7425], [d.home.lat, d.home.lng]], { color: '#16a34a', weight: 4, opacity: 0.6, dashArray: '4 8' }).addTo(map);
  L.polyline([[mai.lat, mai.lng], [mai.destination.lat, mai.destination.lng]], { color: '#e11d48', weight: 5, opacity: 0.85, dashArray: '10 8' }).addTo(map);
  d.live.forEach((r) => pts.push([r.lat, r.lng]));
  if (charityLiveLayer) charityLiveLayer.eachLayer((m) => m.setZIndexOffset && m.setZIndexOffset(1000));
  map.options.zoomSnap = 0.1;
  map.fitBounds(pts, { padding: [40, 40], animate: false });
  return true;
}

async function waitTiles(page) {
  await page.waitForSelector('.leaflet-tile-loaded', { timeout: 20000 }).catch(() => {});
  await page.waitForFunction(() => {
    const t = [...document.querySelectorAll('.leaflet-tile')];
    return t.length > 0 && t.every((i) => i.classList.contains('leaflet-tile-loaded'));
  }, null, { timeout: 25000 }).catch(() => console.log('   (cảnh báo: còn ô bản đồ chưa tải)'));
}

export default async function run() {
  const { page, ctx, errors } = await openPage('charity', '/FOODSAVE_CHARITY.html', {
    session: { 'mio.demo.charity': '1' },
    storage: { 'foodsave.cookie.consent.v2': { necessary: true, analytics: false, marketing: false, savedAt: Date.now(), version: 2 } },
  });
  await page.waitForFunction(() => window.MIO_DEMO_MODE === true && typeof window.pMatch === 'function', null, { timeout: 15000 });
  await page.evaluate(inject, DATA);
  await page.evaluate(() => { goView('portal'); });
  await page.waitForTimeout(800);
  const go = async (p, extra) => {
    await page.evaluate(([p, extra]) => { pg = p; selD = null; oTab = 'all'; if (extra) eval(extra); R(); const c = document.getElementById('ct'); if (c) c.scrollTop = 0; window.scrollTo(0, 0); }, [p, extra || '']);
    await page.waitForTimeout(700);
  };
  const idx = (code) => page.evaluate((c) => DONATIONS.findIndex((d) => d.code === c), code);

  await go('dash');
  await shot(page, 'charity-01-tong-quan');
  await page.evaluate(() => { const c = document.getElementById('ct'); c.scrollTop = c.scrollHeight; window.scrollTo(0, document.body.scrollHeight); });
  await page.waitForTimeout(700);
  await shot(page, 'charity-01b-tac-dong-hoat-dong');

  await go('inbox', `selD=${await idx('DN-2403')}`);
  await shot(page, 'charity-02-donation-inbox');

  await go('match');
  await page.waitForTimeout(500);
  await page.evaluate(() => FSMatch.viewPlans('nd-1'));
  await page.waitForTimeout(900);
  await shot(page, 'charity-03-ghep-don');

  await go('pickup');
  await shot(page, 'charity-04-pickup-dang-chay');

  await go('inbox', `selD=${await idx('DN-2406')}`);
  await shot(page, 'charity-05-dieu-phoi-doi-tnv');

  await go('inbox', `selD=${await idx('DN-2401')}`);
  await shot(page, 'charity-06-ma-nhan-hang');

  await go('routes');
  await page.waitForTimeout(600);
  await page.evaluate(drawExtras);
  await waitTiles(page);
  await page.waitForTimeout(800);
  await shot(page, 'charity-07-ban-do-tuyen');

  await go('vol');
  await shot(page, 'charity-08-tinh-nguyen-vien');

  await go('bene');
  await shot(page, 'charity-09-nguoi-huong-loi');

  await go('reports');
  await shot(page, 'charity-10-bao-cao-esg');

  await go('impact');
  await shot(page, 'charity-11-tac-dong-co2');

  await go('gallery');
  await shot(page, 'charity-12-gallery');

  await go('inbox', `selD=${await idx('DN-2391')}`);
  await page.evaluate(() => { const h = [...document.querySelectorAll('#ct div')].find((e) => /^Ảnh minh chứng từ TNV$/i.test(e.textContent.trim())); if (h) h.scrollIntoView({ block: 'start' }); });
  await page.waitForTimeout(500);
  await shot(page, 'charity-13-anh-minh-chung');

  if (errors.length) console.log('   lỗi trang:', [...new Set(errors)].slice(0, 6).join(' | '));
  await ctx.close();
}
