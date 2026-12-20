// Garde l'app disponible hors connexion. Réseau d'abord, mais jamais plus de 0,8 s :
// au-delà, la copie gardée s'affiche tout de suite et la nouvelle version sert à l'ouverture suivante.
const CACHE = 'nid-v13';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== 'nid-badge' && k !== 'nid-photos').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // no-cache : le téléphone redemande toujours au serveur si la page a changé (sinon GitHub la laisse 10 min en cache).
  const net = fetch(req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache' }) : new Request(req, { cache: 'no-cache' }))
    .then((res) => {
      if (res.ok) { const copy = res.clone(); return caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}).then(() => res); }
      return res;
    });
  const cached = () => caches.match(req, { ignoreSearch: true }).then((r) => r || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
  e.waitUntil(net.catch(() => {}));
  // Réseau lent (réveil du téléphone, 4G faible) : après 0,8 s on affiche la version gardée, sans attendre.
  // La version téléchargée remplace la copie en arrière-plan et sert à la prochaine ouverture.
  e.respondWith(new Promise((resolve) => {
    let done = false;
    const fin = (r) => { if (!done && r) { done = true; resolve(r); } };
    net.then(fin, () => cached().then((r) => fin(r || Response.error())));
    setTimeout(() => { cached().then(fin); }, 800);
  }));
});

// Notification de la veille (et notification de test), envoyée par le script Google.
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch (err) { m = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title || 'Le Nid', {
      body: m.body || 'Rappel pour demain',
      tag: m.tag || 'nid',
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { url: './' }
    }),
    bumpBadge()
  ]));
});

// Pastille rouge sur l'icône : +1 à chaque notification, effacée à l'ouverture de l'app.
const BADGE = 'nid-badge';
async function bumpBadge() {
  try {
    const c = await caches.open(BADGE);
    const r = await c.match('n');
    const n = (r ? parseInt(await r.text(), 10) || 0 : 0) + 1;
    await c.put('n', new Response(String(n)));
    if (self.navigator.setAppBadge) await self.navigator.setAppBadge(n);
  } catch (err) {}
}

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    const w = ws.find((c) => 'focus' in c);
    return w ? w.focus() : self.clients.openWindow('./');
  }));
});

// Demande de la page : effacer la pastille (à l'ouverture de l'app).
self.addEventListener('message', (e) => {
  if (!e.data || !e.data.clearBadge) return;
  e.waitUntil((async () => {
    try { await caches.delete(BADGE); } catch (err) {}
    try { if (self.navigator.clearAppBadge) await self.navigator.clearAppBadge(); else if (self.navigator.setAppBadge) await self.navigator.setAppBadge(0); } catch (err) {}
  })());
});
