// Network first, so updates arrive straight away; the saved copy is used when offline.
const CACHE='desktop-siege-1';
const FILES=['./','game.js','lines.json','voice/guns.mp3','voice/swatted.mp3','voice/hands.mp3','voice/place.mp3','voice/placed.mp3','voice/flick.mp3','voice/flicked.mp3','voice/grab.mp3','voice/grabbed.mp3','voice/block.mp3','voice/blocked.mp3','voice/safe.mp3','voice/menu.mp3','voice/ready.mp3','voice/close1.mp3','voice/close2.mp3','voice/close3.mp3','voice/big.mp3','voice/army.mp3','voice/good1.mp3','voice/good2.mp3','voice/move.mp3','voice/peace.mp3','voice/again.mp3','manifest.webmanifest','lib/three.module.min.js','lib/three.core.min.js','lib/lilita.woff2','lib/nunito600.woff2','lib/nunito800.woff2','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('desktop-siege-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const c=r.clone();e.waitUntil(caches.open(CACHE).then(k=>k.put(e.request,c)))}return r}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||Response.error())));
});
