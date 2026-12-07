// Service worker do app dos pais.
// Guarda a "casca" do app para abrir rápido e funcionar como app instalado.
// Os dados (/api) SEMPRE vêm da rede, para mostrar na hora o que a escola lançou.
const VERSAO = 'bella-app-v1';
const CASCA = [
  '/app/',
  '/app/index.html',
  '/app/app.css',
  '/app/app.js',
  '/app/manifest.json',
  '/css/tema.css',
  '/js/comum.js',
  '/assets/logo.jpg',
  '/assets/icones/icone-192.png',
  '/assets/icones/icone-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(CASCA)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.pathname.startsWith('/api/')) return; // dados: sempre da rede

  // Arquivos do app: rede primeiro (pega atualizações), cache se estiver offline.
  e.respondWith(
    fetch(e.request)
      .then((resp) => {
        if (resp.ok && (url.origin === location.origin || url.hostname.endsWith('gstatic.com') || url.hostname.endsWith('googleapis.com'))) {
          const copia = resp.clone();
          caches.open(VERSAO).then((c) => c.put(e.request, copia));
        }
        return resp;
      })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/app/index.html'))),
  );
});

// Pronto para notificações push no futuro (ver CLAUDE.md, próximos passos).
self.addEventListener('push', (e) => {
  const dados = e.data ? e.data.json() : { titulo: 'Sala de Dança Bella', mensagem: 'Você tem uma novidade no app.' };
  e.waitUntil(self.registration.showNotification(dados.titulo, {
    body: dados.mensagem, icon: '/assets/icones/icone-192.png', badge: '/assets/icones/icone-192.png', data: { url: '/app/#avisos' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data?.url || '/app/'));
});
