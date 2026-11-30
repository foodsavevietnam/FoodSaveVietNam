// Bộ khung chụp màn hình dùng chung cho mọi cổng MIO.
// - Chặn tuyệt đối Supabase production / API thật / domain production, ghi log mạng.
// - Giả lập supabase-js (có dữ liệu theo bảng) và /api/v1/** (từ handler của từng cổng).
// - Ẩn mọi huy hiệu "demo", banner cookie, popup; kiểm tra chữ cấm + ảnh vỡ trước khi chụp.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
export { chromium };

export const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const RAW = path.join(ROOT, 'raw');
export const BASE = process.env.MIO_BASE || 'http://127.0.0.1:5517';
export const asset = (name) => `${BASE}/__assets/food/${name}.jpg`;
export const HCM = { latitude: 10.7769, longitude: 106.7009 };
// Giờ "câu chuyện" chung cho MỌI cổng: 17:45 hôm nay giờ Việt Nam (10:45 UTC). Trang được cài đồng hồ này mặc định.
const _vn = new Date(Date.now() + 7 * 3600e3);
export const CLOCK = Date.UTC(_vn.getUTCFullYear(), _vn.getUTCMonth(), _vn.getUTCDate(), 10, 45);

const NET_LOG = path.join(ROOT, 'network-log.json');
const netLog = fs.existsSync(NET_LOG) ? JSON.parse(fs.readFileSync(NET_LOG, 'utf8')) : { blocked: [], unhandledApi: [] };
export function saveNetLog() { fs.writeFileSync(NET_LOG, JSON.stringify(netLog, null, 2)); }

export const HIDE_CSS = `
.mio-demo-badge,.mio-demo-help,.v2-demo,.v2-tag,.v2demo,#charity-live-status,#cookie-banner,#cookie-preferences,
.fs-cookie-manage-link,[data-location-prompt],.fs-location-prompt,#fs-pwa-bar,#offline-banner,.cam-demo{display:none!important}
*{caret-color:transparent!important}
`;

// Supabase giả: phiên tùy chọn (có user_metadata), bảng trả dữ liệu từ window.__FAKE_SB.tables.
export const FAKE_SUPABASE = `
window.supabase = { createClient() {
  const cfg = window.__FAKE_SB || {};
  const tables = cfg.tables || {};
  const user = cfg.user || { id: 'u1', email: 'user@mio.vn', user_metadata: {} };
  let session = cfg.noSession ? null : { access_token: cfg.token || 'fake-token', refresh_token: 'r', expires_at: 4102444800, user };
  const chain = (table) => {
    const rows = () => (tables[table] || []).slice();
    let single = false;
    const p = new Proxy(function () {}, {
      get(_, prop) {
        if (prop === 'then') return (res) => res({ data: single ? (rows()[0] || null) : rows(), error: null, count: rows().length });
        if (prop === 'maybeSingle' || prop === 'single') return () => Promise.resolve({ data: rows()[0] || (cfg.profile && table === 'profiles' ? cfg.profile : null), error: null });
        return () => p;
      },
      apply() { return p; },
    });
    return p;
  };
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      getUser: async () => ({ data: { user: session ? user : null }, error: null }),
      onAuthStateChange: (cb) => { if (cfg.fireAuth && session) setTimeout(() => cb('SIGNED_IN', session), 50); return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => ({}), signInWithPassword: async () => ({ data: { user, session }, error: null }),
      signInWithOtp: async () => ({ data: {}, error: null }), verifyOtp: async () => ({ data: { user, session }, error: null }),
      refreshSession: async () => ({ data: { user, session }, error: null }),
    },
    from: (t) => chain(t),
    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }) }) },
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel() {}, rpc: async () => ({ data: null, error: null }),
  };
} };`;

const ok = (data) => ({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });

let browser;
export async function getBrowser() {
  if (!browser) browser = await chromium.launch({ headless: true });
  return browser;
}
export async function closeAll() { saveNetLog(); if (browser) await browser.close(); }

/**
 * Mở trang với lá chắn mạng.
 * opts: mobile (bool), width/height, scale, api(path, method, body) → data | undefined,
 *       fakeSb (cfg cho supabase giả), storage ({key: value}) đặt vào localStorage, session ({k:v}),
 *       init (hàm chạy trong addInitScript), clock (Date ISO cố định)
 */
export async function openPage(label, url, opts = {}) {
  const b = await getBrowser();
  const mobile = !!opts.mobile;
  const ctx = await b.newContext({
    viewport: mobile ? { width: opts.width || 390, height: opts.height || 844 } : { width: opts.width || 1600, height: opts.height || 900 },
    deviceScaleFactor: opts.scale || (mobile ? 3 : 2),
    isMobile: mobile, hasTouch: mobile,
    locale: 'vi-VN', timezoneId: 'Asia/Ho_Chi_Minh',
    geolocation: HCM, permissions: ['geolocation'],
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|favicon|tile|net::ERR/i.test(m.text())) errors.push(m.text()); });

  await ctx.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    const host = u.hostname;
    // 1) ảnh local
    if (u.pathname.startsWith('/__assets/')) {
      const f = path.join(ROOT, 'assets', u.pathname.replace('/__assets/', ''));
      if (fs.existsSync(f)) return route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(f) });
      return route.fulfill({ status: 404 });
    }
    // 2) supabase-js thư viện -> bản giả
    if (/@supabase\/supabase-js/.test(u.href)) return route.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_SUPABASE });
    // 3) API -> handler giả
    if (u.pathname.includes('/api/v1/')) {
      const p = u.pathname.replace(/^.*\/api\/v1/, '') + u.search;
      const method = route.request().method();
      let body; try { body = route.request().postDataJSON() ?? undefined; } catch { body = undefined; }
      let data = opts.api ? await opts.api(p, method, body) : undefined;
      if (data === undefined) { netLog.unhandledApi.push({ label, method, path: p }); data = { items: [] }; }
      if (data && data.__status) return route.fulfill({ status: data.__status, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'X', message: 'x' } }) });
      return route.fulfill(ok(data));
    }
    // 4) chặn production
    if (/supabase\.co$/.test(host) || host === 'makeitorganized.netlify.app' || ((host === 'localhost' || host === '127.0.0.1') && u.port === '8080')) {
      netLog.blocked.push({ label, url: u.href.slice(0, 160) });
      return route.abort();
    }
    return route.continue();
  });

  const initData = { fakeSb: opts.fakeSb || null, storage: opts.storage || {}, session: opts.session || {}, css: HIDE_CSS };
  await page.addInitScript((d) => {
    if (d.fakeSb) window.__FAKE_SB = d.fakeSb;
    try { for (const [k, v] of Object.entries(d.storage)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch {}
    try { for (const [k, v] of Object.entries(d.session)) sessionStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch {}
    const addCss = () => { const s = document.createElement('style'); s.textContent = d.css; (document.head || document.documentElement).appendChild(s); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addCss); else addCss();
  }, initData);
  if (opts.init) await page.addInitScript(opts.init, opts.initArg);
  if (opts.clock !== false) await page.clock.install({ time: new Date(opts.clock || CLOCK) });
  await page.goto(BASE + url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  return { page, ctx, errors };
}

const BANNED = /\b(demo|DEMO|Demo)\b|dữ liệu mẫu|\(mẫu\)|mẫu [A-D]\b|xem thử|example\.|Infinity|NaN|undefined|\[object Object\]|Đường Mẫu/;

/** Kiểm tra rồi chụp. clip: selector để chụp riêng phần tử; full: chụp cả trang. */
export async function shot(page, name, { selector, full = false, allow = [], wait = 600 } = {}) {
  await page.waitForTimeout(wait);
  await page.evaluate(async () => { await document.fonts?.ready; });
  // chờ ảnh tải xong
  await page.waitForFunction(() => [...document.images].filter((i) => i.offsetParent && i.getBoundingClientRect().height > 4).every((i) => i.complete), null, { timeout: 15000 }).catch(() => {});
  const problems = await page.evaluate(({ banned, allow }) => {
    const re = new RegExp(banned);
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const n = walker.currentNode; const el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none' || r.bottom < 0 || r.top > innerHeight) continue;
      if (el.closest('script,style,noscript')) continue;
      const t = n.textContent.trim();
      if (re.test(t) && !allow.some((a) => t.includes(a))) out.push('chữ cấm: ' + t.slice(0, 80));
    }
    for (const i of document.images) {
      const r = i.getBoundingClientRect();
      if (r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && i.complete && i.naturalWidth === 0) out.push('ảnh vỡ: ' + i.src.slice(0, 80));
    }
    return out;
  }, { banned: BANNED.source, allow });
  fs.mkdirSync(RAW, { recursive: true });
  const file = path.join(RAW, name + '.png');
  if (selector) await page.locator(selector).first().screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: full });
  const status = problems.length ? 'LỖI' : 'OK';
  console.log(`[${status}] ${name}${problems.length ? '\n   - ' + problems.join('\n   - ') : ''}`);
  return problems;
}
