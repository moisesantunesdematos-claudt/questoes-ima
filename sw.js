/* Service worker: guarda o app no aparelho para funcionar sem internet.
   Estratégia: responde do cache e atualiza em segundo plano (a nova versão vale na próxima abertura). */
const CACHE = 'ima-questoes-v1';
const ARQUIVOS = ['./', './index.html', './app_questoes_ima.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const salvo = await c.match(req, {ignoreSearch: true});
    const rede = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => salvo);
    return salvo || rede;
  }));
});
