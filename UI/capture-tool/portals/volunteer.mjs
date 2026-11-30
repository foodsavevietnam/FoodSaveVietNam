// App TÌNH NGUYỆN VIÊN (FOODSAVE_VOLUNTEER.html) · mobile 390×844 @3x · Trần Minh Khoa (Mái ấm Bình An).
// Không dùng ?demo=1: đặt sẵn phiên đăng nhập trong localStorage, trả /volunteer/me và /volunteer/tasks qua API giả.
import { openPage, shot } from '../lib.mjs';
import { VOL_ME, VOL_TASKS, VOL_NOTIFS } from '../data/charity-extra.mjs';

const URL_ = '/FOODSAVE_VOLUNTEER.html';
const api = (p) => {
  const path = p.split('?')[0];
  if (path === '/volunteer/me') return VOL_ME;
  if (path === '/volunteer/tasks') return { items: VOL_TASKS };
  if (path === '/volunteer/otp/request') return { message: 'Đã gửi mã 6 số tới khoa.tran@gmail.com. Mã có hiệu lực trong 10 phút.' };
  if (path.startsWith('/location') || path.startsWith('/volunteer/location') || path.startsWith('/push')) return {};
  return undefined;
};

export default async function run() {
  // 1) Đăng nhập bằng email + mã 6 số
  {
    const { page, ctx } = await openPage('volunteer', URL_, { mobile: true, api });
    await page.waitForSelector('#email');
    await page.fill('#email', 'khoa.tran@gmail.com');
    await page.click('#login-form button[type=submit]');
    await page.waitForSelector('#otp-code');
    await page.fill('#otp-code', '482913');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await shot(page, 'volunteer-01-dang-nhap-ma-email');
    await ctx.close();
  }

  // 2) App đã đăng nhập
  const { page, ctx, errors } = await openPage('volunteer', URL_, {
    mobile: true, api,
    storage: {
      'foodsave-volunteer-token': 'vt-khoa-session',
      'foodsave-volunteer-info': { id: VOL_ME.id, full_name: VOL_ME.full_name, charity_name: VOL_ME.charity_name },
      ['foodsave-volunteer-notifs:' + VOL_ME.id]: VOL_NOTIFS,
    },
  });
  await page.waitForSelector('.card.task', { timeout: 15000 });
  await page.waitForTimeout(900);
  await shot(page, 'volunteer-02-nhiem-vu');

  // Chi tiết DN-2401: mã nhận hàng + QR
  await page.click('.card.task[data-id="dn-2401"]:not([data-k="distribute"]) .t-title');
  await page.waitForSelector('#layer .sheet');
  await page.waitForTimeout(900);
  await shot(page, 'volunteer-03-ma-nhan-hang');
  await page.click('#layer [data-act="close"]');
  await page.waitForTimeout(500);

  // Chi tiết DN-2406: hàng sẵn sàng, nút "Bắt đầu đi lấy"
  await page.click('.card.task[data-id="dn-2406"] .t-title');
  await page.waitForSelector('#layer .sheet');
  await page.waitForTimeout(900);
  await shot(page, 'volunteer-04-san-sang-lay');
  await page.click('#layer [data-act="close"]');
  await page.waitForTimeout(500);

  // Đã xong: chi tiết DN-2391 có ảnh minh chứng
  await page.click('[data-act="filter"][data-f="done"]');
  await page.waitForTimeout(500);
  await page.click('.card.task[data-id="dn-2391"]:not([data-k="distribute"]) .t-title');
  await page.waitForSelector('#layer .sheet');
  await page.waitForTimeout(800);
  await page.evaluate(() => { const s = document.querySelector('#layer .photo-sec'); if (s) s.scrollIntoView({ block: 'center' }); });
  await page.waitForTimeout(1200);
  await shot(page, 'volunteer-05-anh-minh-chung');
  await page.click('#layer [data-act="close"]');
  await page.waitForTimeout(500);

  // Màn chụp ảnh: hướng dẫn trước khi chụp (phần phát hàng DN-2401 cần ảnh)
  await page.click('[data-act="filter"][data-f="active"]');
  await page.waitForTimeout(400);
  await page.evaluate(() => { const b = document.createElement('button'); b.setAttribute('data-act', 'cam-open'); b.setAttribute('data-id', 'dn-2401'); b.setAttribute('data-k', 'pickup'); document.body.appendChild(b); b.click(); b.remove(); });
  await page.waitForTimeout(700);
  await shot(page, 'volunteer-06-huong-dan-chup-anh');
  await page.evaluate(() => { const b = document.querySelector('[data-act="cam-close"]'); if (b) b.click(); });
  await page.waitForTimeout(400);

  // Thông báo
  await page.click('[data-act="bell"]');
  await page.waitForSelector('#layer .sheet');
  await page.waitForTimeout(800);
  await shot(page, 'volunteer-07-thong-bao');
  await page.click('#layer [data-act="close"]');
  await page.waitForTimeout(500);

  // Lịch sử
  await page.click('[data-act="tab"][data-t="history"]');
  await page.waitForTimeout(900);
  await shot(page, 'volunteer-08-lich-su');

  // Hồ sơ (nút sẵn sàng nằm ở màn Nhiệm vụ; hồ sơ hiện vai trò, phương tiện, khu vực)
  await page.click('[data-act="tab"][data-t="profile"]');
  await page.waitForTimeout(900);
  await shot(page, 'volunteer-09-ho-so');

  if (errors.length) console.log('   lỗi trang:', [...new Set(errors)].slice(0, 6).join(' | '));
  await ctx.close();
}
