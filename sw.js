// Macht die App offline nutzbar. VERSION setzt tools/release.mjs automatisch,
// dadurch merken die Handys, dass es eine neue Fassung gibt.
const VERSION = 'f757dc823b';
const FILES = ['./', 'app.css', 'manifest.webmanifest', 'js/app.js', 'js/logic.js', 'js/store.js', 'js/seed.js', 'js/config.js', 'vendor/firebase.js', 'vendor/schrift.woff2', 'icons/topf.svg', 'icons/topf-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open('kh-' + VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('kh-') && k !== 'kh-' + VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'neu') self.skipWaiting(); });
// Erinnerungen aus helfer/Code.gs
self.addEventListener('push', e => {
  let d = {}; try { const j = e.data.json(); d = j.data || {}; } catch { /* leere Nachricht */ }
  e.waitUntil(self.registration.showNotification(d.titel || 'Küchenhelfer', { body: d.text || '', icon: 'icons/topf-192.png', lang: 'de', tag: 'kh-' + (d.art || 'info'), renotify: true, requireInteraction: true, data: d.art || '',
    actions: d.art === 'check' ? [{ action: 'letzte', title: 'Wie letzte Woche' }, { action: 'neu', title: 'Eintragen' }] : [] }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.action === 'letzte' ? './?wie=letzte' : e.notification.data === 'plan' ? './#plan' : './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].navigate(url).then(c => (c || l[0]).focus()) : self.clients.openWindow(url)));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // Teilen aus anderen Apps: kurz ablegen, dann die App öffnen
  if (e.request.method === 'POST' && u.href.split('?')[0] === self.registration.scope) return e.respondWith((async () => {
    const f = await e.request.formData(), c = await caches.open('geteilt');
    for (const k of await c.keys()) await c.delete(k);
    await c.put('text', new Response(['titel', 'text', 'link'].map(k => f.get(k)).filter(Boolean).join('\n')));
    const b = f.getAll('bilder').filter(x => x.size).slice(0, 4); for (let i = 0; i < b.length; i++) await c.put('bild' + i, new Response(b[i]));
    return Response.redirect('./?geteilt=1', 303);
  })());
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open('kh-' + VERSION).then(c => c.match(key)).then(r => r || fetch(e.request)));
});
