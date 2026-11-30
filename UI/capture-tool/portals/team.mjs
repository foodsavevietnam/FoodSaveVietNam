// Mục "Người sáng lập" (4 thành viên) trên trang Giới thiệu của index.html
import { openPage, shot } from '../lib.mjs';
export default async function run() {
  const { page, ctx } = await openPage('team', '/', { session: { 'cookie-consent': 'accept' } });
  await page.evaluate(() => { state.route = 'about'; render(); });
  await page.addStyleTag({ content: '[class*="reveal"],.stagger{opacity:1!important;transform:none!important}.topbar,#nav,.nav{visibility:hidden!important}' });
  await page.waitForTimeout(1200);
  const sel = 'section:has(.founders-grid)';
  await page.locator(sel).scrollIntoViewIfNeeded(); await page.waitForTimeout(1500);
  await shot(page, 'home-08-4-nguoi-sang-lap', { selector: sel });
  await ctx.close();
}
