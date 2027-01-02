// Service worker do app web (gerado no build pelo vite.config.ts, que preenche a versão e a lista da casca).
// 1) Acrescenta os cabeçalhos de isolamento (COOP/COEP) que o GitHub Pages não manda: sem eles o WebAssembly
//    com várias threads não funciona. 2) Guarda o app para funcionar sem internet: a "casca" (página, código,
//    estilos, ícones) na instalação e o resto (modelos, ONNX Runtime, dados) na 1ª vez que é usado.
const VERSION = "0.1.0-mydsyovq";
const SHELL = ["index.html","manifest.webmanifest","icon.png","icon-192.png","icon-512.png","assets/index-D0EMK9zp.js","assets/export.worker-CN6Bu_yR.js","assets/flac.worker-CVzR8RcV.js","assets/index-CvXoeydf.css","assets/job.worker-CPAOPYnR.js","assets/mixer.worklet-DRUaQiYJ.js","assets/notes.worker-CaT_37PA.js","assets/aacTrack-CbdCTc0l.js","assets/aacTrack-DxWFGS8g.js","assets/aacTrack-EXFuUgiV.js"];
const SHELL_CACHE = `ms-shell-${VERSION}`;
const FILES_CACHE = "ms-files-d93ae926f3";
const SCOPE = self.registration.scope; // termina em /app/

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL.map((f) => SCOPE + f))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if ((k.startsWith("ms-shell-") && k !== SHELL_CACHE) || (k.startsWith("ms-files-") && k !== FILES_CACHE)) await caches.delete(k);
    }
    await self.clients.claim();
  })());
});

// O app decide (lib/isolation.ts) e grava "1"/"0" aqui; sem a marca, sem isolamento (os anúncios precisam disso).
async function wantsIsolation() {
  try {
    const hit = await (await caches.open("ms-flags")).match(SCOPE + "__isolate");
    return hit ? (await hit.text()) === "1" : false;
  } catch { return false; }
}

function isolate(res) {
  if (!res || res.status === 0 || res.type === "opaque") return res;
  const h = new Headers(res.headers);
  h.set("Cross-Origin-Opener-Policy", "same-origin");
  h.set("Cross-Origin-Embedder-Policy", "credentialless");
  h.set("Cross-Origin-Resource-Policy", "cross-origin");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

async function shellOrNetwork(req) {
  const hit = await caches.match(req, { cacheName: SHELL_CACHE });
  if (hit) return hit;
  const files = await caches.open(FILES_CACHE);
  const saved = await files.match(req);
  if (saved) return saved;
  const res = await fetch(req);
  if (res.ok && req.method === "GET") await files.put(req, res.clone());
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !req.url.startsWith(SCOPE)) return;
  if (req.headers.has("range")) return; // pedidos parciais vão direto para a rede
  // O modelo de separação tem o próprio cache, trocado pela versão (engine/model.js): aqui ele passaria
  // a cópia antiga adiante depois de uma atualização (e ocuparia o espaço duas vezes).
  if (req.url.includes("/models/htdemucs_6s.") || req.url.includes("/models/drumsep.") || req.url.includes("/models/guitar_split") || req.url.includes("/models/guitar_tab")) return;
  if (req.mode === "navigate") {
    // página: rede primeiro (versão nova), cópia guardada sem internet
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        return (await wantsIsolation()) ? isolate(res) : res;
      } catch {
        const page = await caches.match(SCOPE + "index.html", { cacheName: SHELL_CACHE });
        return (await wantsIsolation()) ? isolate(page) : page;
      }
    })());
    return;
  }
  e.respondWith(shellOrNetwork(req).then(isolate));
});
