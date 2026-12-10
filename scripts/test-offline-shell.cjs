const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const events={},shell=new Map();let fail=false,claimed=false,sync=0;
const cache={async addAll(urls){for(const u of urls)shell.set(u,new Response('cached:'+u))},async match(u){return shell.get(u)?.clone()}};
const ctx=vm.createContext({URL,Response,console,importScripts(){},SyncStore:{flush:async()=>sync++,file:async u=>u.endsWith('a'.repeat(64))?{blob:new Blob(['local-photo'],{type:'image/png'})}:null},self:{location:{origin:'https://test'},clients:{claim:async()=>claimed=true},skipWaiting:async()=>{},addEventListener:(type,fn)=>events[type]=fn},caches:{open:async()=>cache,keys:async()=>['belmonte-shell-old','unrelated'],delete:async key=>assert.equal(key,'belmonte-shell-old')},fetch:async()=>{if(fail)throw Error('Network offline');return new Response('network')}});
vm.runInContext(fs.readFileSync('public/sw.js','utf8'),ctx);
async function lifetime(event){let pending;event({waitUntil:p=>pending=p});await pending}
async function get(path,mode){let pending;events.fetch({request:{url:'https://test'+path,method:'GET',mode},respondWith:p=>pending=p});return pending?await pending:null}
(async()=>{
 await lifetime(events.install);assert(shell.has('/bm-template.xlsx'));assert(shell.has('/sync-store.js'));await lifetime(events.activate);assert(claimed);
 fail=true;assert.equal(await(await get('/','navigate')).text(),'cached:/');assert.equal(await(await get('/app.js')).text(),'cached:/app.js');assert.equal(await get('/api/state'),null);assert.equal(await(await get('/api/files/'+'a'.repeat(64))).text(),'local-photo');
 let p;events.sync({tag:'belmonte-sync',waitUntil:v=>p=v});await p;assert.equal(sync,1);
 console.log('Offline shell passed: installation, cache cleanup, navigation without network, static files, local photos, API bypass and background trigger.');
})().catch(e=>{console.error(e);process.exitCode=1});
