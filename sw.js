/* Funciona offline. Ao publicar mudanças, aumente a VERSAO. Não mexe no IndexedDB. */
const VERSAO='moises-estuda-v12';
const ARQUIVOS=['./','index.html','app_questoes_ima.html','estilo.css','dados.js','db.js','migrar.js','importar.js','caneta.js','questao.js','estudo.js','etapa3.js','leitor.js','audio.js','pdf.min.js','pdf.worker.min.js','pdf-lib.min.js','app.js','manifest.webmanifest','icon-192.png','icon-512.png','fundo.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSAO).then(c=>c.addAll(ARQUIVOS.map(a=>new Request(a,{cache:'reload'})))).then(()=>self.skipWaiting())));
// só apaga os próprios caches: o Kauan Estuda usa o mesmo endereço do GitHub
self.addEventListener('activate',e=>e.waitUntil(caches.keys()
  .then(l=>Promise.all(l.filter(k=>k==='ima-questoes-v1'||(k.startsWith('moises-estuda-')&&k!==VERSAO)).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin) return;
  e.respondWith(caches.open(VERSAO).then(c=>c.match(e.request,{ignoreSearch:true})).then(r=>r||fetch(e.request)));
});
