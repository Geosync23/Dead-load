// node src/render/dev/shots.cjs PORT name "query" [WxH[@dpr]] ... repeating triples. Writes shots/render/<name>.png
const { chromium } = require('/opt/node22/lib/node_modules/playwright'); const path = require('path');
(async () => {
  const [port, ...a] = process.argv.slice(2), br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  for (let i = 0; i + 2 < a.length + 0; i += 3) {
    const [name, q, size] = [a[i], a[i + 1], a[i + 2]], [wh, d] = size.split('@'), [w, h] = wh.split('x').map(Number); const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: +(d || 1) }), pg = await ctx.newPage(); const log = [];
    pg.on('console', m => { if (m.type() !== 'log' && !/GPU stall|swiftshader/i.test(m.text())) log.push(m.type() + ': ' + m.text().slice(0, 1800)); }); pg.on('pageerror', e => log.push('ERR ' + e.message));
    await pg.goto(`http://localhost:${port}/src/render/dev/index.html?static=1&${q}`); try { await pg.waitForFunction('window.ready', null, { timeout: 120000 }); const s = await pg.evaluate(() => window.shot()); console.log(name, s); await pg.screenshot({ path: path.join(__dirname, '../../../shots/render', name + '.png'), timeout: 120000 }); } catch (e) { log.push(String(e).slice(0, 300)); }
    if (log.length) console.log(name, [...new Set(log)].join('\n')); await ctx.close();
  } await br.close();
})();
