// Headless Chromium and a local server for the scripts that need a page: the PDF, the captures and
// the frame timings. A script calls page() and gets a server on its port (an already running dev
// server is reused) and a browser, and close() stops whatever it started.

import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';

/** CHROME_PATH if set, else the newest Chromium that Playwright has cached, else installed Chrome. */
export function chromePath(): string | undefined {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), 'Library', 'Caches', 'ms-playwright');
  if (!existsSync(cache)) return undefined;
  const builds = readdirSync(cache)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));
  for (const b of builds) {
    for (const arch of ['chrome-mac-arm64', 'chrome-mac', 'chrome-linux']) {
      const app = join(cache, b, arch, 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing');
      if (existsSync(app)) return app;
      const linux = join(cache, b, arch, 'chrome');
      if (existsSync(linux)) return linux;
    }
  }
  return undefined;
}

export async function launch(args: string[] = []): Promise<Browser> {
  const executablePath = chromePath();
  return chromium.launch(executablePath ? { executablePath, args } : { channel: 'chrome', args });
}

async function answering(url: string): Promise<boolean> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

/** The dev server on `port`: the one already running there, or a new one this process stops later. */
export async function devServer(port = 5188): Promise<{ origin: string; close: () => Promise<void> }> {
  const origin = `http://localhost:${port}`;
  if (await answering(origin)) return { origin, close: async () => undefined };
  const server: ViteDevServer = await createServer({ server: { port, strictPort: true }, logLevel: 'error' });
  await server.listen();
  return { origin, close: () => server.close() };
}
