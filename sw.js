'use strict';
const PREFIX='saathi-en-hi-'+self.registration.scope+'-',VERSION=PREFIX+'pages-19adb8b8d9670a0c',ASSETS=["INDIC-NOTICE.txt", "PAAR-NOTICE.txt", "SHA256-NOTICE.txt", "app.js", "bridge.js", "core.js", "history.js", "saathi.html", "indic-data.js", "indic.js", "iosreport.js", "offline.js", "paar-data.js", "paar.js", "pack.js", "providers.js", "report.js", "saillogo.webp", "sha256.js", "site.js", "style.css", "workspace.js", "manifest.webmanifest", "mark180.png", "mark192.png", "mark512.png"];
self.addEventListener('install',e=>e.waitUntil(caches.open(VERSION).then(c=>c.addAll(ASSETS))));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==VERSION)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const r=event.request;if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
 const file=new URL(r.url).pathname.slice(new URL(self.registration.scope).pathname.length)||'index.html';
 if(!ASSETS.includes(file))return;
 event.respondWith(caches.open(VERSION).then(async c=>(await c.match(file))||fetch(r)));
});
