'use strict';
const SyncStore=(()=>{
 const DB_NAME='belmonte-offline-v2',QUEUE='Fila de Sincronização';let dbPromise,running=false;
 const channel=typeof BroadcastChannel!=='undefined'?new BroadcastChannel('belmonte-sync-v2'):null;
 let listener=()=>{};
 if(channel)channel.onmessage=()=>listener();
 const emit=()=>{channel?.postMessage('updated');listener()};
 const req=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 function db(){return dbPromise||=(new Promise((resolve,reject)=>{const r=indexedDB.open(DB_NAME,1);r.onupgradeneeded=()=>{r.result.createObjectStore('meta');r.result.createObjectStore(QUEUE,{keyPath:'seq',autoIncrement:true});r.result.createObjectStore('files',{keyPath:'url'})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)}))}
 async function tx(names,mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(names,mode);let result,error; t.oncomplete=()=>resolve(result);t.onerror=t.onabort=()=>reject(error||t.error||Error('Não foi possível salvar no aparelho.'));Promise.resolve(fn(t)).then(v=>result=v).catch(e=>{error=e;t.abort()})})}
 const blank=()=>({server:[],revision:0,initialized:false,generation:0,savedAt:null});
 async function read(){return tx(['meta',QUEUE],'readonly',async t=>{const meta=await req(t.objectStore('meta').get('state'))||blank();const queue=await req(t.objectStore(QUEUE).getAll());const progress=await req(t.objectStore('meta').get('progress'));return {...meta,progress,queue,records:SyncModel.project(meta.server,queue)}})}
 async function cache(state){await tx(['meta'],'readwrite',async t=>{const s=t.objectStore('meta'),m=await req(s.get('state'))||blank();if(state.revision>=m.revision){s.put({...m,server:state.records,revision:state.revision,initialized:true,savedAt:new Date().toISOString(),generation:m.generation+1},'state')}});emit()}
 async function enqueue(before,after,generation){const changes=SyncModel.diff(before,after);if(!changes.length)return;await tx(['meta',QUEUE],'readwrite',async t=>{const s=t.objectStore('meta'),m=await req(s.get('state'))||blank();if(m.generation!==generation&&!SyncModel.same(SyncModel.project(m.server,await req(t.objectStore(QUEUE).getAll())),before))throw Error('Os dados deste aparelho foram atualizados em outra aba. Feche e reabra o formulário antes de salvar.');t.objectStore(QUEUE).add({id:crypto.randomUUID(),createdAt:new Date().toISOString(),changes,status:'pending'});s.put({...m,initialized:true,generation:m.generation+1},'state')});emit();await registerSync()}
 async function stage(data){if(/^\/api\/files\/[a-f0-9]{64}$/.test(data))return data;if(!data.startsWith('data:'))throw Error('Arquivo inválido.');const b=await(await fetch(data)).blob();if(b.size>25*1024*1024)throw Error('Cada arquivo pode ter até 25 MB.');const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await b.arrayBuffer()))].map(v=>v.toString(16).padStart(2,'0')).join(''),url='/api/files/'+hash;await tx(['files'],'readwrite',t=>{const store=t.objectStore('files');return req(store.get(url)).then(prior=>store.put({url,blob:b,uploaded:prior?.uploaded||false}))});return url}
 async function cacheFile(url,blob){await tx(['files'],'readwrite',t=>{t.objectStore('files').put({url,blob,uploaded:true})})}
 async function file(url){return tx(['files'],'readonly',t=>req(t.objectStore('files').get(url)))}
 async function request(path,options={}){const r=await fetch(path,{...options,cache:'no-store',signal:AbortSignal.timeout(60000)});let data;try{data=await r.json()}catch{throw Error('Resposta inválida. Reconecte e reabra o painel.')};if(!r.ok){const e=Error(data.error||'Falha na sincronização.');e.status=r.status;e.data=data;throw e}return data}
 async function updateHead(op,patch){await tx([QUEUE],'readwrite',async t=>{const s=t.objectStore(QUEUE),v=await req(s.get(op.seq));if(v?.id===op.id)s.put({...v,...patch})});emit()}
 async function acknowledge(op,state){await tx(['meta',QUEUE],'readwrite',async t=>{const s=t.objectStore(QUEUE),v=await req(s.get(op.seq));if(v?.id!==op.id)return;s.delete(op.seq);const m=t.objectStore('meta'),old=await req(m.get('state'))||blank();m.put({...old,server:state.records,revision:state.revision,initialized:true,generation:old.generation+1,savedAt:new Date().toISOString()},'state')});emit()}
 async function progress(value){await tx(['meta'],'readwrite',t=>{t.objectStore('meta').put({...value,updatedAt:Date.now()},'progress')});emit()}
 async function markUploaded(url){await tx(['files'],'readwrite',async t=>{const store=t.objectStore('files'),f=await req(store.get(url));if(f)store.put({...f,uploaded:true})})}
 async function drain(){
  if(running)return {busy:true};if(typeof navigator!=='undefined'&&navigator.onLine===false)return {offline:true};running=true;
  let completed=0,total=0,failed=false;
  try{
   total=(await read()).queue.length;await progress({active:true,total,completed,phase:total?'Preparando envio…':'Atualizando dados…'});
   while(true){const state=await read(),op=state.queue[0];if(!op||op.status==='conflict'||op.status==='rejected')break;total=Math.max(total,completed+state.queue.length);
    try{
     const refs=new Set(JSON.stringify(op.changes.map(c=>c.after)).match(/\/api\/files\/[a-f0-9]{64}/g)||[]),files=[];
     for(const url of refs){const f=await file(url);if(f&&!f.uploaded)files.push(f)}
     for(let i=0;i<files.length;i++){
      const f=files[i];await progress({active:true,total,completed,phase:'Enviando arquivo '+(i+1)+' de '+files.length+' da pendência '+(completed+1)+'…'});
      const r=await fetch(f.url,{method:'PUT',headers:{'Content-Type':f.blob.type||'application/octet-stream'},body:f.blob,signal:AbortSignal.timeout(90000)});if(!r.ok)throw Error('Falha ao enviar anexo. Ele continua salvo neste aparelho.');await markUploaded(f.url);
     }
     await progress({active:true,total,completed,phase:'Aguardando confirmação da pendência '+(completed+1)+'…'});
     const result=await request('/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation:op.id,createdAt:op.createdAt,changes:op.changes})});
     if(result.operation!==op.id)throw Error('Confirmação de envio inválida.');await acknowledge(op,result);completed++;
     await progress({active:true,total,completed,phase:'Confirmadas '+completed+' de '+total+' pendências'});
    }catch(e){failed=true;await updateHead(op,{status:e.status===409?'conflict':e.status>=400&&e.status<500?'rejected':'pending',error:e.message,remote:e.status===409?e.data:null});await registerSync();throw e}
   }
   const state=await request('/api/state');await cache(state);
  }catch(e){failed=true;throw e}
  finally{running=false;await progress({active:false,total,completed,failed,phase:failed?'Envio interrompido · pendências preservadas':'Verificação concluída'})}
 }
 async function flush(){if(navigator.locks)return navigator.locks.request('belmonte-sync-v2',{ifAvailable:true},lock=>lock?drain():{busy:true});return drain()}
 async function resolve(seq,choice){await tx(['meta',QUEUE],'readwrite',async t=>{const q=t.objectStore(QUEUE),head=(await req(q.getAll()))[0];if(!head||head.seq!==seq)return;if(head.status!=='conflict')throw Error('Atualize as pendências antes de continuar.');const m=t.objectStore('meta'),old=await req(m.get('state'))||blank(),remote=head.remote;if(choice==='local'){head.id=crypto.randomUUID();head.changes=head.changes.map(c=>({...c,before:remote.records.find(w=>w.id===c.id)||null}));head.status='pending';delete head.remote;delete head.error;q.put(head)}else q.delete(seq);if(remote.revision>=old.revision)m.put({...old,server:remote.records,revision:remote.revision,generation:old.generation+1},'state')});emit();await registerSync()}
 async function retry(){const s=await read();if(s.queue[0]?.status==='rejected')await updateHead(s.queue[0],{status:'pending'});return flush()}
 async function registerSync(){try{if(typeof window!=='undefined'&&'serviceWorker'in navigator){const r=await navigator.serviceWorker.getRegistration();if(r?.sync)await r.sync.register('belmonte-sync')}}catch{}}
 return {read,cache,enqueue,stage,file,cacheFile,flush,resolve,retry,registerSync,onChange(fn){listener=fn},request};
})();
