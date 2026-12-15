const VERSION = "app-v6";
const ARCHIVOS = [
  "./", "./index.html", "./estilos.css", "./config.js", "./manifest.webmanifest",
  "./app.js", "./util.js", "./google.js", "./datos.js", "./navegacion.js", "./portadas.js",
  "./sininternet.js", "./vistas.js", "./reproductor.js", "./menus.js", "./buscar.js", "./enlinea.js",
  "./icono-180.png", "./icono-192.png", "./icono-512.png",
];

self.addEventListener("install", (evento) => {
  evento.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(ARCHIVOS)));
  self.skipWaiting();
});

self.addEventListener("activate", (evento) => {
  evento.waitUntil(
    caches.keys().then((claves) =>
      Promise.all(claves.filter((c) => c.startsWith("app-") && c !== VERSION).map((c) => caches.delete(c)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (evento) => {
  const url = new URL(evento.request.url);
  if (evento.request.method !== "GET" || url.origin !== location.origin) return;
  evento.respondWith(
    fetch(evento.request)
      .then((respuesta) => {
        if (respuesta.ok) {
          const copia = respuesta.clone();
          caches.open(VERSION).then((cache) => cache.put(evento.request, copia));
        }
        return respuesta;
      })
      .catch(() =>
        caches.match(evento.request, { ignoreSearch: true }).then((guardada) => guardada || caches.match("./"))
      )
  );
});
