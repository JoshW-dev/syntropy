// Frame timings in headless Chromium: how much main-thread work each frame costs, and how fast the
// world actually runs, at a given room size and speed.
//   node scripts/frames.ts [--sizes 1,10] [--speed 8] [--year 45] [--seconds 8] [--seed cedar] [--unbudgeted] [--profile]
// Each world is grown to --year first, then measured in real time for --seconds. "work" is the time
// spent in the app's per-frame update plus the WebGL render call. --profile also prints where the
// main thread spent that time, by function. Uses the dev server on 5188 if one
// is running and starts one if not.

import { devServer, launch } from './browser.ts';

const args = parseArgs(process.argv.slice(2));
const sizes = (args.sizes ?? '1,10').split(',').map(Number);
const speed = Number(args.speed ?? 8);
const year = Number(args.year ?? 45);
const seconds = Number(args.seconds ?? 8);
const seed = args.seed ?? 'cedar';
const unbudgeted = 'unbudgeted' in args;
const profile = 'profile' in args;

const server = await devServer();
const browser = await launch(['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', '--enable-unsafe-swiftshader']);
const results = [];
for (const size of sizes) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  // Captions and the guided camera slow time during a succession watch, so they are off here.
  await page.addInitScript(() => {
    localStorage.setItem('syntropy.layout', 'sim');
    localStorage.setItem('syntropy.show', JSON.stringify({ chronicle: true, lines: true, rings: true, food: true, captions: false, camera: false, spin: false }));
  });
  const p = Buffer.from(JSON.stringify({ size })).toString('base64url');
  await page.goto(`${server.origin}/${size > 1 ? `?p=${p}` : ''}#${seed}`);
  await page.waitForFunction(() => !!(window as unknown as { __syntropy?: { world?: unknown } }).__syntropy?.world);
  const cdp = await ctx.newCDPSession(page);
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
    await page.exposeFunction('__profileStart', () => cdp.send('Profiler.start').then(() => undefined));
  }
  const out = await page.evaluate(
    async (o) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const app = (window as any).__syntropy;
      const gl = app.stage.renderer.getContext();
      const info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      app.setSpeed(o.speed);
      const t0 = performance.now();
      app.advance((o.year * 100) / (60 * o.speed));
      const grow = performance.now() - t0;
      if (o.unbudgeted) app.budgeted = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      if (o.profile) await (window as any).__profileStart();
      const update: number[] = [];
      const render: number[] = [];
      const gaps: number[] = [];
      const upd = app.update.bind(app);
      const rnd = app.stage.render.bind(app.stage);
      app.update = (dt: number) => {
        const t = performance.now();
        upd(dt);
        update.push(performance.now() - t);
      };
      app.stage.render = () => {
        const t = performance.now();
        rnd();
        render.push(performance.now() - t);
      };
      const tick0 = app.world.tick;
      let organisms = 0;
      let frames = 0;
      await new Promise<void>((done) => {
        let last = performance.now();
        const end = last + o.seconds * 1000;
        const loop = (now: number) => {
          gaps.push(now - last);
          last = now;
          organisms += app.world.society.count;
          frames++;
          if (now < end) requestAnimationFrame(loop);
          else done();
        };
        requestAnimationFrame(loop);
      });
      const q = (xs: number[], f: number) => {
        const s = [...xs].sort((a, b) => a - b);
        return +s[Math.min(s.length - 1, Math.floor(f * s.length))].toFixed(2);
      };
      const work = update.map((u, i) => u + (render[i] ?? 0));
      return {
        renderer,
        growSeconds: +(grow / 1000).toFixed(1),
        organisms: Math.round(organisms / frames),
        fps: +(1000 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)).toFixed(1),
        workP50: q(work, 0.5),
        workP95: q(work, 0.95),
        updateP50: q(update, 0.5),
        renderP50: q(render, 0.5),
        ticksPerSecond: Math.round((app.world.tick - tick0) / o.seconds),
        requested: 60 * o.speed,
      };
    },
    { speed, year, seconds, unbudgeted, profile },
  );
  results.push({ size, speed, unbudgeted, ...out });
  console.log(JSON.stringify({ size, speed, unbudgeted, ...out }));
  if (profile) {
    const { profile: prof } = await cdp.send('Profiler.stop');
    const self = new Map<string, number>();
    const byId = new Map(prof.nodes.map((n) => [n.id, n]));
    let total = 0;
    (prof.samples ?? []).forEach((id, k) => {
      const dt = prof.timeDeltas?.[k] ?? 0;
      const f = byId.get(id)!.callFrame;
      if (f.functionName === '(idle)') return;
      const key = `${f.functionName || '(anonymous)'}  ${f.url.split('/').pop()?.split('?')[0] ?? ''}`;
      self.set(key, (self.get(key) ?? 0) + dt);
      total += dt;
    });
    for (const [key, us] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 22)) console.log(`  ${((100 * us) / total).toFixed(1).padStart(5)}%  ${key}`);
  }
  await ctx.close();
}
await browser.close();
await server.close();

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
