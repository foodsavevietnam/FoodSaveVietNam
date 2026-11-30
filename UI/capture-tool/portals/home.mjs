// Trang chủ công khai (index.html): trang tĩnh. Chụp hero + từng section (ẩn menu dính để không che tiêu đề).
import { openPage, shot } from '../lib.mjs';

export default async function run() {
  const { page, ctx } = await openPage('home', '/', {
    session: { 'cookie-consent': 'accept' },
    storage: { 'foodsave.cookie.consent.v2': { necessary: true, analytics: false, marketing: false, savedAt: Date.now(), version: 2 } },
  });
  await page.waitForTimeout(1800);
  await shot(page, 'home-01-hero');
  // ép mọi hiệu ứng "reveal" hiện ra ngay, ẩn menu dính và nút AI nổi
  await page.addStyleTag({ content: '.reveal,.reveal-up,[class*="reveal"]{opacity:1!important;transform:none!important}.topbar,#nav,.nav{visibility:hidden!important}' });
  const sections = [
    ['#vai-tro', 'home-02-bon-vai-tro'],
    ['#quy-trinh', 'home-03-quy-trinh'],
    ['#nhan-mau', 'home-04-ba-nhan'],
    ['#sieu-thi', 'home-05-sieu-thi'],
  ];
  for (const [sel, name] of sections) {
    await page.locator(sel).scrollIntoViewIfNeeded();
    await page.waitForTimeout(900);
    await shot(page, name, { selector: sel });
  }
  // trang "Tác động" (router nội bộ của index.html: state.route + render())
  await page.addStyleTag({ content: '.topbar,#nav,.nav{visibility:visible!important}' });
  await page.evaluate(() => { state.route = 'impact'; render(); window.scrollTo(0, 0); });
  await page.waitForTimeout(1800);
  await shot(page, 'home-06-tac-dong');
  const band = page.locator('section.band', { hasText: 'Tác động đo lường' }).first();
  if (await band.count()) { await band.scrollIntoViewIfNeeded(); await page.waitForTimeout(900); await shot(page, 'home-07-tac-dong-do-luong', { selector: 'section.band:has-text("Tác động đo lường")' }); }
  await ctx.close();
}
