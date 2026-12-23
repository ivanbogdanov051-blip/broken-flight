// The original game (GitHub Pages version): does it still start, fly, save and reload?   Run with: node qa/pages-smoke.cjs
// Outside connections are blocked, so this never joins the public world.
const assert = require('node:assert/strict'), path = require('node:path'), { spawn } = require('node:child_process'), { chromium } = require('playwright'), { FLAGS } = require('./arena-env.cjs')
const PORT = 8099, url = `http://localhost:${PORT}/`, sleep = n => new Promise(r => setTimeout(r, n))
;(async () => {
  const server = spawn(process.execPath, [path.join(__dirname, '../scripts/serve.mjs')], { env: { ...process.env, PORT }, stdio: 'ignore' }), errors = []
  const browser = await chromium.launch({ args: FLAGS })
  try {
    await sleep(600)
    for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
      const phone = viewport.width < 500, context = await browser.newContext({ viewport, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' }), page = await context.newPage()
      await context.route(u => u.hostname !== 'localhost', r => r.abort())
      page.on('pageerror', e => errors.push(e.message))
      await page.goto(url); await page.waitForFunction(() => window.G?.ready, null, { timeout: 60000 })
      await page.locator('#go').click(); await page.waitForFunction(() => G.playing && G.me && !G.me.dead)
      const y0 = await page.evaluate(() => G.me.pos.y); await sleep(1500)
      const y1 = await page.evaluate(() => G.me.pos.y); assert.ok(y1 < y0, 'the pilot falls')
      await page.evaluate(() => { G.player.keys.Space = true }); await sleep(2500)
      const st = await page.evaluate(() => ({ y: G.me.pos.y, vy: G.me.vel.y, jet: G.me.jet, pack: G.player.types().length, kept: Object.keys(localStorage).sort() }))
      assert.ok(st.jet || st.vy > 0, 'the jetpack lifts'); assert.ok(st.pack > 0, 'starter kit'); assert.ok(st.kept.includes('bf_key') && st.kept.includes('bf_profile'), 'keeps using its own storage')
      await page.evaluate(() => { G.player.keys.Space = false; G.player.view(true); G.world.save() }); await page.reload()
      await page.waitForFunction(() => window.G?.ready, null, { timeout: 60000 }); assert.equal(await page.evaluate(() => G.settings.first), true)
      console.log(viewport.width, JSON.stringify({ y0, y1, ...st })); await context.close()
    }
    assert.deepEqual(errors, []); console.log('OK · original Pages version')
  } finally { await browser.close(); server.kill() }
})().catch(e => { console.error(e); process.exitCode = 1 })
