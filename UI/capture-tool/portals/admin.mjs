// Cổng quản trị mới (/admin/) ở chế độ THẬT (không ?demo=1): supabase giả có phiên, /api/v1/** từ data/admin-extra.mjs.
import { openPage, shot } from '../lib.mjs';
import { adminApi } from '../data/admin-extra.mjs';

const ONLY = process.env.ADMIN_ONLY ? process.env.ADMIN_ONLY.split(',') : null; // chụp lại một phần: ADMIN_ONLY=today,orders
const want = (k) => !ONLY || ONLY.includes(k);

export default async function run() {
  const { page, ctx, errors } = await openPage('admin', '/admin/#/today', { api: adminApi });
  const settle = async (ms = 900) => {
    await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    await page.waitForFunction(() => !document.querySelector('#screen [aria-busy="true"]'), null, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(ms);
  };
  const go = async (hash, ready) => {
    await page.evaluate((h) => { location.hash = h; }, hash);
    if (ready) await page.waitForSelector(ready, { timeout: 15000 });
    await settle();
  };
  const drawerReady = async (sel) => {
    await page.waitForSelector('#drawer.open', { timeout: 10000 });
    if (sel) await page.waitForSelector(`#drawer ${sel}`, { timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(700); // trượt 250ms + tải phần con
    await settle(400);
  };
  const closeDrawer = async () => {
    await page.evaluate(() => { const d = document.getElementById('drawer'); if (d) { d.classList.remove('open'); d.innerHTML = ''; } });
    await page.waitForTimeout(350);
  };
  const modalReady = async () => { await page.waitForSelector('#modal.open [role=dialog]', { timeout: 8000 }); await page.waitForTimeout(400); };
  const cancelModal = async () => { const b = page.locator('#modal [data-role="cancel"]'); if (await b.count()) await b.click(); await page.waitForTimeout(300); };
  const step = async (key, fn) => {
    if (!want(key)) return;
    try { await fn(); } catch (e) { console.error(`[LỖI BƯỚC] ${key}: ${e.message.split('\n')[0]}`); await closeDrawer(); await cancelModal(); }
  };

  await page.waitForSelector('body:not(.admin-locked) [data-screen="today"]', { timeout: 20000 });
  await page.waitForSelector('[data-level="e"]', { timeout: 10000 });
  await settle(1200);

  // 1. Hôm nay
  await step('today', async () => {
    await shot(page, 'admin-01-hom-nay');
  });

  // 2. Khiếu nại
  await step('complaints', async () => {
    await go('#/complaints', '.cmp-board');
    await shot(page, 'admin-02-khieu-nai-bang');
    await page.click('[data-act="open"][data-id="031"]');
    await drawerReady('[data-role="chat"] strong');
    await page.waitForFunction(() => [...document.querySelectorAll('#drawer img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {});
    await shot(page, 'admin-03-khieu-nai-ho-so');
    await page.check('#drawer input[name="decision"][value="refund_partial"]');
    await page.fill('#drawer input[name="refund"]', '62000');
    await page.fill('#drawer textarea[name="note"]', 'Hoàn tiền 2 hộp sữa tươi bị chua (2 × 31.000đ) do tủ mát của siêu thị mất điện. Rau củ khách đã dùng bình thường nên không hoàn.');
    await page.evaluate(() => { const d = document.getElementById('drawer'); d.scrollTop = d.scrollHeight; });
    await page.waitForTimeout(400);
    await shot(page, 'admin-04-khieu-nai-quyet-dinh');
    await page.click('#drawer [data-act="submit"]');
    await modalReady();
    await shot(page, 'admin-05-khieu-nai-chot');
    await cancelModal();
    await closeDrawer();
  });

  // 3. Duyệt hồ sơ
  await step('verify', async () => {
    await go('#/verify?tab=stores', '[data-role="stores-table"]');
    await shot(page, 'admin-06-duyet-cua-hang');
    await page.click('[data-act="reject"][data-id="st-p2"]');
    await modalReady();
    await page.fill('#modal textarea[data-role="reason"]', 'Giấy chứng nhận an toàn thực phẩm đã hết hạn từ tháng 9. Vui lòng tải lên bản mới để được duyệt.');
    await page.waitForTimeout(300);
    await shot(page, 'admin-07-duyet-tu-choi');
    await cancelModal();
    await go('#/verify?tab=accounts', '[data-role="accounts-table"]');
    await shot(page, 'admin-08-duyet-tai-khoan');
  });

  // 4. Rút tiền
  await step('payouts', async () => {
    await go('#/payouts', '[data-role="withdrawals-table"]');
    await shot(page, 'admin-09-rut-tien-cho-duyet');
    await go('#/payouts?tab=approved', '[data-role="withdrawals-table"]');
    await page.click('[data-act="open"][data-id="wd-2"]');
    await drawerReady('[data-act="reveal"]');
    await page.click('#drawer [data-act="reveal"]');
    await modalReady();
    await page.click('#modal [data-role="ok"]');
    await page.waitForSelector('#drawer [data-role="account-full"]', { timeout: 8000 });
    await page.waitForTimeout(500);
    await shot(page, 'admin-10-rut-tien-hien-so');
    await closeDrawer();
  });

  // 5. Cảnh báo
  await step('alerts', async () => {
    await go('#/alerts', '[data-screen="alerts"] table');
    await shot(page, 'admin-11-canh-bao');
  });

  // 6. Người mua
  await step('customers', async () => {
    await go('#/customers?tab=locked', '[data-screen="customers"] table');
    await shot(page, 'admin-12-nguoi-mua-khoa');
    await go('#/customers?id=cu-minhanh', '[data-screen="customers"] table');
    await drawerReady('[data-role="profile"]');
    await shot(page, 'admin-13-nguoi-mua-ho-so');
    await closeDrawer();
  });

  // 7. Cửa hàng
  await step('stores', async () => {
    await go('#/stores', '[data-screen="stores"] table');
    await page.click('[data-act="open"][data-id="st-mocmien"]');
    await drawerReady('[data-role="orders"] table');
    await shot(page, 'admin-14-cua-hang');
    await closeDrawer();
  });

  // 8. Tổ chức & TNV
  await step('charities', async () => {
    await go('#/charities', '[data-role="active-table"]');
    await page.click('[data-act="open"][data-id="ch-binhan"]');
    await drawerReady('[data-role="volunteers-table"]');
    await shot(page, 'admin-15-to-chuc-tnv');
    await closeDrawer();
  });

  // 9. Đơn hàng
  await step('orders', async () => {
    await go('#/orders', '[data-role="orders-table"]');
    await shot(page, 'admin-16-don-hang');
    await page.click('tr[data-act="open"][data-id="o-24816"]');
    await drawerReady('[data-role="chat"] strong');
    await shot(page, 'admin-17-don-hang-chi-tiet');
    await closeDrawer();
  });

  // 10. Lô tặng
  await step('donations', async () => {
    await go('#/donations', '[data-role="lots-table"]');
    await page.click('tr[data-act="open"][data-id="dn-2401"]');
    await drawerReady('[data-role="photos"] img');
    await page.waitForFunction(() => [...document.querySelectorAll('#drawer img')].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).catch(() => {});
    await shot(page, 'admin-18-lo-tang');
  });

  // 11. Bản đồ
  await step('tracking', async () => {
    await closeDrawer();
    await go('#/tracking', '.trk-wrap');
    await page.waitForSelector('.leaflet-tile-loaded', { timeout: 25000 });
    await page.waitForFunction(() => document.querySelectorAll('.trk-pin').length >= 6, null, { timeout: 10000 });
    await page.waitForTimeout(2500);
    await shot(page, 'admin-19-ban-do');
  });

  // 12. Hàng đang bán
  await step('inventory', async () => {
    await go('#/inventory', '[data-screen="inventory"] table');
    await shot(page, 'admin-20-hang-dang-ban');
  });

  // 13. Sổ cái
  await step('ledger', async () => {
    await go('#/ledger', '[data-role="ledger-table"]');
    await shot(page, 'admin-21-so-cai');
  });

  // 14. Khuyến mãi
  await step('vouchers', async () => {
    await go('#/vouchers', '[data-screen="vouchers"] table');
    await page.click('[data-act="new"]');
    await drawerReady('#vc_code');
    await page.fill('#vc_code', 'XANHCUOINAM');
    await page.fill('#vc_name', 'Cuối năm sống xanh giảm 15%');
    await page.fill('#vc_desc', 'Áp dụng cho mọi món nhãn vàng và đỏ trên toàn sàn');
    await page.fill('#vc_val', '15');
    await page.fill('#vc_min', '60000');
    await page.fill('#vc_from', '2026-12-01T00:00');
    await page.fill('#vc_to', '2026-12-31T23:59');
    await page.fill('#vc_max', '1000');
    await page.waitForTimeout(300);
    await shot(page, 'admin-22-khuyen-mai');
    await closeDrawer();
  });

  // 15. Marketing
  await step('marketing', async () => {
    await go('#/marketing', '[data-kpi="ai"]');
    await shot(page, 'admin-23-dang-bai-tong-quan');
    await go('#/marketing?tab=queue', '[data-screen="marketing"] table');
    await page.click('[data-act="preview"]');
    await drawerReady('[data-role="preview-message"]');
    await shot(page, 'admin-24-dang-bai-xem-truoc');
    await closeDrawer();
  });

  // 16. ESG
  await step('esg', async () => {
    await go('#/esg', '[data-block="esg-food"]');
    await shot(page, 'admin-25-esg');
  });

  // 17. Quy tắc
  await step('rules', async () => {
    await go('#/rules', '[data-act="save"]');
    await shot(page, 'admin-26-quy-tac');
    await go('#/rules?tab=automation', '[data-act="run"]');
    await shot(page, 'admin-27-tu-dong');
  });

  // 18. Nhật ký
  await step('audit', async () => {
    await go('#/audit', '[data-screen="audit"] table');
    await shot(page, 'admin-28-nhat-ky');
  });

  // 19. Cài đặt + chuông
  await step('settings', async () => {
    await go('#/settings', '[data-role="admin-count"]');
    await shot(page, 'admin-29-cai-dat');
    await go('#/settings?tab=system', '[data-role="health"]');
    await shot(page, 'admin-30-cai-dat-he-thong');
    await page.click('#bell');
    await drawerReady('.DR');
    await shot(page, 'admin-31-chuong-thong-bao');
    await closeDrawer();
  });

  if (errors.length) console.log('Lỗi trang:', [...new Set(errors)].slice(0, 8));
  await ctx.close();
}
