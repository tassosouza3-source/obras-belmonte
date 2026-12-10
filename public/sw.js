'use strict';
importScripts('/sync-model.js','/sync-store.js');
const CACHE='belmonte-shell-v2-__VERSION__';
const SHELL=['/','/index.html','/style.css','/app.js','/sync-model.js','/sync-store.js','/bm-model.js','/xlsx-io.js','/vendor/pdf-lib.js','/bm-pdf.js','/bm-report.js','/bm-editor.js','/bm-template.xlsx','/report-letterhead.png','/manifest.webmanifest','/app-icon.svg'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(SHELL);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('belmonte-shell-')&&k!==CACHE)await caches.delete(k);await self.clients.claim()})()));
self.addEventListener('sync',event=>{if(event.tag==='belmonte-sync')event.waitUntil(SyncStore.flush())});
self.addEventListener('message',event=>{if(event.data==='sync')event.waitUntil(SyncStore.flush().catch(()=>{}))});
self.addEventListener('fetch',event=>{
 const url=new URL(event.request.url);if(url.origin!==self.location.origin||event.request.method!=='GET')return;
 if(/^\/api\/files\/[a-f0-9]{64}$/.test(url.pathname)){event.respondWith((async()=>{try{const f=await SyncStore.file(url.pathname);if(f)return new Response(f.blob,{headers:{'Content-Type':f.blob.type}})}catch{}return fetch(event.request)})());return}
 if(url.pathname.startsWith('/api/'))return;
 if(event.request.mode==='navigate')event.respondWith(fetch(event.request).catch(async()=>{const c=await caches.open(CACHE);return c.match('/')}));
 else if(SHELL.includes(url.pathname))event.respondWith((async()=>{const c=await caches.open(CACHE);return await c.match(url.pathname)||fetch(event.request)})());
});
