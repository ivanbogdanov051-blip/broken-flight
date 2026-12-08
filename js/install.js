// The game as an app: the Install buttons, and a copy of all files for playing without internet.
const buttons = document.querySelectorAll('[data-install]'), ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const inApp = navigator.standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
let ask = null; const show = on => { for (const b of buttons) b.hidden = !on; };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; show(true); });
addEventListener('appinstalled', () => { ask = null; show(false); });
if (ios && !inApp) show(true);                              // iPhones cannot be asked, only told how
for (const b of buttons) b.onclick = async () => {
  if (!ask) { for (const p of document.querySelectorAll('.howto')) p.hidden = false; return; }
  const e = ask; ask = null; show(false); e.prompt(); await e.userChoice;   // a prompt works once; the browser offers a new one if it was declined
};

if ('serviceWorker' in navigator) addEventListener('load', async () => {
  try {
    await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; const c = await caches.open('broken-flight');
    // the first visit loaded everything before the service worker was there: store those files now
    const own = performance.getEntriesByType('resource').map(r => r.name.split(/[?#]/)[0]).filter(u => u.startsWith(new URL('./', location.href).href));
    for (const u of new Set([new URL('./', location.href).href, ...own])) if (!await c.match(u)) await c.add(u);
  } catch { /* private window or no space: the game still works online */ }
});
