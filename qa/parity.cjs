// Is the game for IU Arena the same as the original? Both run side by side on both screens, through every menu and one episode.
// Run with: node qa/parity.cjs [pc|phone] [menus|episode]     ORIGINAL=<folder> compares with a clean copy of the original (default: this folder)
// Pairs of pictures go to qa/.out/parity/. checkParity is the check from IU, unchanged. The Arena file itself is not changed.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), http = require('node:http'), { chromium } = require('playwright'), { harness, file, FLAGS, inside } = require('./arena-env.cjs')
const ROOT = path.resolve(process.env.ORIGINAL || path.join(__dirname, '..')), OUT = path.join(__dirname, '.out/parity'), sleep = n => new Promise(r => setTimeout(r, n))
async function checkParity(original, arena) {
  async function inspect(page) {
    const controls = await page.evaluate(() => Array.from(
      document.querySelectorAll('button,select,[role="button"]')
    ).filter(e => e.checkVisibility({visibilityProperty:true,opacityProperty:true}))
      .map(e => (e.id || e.getAttribute('aria-label') || e.innerText.trim()) +
        (e.options ? '/' + e.options.length : '') + (e.disabled ? '/disabled' : '')));
    // Observe live contexts without calling getContext() or changing the game.
    const cdp = await page.context().newCDPSession(page);
    const gl = [];
    try {
      for (const type of ['WebGLRenderingContext','WebGL2RenderingContext']) {
        const {result} = await cdp.send('Runtime.evaluate',{expression:'window.'+type+'?.prototype'});
        if (!result.objectId) continue;
        const {objects} = await cdp.send('Runtime.queryObjects',{prototypeObjectId:result.objectId});
        const list = await cdp.send('Runtime.callFunctionOn',{
          objectId:objects.objectId,returnByValue:true,
          functionDeclaration:'function(){return this.filter(g => !g.isContextLost() && g.canvas?.isConnected && g.canvas.checkVisibility({visibilityProperty:true,opacityProperty:true})).map(g => g.canvas.id || "canvas")}'
        });
        if (list.exceptionDetails) throw Error('Cannot inspect WebGL');
        gl.push(...list.result.value.map(id => type + '/' + id));
      }
    } finally { await cdp.detach(); }
    return [...gl,...controls];
  }
  const expected = await inspect(original), actual = await inspect(arena);
  if (!expected.length) throw Error('Add checks for this scene');
  const missing = expected.filter(key => {
    const i = actual.indexOf(key);
    if (i < 0) return true;
    actual.splice(i,1);
    return false;
  });
  if (missing.length) throw Error('Compare with original: ' + missing.join(', '));
  return { same: expected.length, more: actual }
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const serve = () => new Promise(ok => { const s = http.createServer((q, r) => { const u = new URL(q.url, 'http://x').pathname, f = path.join(ROOT, u === '/' ? 'index.html' : u); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'text/plain' }); fs.createReadStream(f).pipe(r) }).listen(0, '127.0.0.1', () => ok(s)) })
// what the game draws and with what: read from the running renderer, so that a cheaper picture would show
const picture = p => p.evaluate(() => { const R = G.render, g = R.r.getContext(), W = G.world, i = R.r.info.render, s = R.scene || {}; return { q: R.q, auto: R.auto, scale: R.scale, size: [g.drawingBufferWidth, g.drawingBufferHeight], shadow: [R.sun.castShadow, R.sun.shadow.mapSize.x], structures: W.structs.length, pieces: [...W.pieces.values()].filter(p => p.nat).length, geometries: Object.keys(R.stat ? Object.fromEntries(R.stat) : {}).length > 10, emotes: document.querySelectorAll('#emos button').length, bar: document.querySelectorAll('#bar button').length } })
async function main(kind, part) {
  const t0 = Date.now(), phone = kind === 'phone', viewport = phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, server = await serve(), url = `http://127.0.0.1:${server.address().port}/`, b = await chromium.launch({ args: FLAGS }), errors = []; fs.mkdirSync(OUT, { recursive: true })
  try {
    const open = async arena => {
      const ctx = await b.newContext({ viewport, hasTouch: phone, isMobile: phone, serviceWorkers: 'block' }), p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push((arena ? 'arena ' : 'original ') + e.message))
      await ctx.route(u => !u.href.startsWith(url), r => r.abort()); if (arena) { await ctx.route(url, r => r.fulfill({ contentType: 'text/html', body: arena })); await p.exposeFunction('__iuOut', () => {}); await p.addInitScript(`(${harness})({})`) }   // nobody else is in this room
      await p.goto(url); await p.waitForFunction(() => !document.getElementById('go').disabled, null, { timeout: 60000 }); return p
    }
    const rows = { push(x) { console.log(`  ${((Date.now() - t0) / 1000).toFixed(0)} s ${kind} ${x}`); this.last = x } }
    const tap = (p, s) => phone ? p.locator(s).tap() : p.locator(s).click()
    if (part === 'menus') {   // the exact file, moved only with real keys, clicks and touches
    const pair = await Promise.all([open(null), open(file())]), [o, a] = pair, all = f => Promise.all(pair.map(f))
    const scene = async name => { await sleep(300); let r, e; for (let i = 0; i < 4; i++) try { r = await checkParity(o, a); e = null; break } catch (x) { e = x; await sleep(700) } if (e) { e.message = name + ': ' + e.message; throw e } rows.push(`${name} ${r.same}`); if (r.more.length) rows.push(`(also in Arena: ${[...new Set(r.more)].join(', ')})`); await Promise.all([o.screenshot({ path: `${OUT}/${kind}-${name}-original.png` }), a.screenshot({ path: `${OUT}/${kind}-${name}-arena.png` })]) }
    const key = k => all(p => p.keyboard.press(k)), see = (s, on = true) => all(p => p.locator(s).waitFor({ state: on ? 'visible' : 'hidden' }))
    // on a phone some buttons say what is near. Both pilots start somewhere, so they go up into empty air before every look
    const up = async () => { if (phone) await all(async p => { await p.evaluate(() => document.exitPointerLock()); const c = await p.context().newCDPSession(p), q = await p.locator('[data-act=jet]').boundingBox(), finger = (type, touchPoints) => c.send('Input.dispatchTouchEvent', { type, touchPoints }); await finger('touchStart', [{ x: q.x + q.width / 2, y: q.y + q.height / 2 }]); await sleep(1600); await finger('touchEnd', []); await c.detach() }) }
    // a pilot can hit the ground while the pictures are taken, and that closes every window, in both games. Only then: start again and repeat the look
    const down = async () => (await all(p => p.locator('#dead').isVisible())).some(Boolean)
    const alive = () => all(async p => { for (const c of ['#closeShop', '#closeTp', '#closeEmote', '#resume', '#closeSays']) if (await p.locator(c).isVisible()) await tap(p, c); await p.evaluate(() => { document.exitPointerLock(); document.activeElement.blur() }); if (await p.locator('#dead').isVisible()) { await p.waitForFunction(() => !document.getElementById('respawn').disabled); await tap(p, '#respawn'); await p.locator('#dead').waitFor({ state: 'hidden' }) } })
    const look = async f => { for (let i = 0; ; i++) try { if (await down()) await alive(); await up(); return await f() } catch (e) { if (i > 3 || !await down()) throw e; console.log('  a pilot was knocked out, once more'); await alive() } }
    await scene('title'); await all(p => tap(p, '#go')); await see('#title', false)
    if (phone) { await sleep(700); console.log('  mouse captured on the phone: ' + (await all(p => p.evaluate(() => { const l = !!document.pointerLockElement; document.exitPointerLock(); return l }))).join(' / ')) }   // the original asks for the mouse on phones too. A real phone has none, but this browser is a computer's and then sends touches to the view
    await look(() => scene('flying'))
    if (phone) {
      for (const [act, box, close] of [['shop', '#shop', '#closeShop'], ['tp', '#tp', '#closeTp'], ['emotes', '#emote', '#closeEmote'], ['menu', '#menu', '#resume']]) await look(async () => { await all(p => tap(p, `[data-act=${act}]`)); await see(box); await scene(act); await all(p => tap(p, close)); await see(box, false) })
      await look(async () => { await all(p => tap(p, '[data-act=chat]')); await o.locator('#chatIn').waitFor(); await a.locator('#says').waitFor(); await scene('chat'); await a.locator('#phrases button').first().tap(); await o.evaluate(() => document.activeElement.blur()); await o.locator('#chatIn').waitFor({ state: 'hidden' }) })
      await look(() => all(p => tap(p, '[data-act=view]'))); await look(() => scene('first-person')); await look(async () => { await all(p => tap(p, '#bar .slot:nth-child(1)')); await scene('chest-in-hand') })
    } else {
      for (const [k, box] of [['Tab', '#invHelp'], ['KeyN', '#shop'], ['KeyJ', '#tp'], ['KeyV', '#emote']]) { await key(k); await see(box); await scene(box.slice(1)); await key(k === 'Tab' ? 'Tab' : 'Escape'); await see(box, false) }
      await key('KeyT'); await o.locator('#chatIn').waitFor(); await a.locator('#says').waitFor(); await scene('chat'); await key('Escape'); await see('#chatIn', false)
      await key('KeyY'); await scene('first-person'); await key('KeyY'); await key('KeyB'); await key('Digit1'); await scene('chest-in-hand')
      if (await o.locator('#menu').isHidden()) await o.keyboard.press('Escape'); if (await a.locator('#menu').isHidden()) await a.keyboard.press('Escape'); await see('#menu'); await scene('menu'); await all(p => tap(p, '#resume')); await see('#menu', false)
    }
    await all(p => p.context().close())
    } else {   // the same episode in both, from the same place with the same luck. The Arena copy only hands out its inside
    const two = await Promise.all([open(null), open(inside(file()))]), each = (f, x) => Promise.all(two.map(p => p.evaluate(f, x))), same = async (f, what, x) => { const [m, n] = await each(f, x); assert.deepEqual(n, m, what); return m }, pics = async n => { await Promise.all(two.map((p, i) => p.screenshot({ path: `${OUT}/${kind}-${n}-${i ? 'arena' : 'original'}.png` }))) }
    await Promise.all(two.map(p => p.waitForFunction(() => window.G?.ready))); await each(() => { let s = 12345; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647; G.bots.tick = () => {}; G.world.hostTick = () => {}; for (const a of [...G.actors.values()]) G.net.onMsg?.({}); for (const id of [...G.world.items.keys()]) G.world.unspawn(id) }); await Promise.all(two.map(p => tap(p, '#go'))); await Promise.all(two.map(p => p.waitForFunction(() => G.playing && G.me)))
    const pic = await Promise.all(two.map(picture)); assert.deepEqual(pic[1], pic[0], 'the same picture quality'); rows.push('picture ' + JSON.stringify(pic[0].q))
    // the same steps by hand: real time differs between two pages, the rules must not
    const res = await same(() => {
      const W = G.world, P = G.player, me = G.me, out = {}, pid = G.net.pid, round = v => Math.round(v * 1e4) / 1e4; out.kit = P.types(); out.coins = W.coins(pid); G.settings.shake = false; me.revive(0, 30, 0); me.god = me.noCrash = 1e9; me.vel.x = me.vel.y = me.vel.z = 0; P.yaw = me.yaw = 1; P.keys = {}; const run = (n, k = {}) => { P.keys = k; for (let i = 0; i < n; i++) { G.time += 1 / 60; W.stream(); P.step(); me.step(1 / 60); W.w.step(); me.after(); G.combat.step(1 / 60); W.step() } P.keys = {} }; W.later.length = 0
      run(60); out.fall = [me.pos.x, me.pos.y, me.pos.z].map(round); run(90, { Space: true, KeyW: true }); out.jet = [me.pos.x, me.pos.y, me.pos.z, me.energy].map(round); run(60, { Space: true, KeyW: true, ShiftLeft: true }); out.boost = [me.pos.x, me.pos.y, me.pos.z, me.energy].map(round); run(240); out.land = [me.pos.x, me.pos.y, me.pos.z].map(round); out.grounded = me.grounded
      const wall = [...W.pieces.values()].find(p => p.nat && p.y > 3 && p.hp > 0); W.hostHurt(wall, 1e6, [1, 0, 0], pid); out.broken = [wall.id, W.pieces.has(wall.id), W.pieces.size]; const c = P.inv[0]; let s; for (let i = 0; i < 400 && !s; i++) { const x = Math.round(me.pos.x + Math.cos(i) * (1.5 + i / 40)), z = Math.round(me.pos.z + Math.sin(i) * (1.5 + i / 40)), y = W.roofY(x, z, me.pos.y + 1); if (W.canPlace({ cls: 'free', k: 'chest' }, x, y, z, 0)) s = { x, y, z } }
      P.inv[0] = null; G.net.toHost({ k: 'place', l: [{ id: 'mychest', t: c, ...s, r: 0 }] }); out.chest = [s, W.chestsOf(pid).length]; me.fightAt = me.stoleAt = -99; const i = P.inv.findIndex(t => t !== null); G.net.toHost({ k: 'sell', t: P.remove(i) }); out.sold = [W.coins(pid), P.types()]; P.chest = 'mychest'; G.ui.put(P.inv.findIndex(t => t !== null)); out.stored = W.pieces.get('mychest').c.slice(); out.net = [G.auth, G.net.turn]
      me.god = me.noCrash = 0; me.hurt(1e4, null, 'gravity'); out.dead = [me.dead, P.types().length, document.getElementById('deadHow').textContent, document.getElementById('deadLoot').textContent]; return out
    }, 'the same episode'); rows.push(`episode: fall, jet, boost, landing, broken wall, chest, sale (${res.sold[0]} coins), knock-out`); await sleep(400); await pics('knocked-out')
    await Promise.all(two.map(p => p.waitForFunction(() => !document.getElementById('respawn').disabled))); assert.ok((await checkParity(two[0], two[1])).same > 0); if (phone) await each(() => document.exitPointerLock()); await Promise.all(two.map(p => phone ? tap(p, '#respawn') : p.keyboard.press('Space')));   // a computer sends clicks to the captured view, so there it is the space bar await Promise.all(two.map(p => p.waitForFunction(() => !G.me.dead))); await same(() => [G.world.pieces.get('mychest').c, G.player.types()], 'the same new start')
    // one still picture from the same spot at the same time of day
    await each(() => { G.playing = true; G.settings.quality = 'medium'; G.render.scale = 1; G.render.auto = null; G.render.apply(); const u = G.render.fp.uniforms; u.uGrey.value = u.uHurt.value = u.uBlur.value = 0; const c = G.render.cam, f = G.render.frame, set = G.render.setTime; G.render.setTime = () => set(.32); G.player.camera = () => { c.position.set(40, 40, 90); c.lookAt(0, 6, -20); c.fov = 65; c.updateProjectionMatrix(); G.focus = G.focusV = { x: 20, y: 10, z: 20 } }; G.me.teleport(30, 30, 40); G.me.step = () => {}; G.me.after = () => {}; G.world.viewDirty = true; document.getElementById('hud').hidden = true; document.getElementById('pad').hidden = true }); await sleep(3500); await pics('city')
    const diff = await two[0].evaluate(async ([x, y]) => { const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s }), d = await Promise.all([x, y].map(async s => { const i = await load(s), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data })); let n = 0, far = 0; for (let i = 0; i < d[0].length; i += 4) { const e = Math.abs(d[0][i] - d[1][i]) + Math.abs(d[0][i + 1] - d[1][i + 1]) + Math.abs(d[0][i + 2] - d[1][i + 2]); n += e; if (e > 60) far++ } const px = d[0].length / 4; return { mean: n / px / 3, far: far / px } }, ['original', 'arena'].map(n => fs.readFileSync(`${OUT}/${kind}-city-${n}.png`).toString('base64')))
    rows.push(`city picture: mean difference ${diff.mean.toFixed(2)} of 255, ${(diff.far * 100).toFixed(2)} % of the pixels differ clearly`); assert.ok(diff.mean < 4 && diff.far < .03, rows.last); }
    assert.deepEqual(errors, []); console.log(`OK · ${kind} ${part} · ${((Date.now() - t0) / 1000).toFixed(0)} s · ${viewport.width}×${viewport.height}`)
  } catch (e) { e.message += '\n' + errors.join('\n'); throw e } finally { await b.close(); server.close() }
}
;(async () => { for (const k of process.argv[2] ? [process.argv[2]] : ['pc', 'phone']) for (const p of process.argv[3] ? [process.argv[3]] : ['menus', 'episode']) await main(k, p) })().catch(e => { console.error(String(e.stack || e).slice(0, 2000)); process.exitCode = 1 })
