// A first visit, timed: what a new viewer downloads and how long each first moment takes, on the
// production build in a fresh headless browser with nothing stored.
//   npm run build && node scripts/first-visit.ts [--seconds 22] [--views phone,laptop,wide] [--net 3g]
// --net 3g throttles the connection to 1.6 Mbit/s down, 0.75 up and 150 ms round trips.
// Times are milliseconds from navigation. "world" is the first chronicle line (the world has started
// and drawn), then the first organism, the first caption and the first groups (the Tribes level).

import { preview } from 'vite';
import { launch } from './browser.ts';

const args = parseArgs(process.argv.slice(2));
const seconds = Number(args.seconds ?? 22);
const VIEWS: Record<string, { width: number; height: number; mobile?: boolean }> = {
  phone: { width: 390, height: 844, mobile: true },
  laptop: { width: 1280, height: 800 },
  wide: { width: 1440, height: 900 },
};
const views = (args.views ?? 'phone,laptop,wide').split(',');
const slow = args.net === '3g';
const port = 5196;

const server = await preview({ preview: { port, strictPort: true }, logLevel: 'error' });
const origin = `http://localhost:${port}`;
const browser = await launch(['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-unsafe-swiftshader']);
for (const name of views) {
  const v = VIEWS[name];
  const ctx = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: !!v.mobile, hasTouch: !!v.mobile });
  const page = await ctx.newPage();
  if (slow) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (0.75 * 1024 * 1024) / 8 });
  }
  const bytes: Record<string, number> = { js: 0, css: 0, font: 0, image: 0, paper: 0, other: 0 };
  let requests = 0;
  page.on('requestfinished', async (req) => {
    const sizes = await req.sizes().catch(() => null);
    if (!sizes) return;
    requests++;
    const url = req.url();
    const kind = url.includes('/paper/') ? 'paper' : /\.js(\?|$)/.test(url) ? 'js' : /\.css(\?|$)/.test(url) ? 'css' : /\.(woff2?|ttf)(\?|$)/.test(url) ? 'font' : /\.(png|jpe?g|svg|webp)(\?|$)/.test(url) ? 'image' : 'other';
    bytes[kind] += sizes.responseBodySize + sizes.responseHeadersSize;
  });
  await page.addInitScript(() => {
    const marks: Record<string, number> = {};
    (window as unknown as { __marks: Record<string, number> }).__marks = marks;
    const mark = (k: string) => {
      if (!(k in marks)) marks[k] = Math.round(performance.now());
    };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) if (e.name === 'first-contentful-paint') mark('fcp');
    }).observe({ type: 'paint', buffered: true });
    new PerformanceObserver((list) => {
      const all = list.getEntries();
      marks.lcp = Math.round(all[all.length - 1].startTime);
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    document.fonts.ready.then(() => mark('fonts'));
    const watch = () => {
      const chron = document.getElementById('chronicle');
      const cap = document.getElementById('caption');
      if (!chron || !cap) return requestAnimationFrame(watch);
      const read = () => {
        const t = chron.textContent ?? '';
        if (t.trim()) mark('world');
        if (t.includes('Organisms:')) mark('organism');
        if (t.includes('Tribes:')) mark('tribes');
      };
      read();
      new MutationObserver(read).observe(chron, { childList: true, subtree: true, characterData: true });
      new MutationObserver(() => {
        if ((cap.textContent ?? '').trim() && getComputedStyle(cap).display !== 'none') mark('caption');
      }).observe(cap, { childList: true, subtree: true, characterData: true, attributes: true });
    };
    watch();
  });
  await page.goto(`${origin}/#cedar`);
  await page.waitForTimeout(seconds * 1000);
  const marks = await page.evaluate(() => (window as unknown as { __marks: Record<string, number> }).__marks);
  const layout = await page.evaluate(() => document.documentElement.dataset.layout ?? '');
  const kb = Object.fromEntries(Object.entries(bytes).map(([k, b]) => [k, Math.round(b / 1024)]));
  console.log(JSON.stringify({ view: name, layout, requests, kb, totalKb: Object.values(kb).reduce((a, b) => a + b, 0), ...marks }));
  await ctx.close();
}
await browser.close();
await new Promise<void>((done) => server.httpServer.close(() => done()));

function parseArgs(argv: string[]): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) o[a.slice(2)] = '';
    else o[a.slice(2)] = argv[++i];
  }
  return o;
}
