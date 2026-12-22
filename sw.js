// Service worker: deixa o app abrir sem internet (PWA).
//
// Estratégia "rede primeiro": com internet, sempre pega a versão nova e guarda
// uma cópia; sem internet, usa a cópia guardada. Assim nunca fica preso numa
// versão velha, e não precisa listar os arquivos à mão.
// Obs.: dentro do link do claude.ai o service worker é bloqueado; ele só
// funciona quando o app está num endereço próprio (ex.: GitHub Pages).

const CACHE = 'dj-assistido-v9';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    // cache "no-cache": sempre pergunta ao servidor se tem versão nova
    // (sem isso o navegador reaproveita arquivos de até 10 min atrás).
    fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }))
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || Response.error())),
  );
});
