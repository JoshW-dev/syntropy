// Print the paper to public/paper/syntropy.pdf with headless Chromium.
//   node scripts/paper-pdf.ts [--url http://localhost:5188/paper/] [--out public/paper/syntropy.pdf]
// Uses the dev server on 5188 if one is running and starts one if not. The browser is CHROME_PATH,
// else the newest Chromium Playwright has cached, else the installed Google Chrome.

import { devServer, launch } from './browser.ts';

const args = process.argv.slice(2);
const flag = (k: string, d: string) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 ? args[i + 1] : d;
};
const server = flag('url', '') ? null : await devServer();
const url = flag('url', `${server?.origin}/paper/`);
const out = flag('out', 'public/paper/syntropy.pdf');
const browser = await launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: out,
  format: 'Letter',
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: '<div></div>',
  footerTemplate: '<div style="width:100%;text-align:center;font-size:8.5px;color:#555;font-family:Georgia,serif;"><span class="pageNumber"></span></div>',
  // Keep these in step with @page in paper/paper.css, which a browser's own print dialog uses.
  margin: { top: '0.6in', bottom: '0.7in', left: '0.75in', right: '0.75in' },
});
await browser.close();
await server?.close();
console.log(`wrote ${out}`);
