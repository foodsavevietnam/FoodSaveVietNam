// Chạy chụp: node UI/capture-tool/run.mjs [home,buyer,partner,charity,volunteer,admin]
// Cần dev server: (trong D:\MIO) node System/scripts/dev.mjs --port 5517
import { closeAll } from './lib.mjs';

const ALL = ['home', 'buyer', 'partner', 'charity', 'volunteer', 'admin'];
const pick = (process.argv[2] || ALL.join(',')).split(',');
for (const name of pick) {
  console.log(`\n=== ${name} ===`);
  const mod = await import(`./portals/${name}.mjs`);
  try { await mod.default(); } catch (e) { console.error(`[LỖI CỔNG] ${name}:`, e.message); }
}
await closeAll();
