// The exact file for IU Arena: does it start on both screens, does progress come back?   Run with: node qa/arena-launch.cjs [pc|phone|save]
// checkLaunch is the test from the guide of IU (v1), unchanged. After it the same file runs under the script rules of Arena.
const assert = require('node:assert/strict'), { chromium } = require('playwright'), { open, Hub, FLAGS, file } = require('./arena-env.cjs')
async function checkLaunch(browser, html, touch) {
  const viewport = touch ? {width:390,height:844} : {width:1280,height:720}
  const ctx = await browser.newContext({viewport, hasTouch:touch, isMobile:touch, offline:true, serviceWorkers:'block'})
  try {
    const page = await ctx.newPage(), issues = []
    page.setDefaultTimeout(5000)
    page.on('pageerror', e => issues.push(e.name))
    page.on('dialog', d => { issues.push('dialog'); d.dismiss().catch(()=>{}) })
    await ctx.route('**/*', route => { issues.push('external'); return route.abort() })
    await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock" style="border:0;width:100vw;height:100vh"></iframe>')
    const [f] = await Promise.all([
      page.waitForEvent('framenavigated', {predicate: frame => frame.url()==='about:srcdoc'}),
      page.locator('iframe').evaluate((f, code) => { f.srcdoc = code }, html)
    ])
    await f.waitForLoadState()
    const state = () => f.evaluate(async () => {
      const value = await globalThis.IUArenaTest.state()
      if (!['string','number','boolean'].includes(typeof value)) throw Error('state')
      return String(value).slice(0,512)
    })
    const before = await state()
    const start = f.locator('[data-iu-start]').first()
    const r = await start.count() ? await start.boundingBox() : null
    const x = r ? r.x+r.width/2 : viewport.width/2
    const y = r ? r.y+r.height/2 : viewport.height/2
    if (touch) await page.touchscreen.tap(x,y)
    else { await page.mouse.click(x,y); await page.keyboard.press('ArrowRight') }
    await page.waitForTimeout(700)
    if (before === await state()) issues.push('input')
    if (await f.evaluate(() => document.documentElement.scrollWidth > innerWidth+5)) issues.push('width')
    if (issues.length) throw Error(viewport.width+' '+issues.join(', '))
  } finally { await ctx.close() }
}
const limit = (p, s) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error(`took longer than ${s} s`)), s * 1000).unref())])
const run = {
  async pc(b) { await limit(checkLaunch(b, file(), false), 45) }, async phone(b) { await limit(checkLaunch(b, file(), true), 45) },
  async save(b) {
    const errors = [], a = await open(b, new Hub(), { errors }); assert.equal(await a.call('state'), 'title'); await a.frame.locator('[data-iu-start]').click(); assert.notEqual(await a.call('state'), 'title')
    assert.equal(await a.call('save'), true); const p = await a.call('progress'), saved = await a.saved(); assert.ok(saved['progress.v1'], 'progress.v1 exists'); assert.ok(JSON.stringify({ rev: 0, values: saved }).length < 524288); assert.equal(await a.ev(() => __qa.blocked), ''); await a.close()
    const c = await open(b, new Hub(), { errors, saved, phone: true }); assert.equal(await c.call('progress'), p, 'the same before the first touch'); assert.deepEqual(errors, []); assert.equal(await c.ev(() => __qa.blocked), ''); await c.close(); return p
  },
}
const one = async k => { const b = await chromium.launch(k === 'save' ? { args: FLAGS } : {}); try { const t = Date.now(), r = await run[k](b); console.log(`OK · ${k} · ${((Date.now() - t) / 1000).toFixed(1)} s${r ? ' · ' + r : ''}`) } finally { await b.close() } }
;(async () => { const size = Buffer.byteLength(file()); assert.ok(size < 16 * 1048576); for (const k of process.argv[2] ? [process.argv[2]] : Object.keys(run)) await one(k) })().catch(e => { console.error(String(e.stack || e).slice(0, 1500)); process.exitCode = 1 })
