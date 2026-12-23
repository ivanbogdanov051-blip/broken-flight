// The mouse in the exact file for IU Arena: captured by a click, turns past the edge both ways, Esc, captured again; and what
// happens where the frame refuses to capture it.   Run with: node qa/arena-mouse.cjs
const assert = require('node:assert/strict'), { chromium } = require('playwright'), { FLAGS, file, inside } = require('./arena-env.cjs')
async function one(b, allow) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, offline: true, serviceWorkers: 'block' }), page = await ctx.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(40000)
  await page.setContent(`<body style="margin:0"><iframe sandbox="allow-scripts${allow ? ' allow-pointer-lock' : ''}" style="border:0;width:100vw;height:100vh"></iframe>`)
  const [f] = await Promise.all([page.waitForEvent('framenavigated', { predicate: f => f.url() === 'about:srcdoc' }), page.locator('iframe').evaluate((f, h) => { f.srcdoc = h }, inside(file()))]), until = (g, a) => f.waitForFunction(g, a, { polling: 50 }), yaw = () => f.evaluate(() => G.player.yaw)
  await until(() => globalThis.G?.ready); await f.evaluate(() => { G.settings.quality = 'low'; G.render.apply() }); await f.locator('[data-iu-start]').click(); await until(() => G.me); await f.evaluate(() => { G.me.god = G.me.noCrash = 1e9 })
  if (allow) {
    await until(() => document.pointerLockElement?.id === 'view'); const y0 = await yaw(); for (let x = 700; x <= 3000; x += 100) await page.mouse.move(x, 360); await until(y => G.player.yaw < y - 1.5, y0); const y1 = await yaw(); for (let x = 2900; x >= -2000; x -= 100) await page.mouse.move(x, 360); await until(y => G.player.yaw > y + 3, y1)
    await f.evaluate(() => document.exitPointerLock()); await until(() => G.player.ui === 'menu' && !document.pointerLockElement); await page.waitForTimeout(1500); await f.locator('#resume').click(); await page.mouse.click(640, 200); await until(() => document.pointerLockElement?.id === 'view'); assert.equal(await f.evaluate(() => !!G.player.loose), false)
  } else {
    await until(() => G.player.loose); const y0 = await yaw(); await page.mouse.move(640, 360); await page.mouse.move(800, 360, { steps: 4 }); await until(y => G.player.yaw < y - .1, y0); const y1 = await yaw(); await page.mouse.move(1276, 360); await until(y => G.player.yaw < y - 1.5, y1); await page.mouse.move(640, 360); await page.mouse.move(4, 360); const y2 = await yaw(); await until(y => G.player.yaw > y + 1, y2)
    await page.mouse.move(640, 360); const n = await f.evaluate(() => G.me.swn); await f.evaluate(() => G.player.select(9)); await page.mouse.down(); await until(n => G.me.swn > n, n); await page.mouse.up(); await f.evaluate(() => G.player.receive([G.player.inv.find(t => t !== null)])); await page.keyboard.press('Escape'); await until(() => G.player.ui === 'menu')
  }
  assert.deepEqual(errors, []); await ctx.close()
}
;(async () => { const b = await chromium.launch({ args: FLAGS }); try { await one(b, true); console.log('  captured: turns past both edges, leaves, is captured again'); await one(b, false); console.log('  refused: looks around, keeps turning at the edge, hits, menu'); console.log('OK · mouse') } finally { await b.close() } })().catch(e => { console.error(String(e.stack || e).slice(0, 1500)); process.exitCode = 1 })
