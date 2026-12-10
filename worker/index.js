const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const filePath=/^\/api\/files\/[a-f0-9]{64}$/;
const uuid=/^[a-f0-9-]{36}$/i;
const stages=['Aguardando projeto','Aguardando planilha','Pronta para licitar','ETP','Mapa de risco','Demanda','Anexo','Enviado','Aguardando contratação','A iniciar','Em atividade','Paralisada','Encerrada'];
function validDocs(obj){
 return obj&&obj.docs&&typeof obj.docs==='object'&&!Array.isArray(obj.docs)&&Object.values(obj.docs).every(f=>f&&typeof f.name==='string'&&filePath.test(f.data))&&Array.isArray(obj.waived);
}
const dateValue=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function validAmendments(w){
 if(w.amendments===undefined)return true;
 if(!Array.isArray(w.amendments)||new Set(w.amendments.map(a=>a?.id)).size!==w.amendments.length)return false;
 if(!w.amendments.every(a=>a&&uuid.test(a.id)&&dateValue(a.date)&&['Prazo','Quantidade','Prazo e quantidade'].includes(a.type)&&typeof a.reference==='string'&&(a.type==='Quantidade'||dateValue(a.newEnd))&&(a.type==='Prazo'||(a.amount===undefined?typeof a.description==='string'&&a.description.trim():typeof a.amount==='number'&&Number.isFinite(a.amount)))))return false;
 const terms=w.amendments.filter(a=>a.type!=='Quantidade').slice().sort((a,b)=>a.date.localeCompare(b.date));
 if(terms.length)return dateValue(w.amendmentBaseEnd)&&w.end===terms.at(-1).newEnd&&terms.every(a=>!w.start||a.newEnd>=w.start);
 return w.amendmentBaseEnd===undefined||dateValue(w.amendmentBaseEnd);
}
function validBudget(w){
 try{BMModel.validateWork(w);return true}catch{return false}
}
function validRecords(records){
 return Array.isArray(records)&&new Set(records.map(w=>w?.id)).size===records.length&&records.every(w=>
  w&&validBudget(w)&&validAmendments(w)&&['termAmendment','quantityAmendment'].every(key=>w[key]===undefined||['Não informado','Não','Sim'].includes(w[key]))&&uuid.test(w.id)&&typeof w.name==='string'&&w.name.trim()&&stages.includes(w.stage)&&validDocs(w)&&
  (!w.value||Number.isFinite(w.value)&&w.value>=0)&&Array.isArray(w.history)&&w.history.every(h=>typeof h.date==='string')&&
  Array.isArray(w.bms)&&new Set(w.bms.map(b=>b?.id)).size===w.bms.length&&w.bms.every(b=>b&&uuid.test(b.id)&&typeof b.number==='string'&&/^\d{4}-\d{2}$/.test(b.month)&&Number.isFinite(b.value)&&b.value>=0&&validDocs(b))&&
  Array.isArray(w.photos)&&w.photos.every(p=>p&&uuid.test(p.id)&&typeof p.date==='string'&&typeof p.caption==='string'&&filePath.test(p.data))
 );
}
async function load(env){
 const row=await env.DB.prepare('SELECT * FROM cloud_state WHERE id = 1').first();
 return row?{records:JSON.parse(row.records),revision:row.revision,migrations:JSON.parse(row.migrations),operation:row.operation}:{records:[],revision:0,migrations:[],operation:null};
}
async function persist(env,base,records,migrations,operation){
 const text=JSON.stringify(records);
 if(new TextEncoder().encode(text).length>1500000)throw new Error('O volume do cadastro excedeu a capacidade desta operação. Exporte o backup e contate o suporte.');
 const result=await env.DB.batch([
  env.DB.prepare('INSERT OR IGNORE INTO cloud_state (id) VALUES (1)'),
  env.DB.prepare('UPDATE cloud_state SET revision = revision + 1, records = ?, migrations = ?, operation = ?, updated_at = ? WHERE id = 1 AND revision = ?')
   .bind(text,JSON.stringify(migrations),operation,new Date().toISOString(),base)
 ]);
 return result[1].meta.changes===1;
}
async function digest(text){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
async function api(request,env,url){
 if(!env.DB||!env.BUCKET)return json({error:'Armazenamento online indisponível.'},503);
 if(!['GET','HEAD'].includes(request.method)){
  const origin=request.headers.get('Origin');
  if(origin&&origin!==url.origin)return json({error:'Origem inválida.'},403);
  if(request.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'Origem inválida.'},403);
 }
 if(filePath.test(url.pathname)){
  const key=url.pathname.slice('/api/files/'.length);
  if(request.method==='PUT'){
   const length=Number(request.headers.get('Content-Length'));
   if(length>25*1024*1024)return json({error:'Cada arquivo pode ter até 25 MB.'},413);
   const bytes=await request.arrayBuffer();
   if(bytes.byteLength>25*1024*1024)return json({error:'Cada arquivo pode ter até 25 MB.'},413);
   const actual=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
   if(actual!==key)return json({error:'O arquivo recebido está incompleto. Tente novamente.'},400);
   await env.BUCKET.put(key,bytes,{httpMetadata:{contentType:request.headers.get('Content-Type')||'application/octet-stream'}});
   return json({url:url.pathname});
  }
  if(request.method==='GET'||request.method==='HEAD'){
   const file=await env.BUCKET.get(key);
   if(!file)return json({error:'Arquivo não encontrado.'},404);
   const type=file.httpMetadata?.contentType||'application/octet-stream';
   return new Response(request.method==='HEAD'?null:file.body,{headers:{
    'Content-Type':type,'Content-Length':String(file.size),'Cache-Control':'private, max-age=3600',
    'X-Content-Type-Options':'nosniff','Content-Disposition':/^image\/(jpeg|png|webp|gif)$/.test(type)?'inline':'attachment'
   }});
  }
  return json({error:'Método inválido.'},405);
 }
 if(url.pathname==='/api/sync'&&request.method==='POST'){
  if(!request.headers.get('Content-Type')?.includes('application/json'))return json({error:'Formato inválido.'},415);
  const raw=await request.text();if(new TextEncoder().encode(raw).length>3200000)return json({error:'Operação muito grande. Exporte um backup e divida o cadastro.'},413);
  let body;try{body=JSON.parse(raw)}catch{return json({error:'JSON inválido.'},400)}
  if(!uuid.test(body.operation)||!Array.isArray(body.changes)||!body.changes.length||body.changes.length>10000||new Set(body.changes.map(c=>c?.id)).size!==body.changes.length||!body.changes.every(c=>c&&uuid.test(c.id)&&[c.before,c.after].every(w=>w===null||(w?.id===c.id&&validRecords([w])))))return json({error:'Operação de sincronização inválida.'},400);
  const receipt='sync:'+body.operation;
  for(let attempt=0;attempt<6;attempt++){
   const state=await load(env);
   if(state.migrations.includes(receipt))return json({records:state.records,revision:state.revision,operation:body.operation});
   const conflicts=SyncModel.conflicts(state.records,body.changes);
   if(conflicts.length)return json({error:'Esta obra foi alterada em outro dispositivo. Escolha qual versão deve prevalecer.',records:state.records,revision:state.revision,conflicts},409);
   const next=SyncModel.project(state.records,[body]);
   if(!validRecords(next))return json({error:'Existem registros inválidos. Revise a operação pendente.'},422);
   if(await persist(env,state.revision,next,[...state.migrations,receipt],body.operation))return json({records:next,revision:state.revision+1,operation:body.operation});
  }
  return json({error:'Há outras gravações em andamento. A fila será reenviada.'},503);
 }
 if(url.pathname==='/api/state'&&request.method==='GET'){
  const {records,revision}=await load(env);return json({records,revision});
 }
 if((url.pathname==='/api/state'&&request.method==='PUT')||(url.pathname==='/api/migrate'&&request.method==='POST')){
  if(!request.headers.get('Content-Type')?.includes('application/json'))return json({error:'Formato inválido.'},415);
  const raw=await request.text();
  if(new TextEncoder().encode(raw).length>1600000)return json({error:'Cadastro muito grande para esta operação.'},413);
  let body;
  try{body=JSON.parse(raw)}catch{return json({error:'JSON inválido.'},400)}
  if(!validRecords(body.records))return json({error:'Existem registros inválidos no cadastro.'},400);
  if(url.pathname==='/api/migrate'){
   if(!/^[a-f0-9]{64}$/.test(body.migrationId))return json({error:'Identificador de transferência inválido.'},400);
   for(let attempt=0;attempt<5;attempt++){
    const state=await load(env);
    if(state.migrations.includes(body.migrationId))return json({records:state.records,revision:state.revision,recovered:0});
    const merged=state.records.slice();let recovered=0;
    for(const work of body.records){
     const existing=merged.find(w=>w.id===work.id);
     if(!existing)merged.push(work);
     else if(JSON.stringify(existing)!==JSON.stringify(work)){
      const hash=await digest(body.migrationId+work.id),id=hash.slice(0,8)+'-'+hash.slice(8,12)+'-'+hash.slice(12,16)+'-'+hash.slice(16,20)+'-'+hash.slice(20,32);
      merged.push({...work,id,name:work.name+' (recuperada deste dispositivo)'});recovered++;
     }
    }
    if(await persist(env,state.revision,merged,[...state.migrations,body.migrationId],body.migrationId))return json({records:merged,revision:state.revision+1,recovered});
   }
   return json({error:'Outra atualização está em andamento. Tente novamente.'},409);
  }
  if(!Number.isInteger(body.revision)||typeof body.operation!=='string'||!uuid.test(body.operation))return json({error:'Versão inválida.'},400);
  const state=await load(env);
  if(state.operation===body.operation)return json({records:state.records,revision:state.revision});
  if(await persist(env,body.revision,body.records,state.migrations,body.operation))return json({records:body.records,revision:body.revision+1});
  const fresh=await load(env);
  if(fresh.operation===body.operation)return json({records:fresh.records,revision:fresh.revision});
  return json({error:'Os dados foram alterados em outro dispositivo. O painel foi atualizado. Confira e repita a alteração.',records:fresh.records,revision:fresh.revision},409);
 }
 return json({error:'Rota não encontrada.'},404);
}
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  try{
   if(url.pathname.startsWith('/api/'))return await api(request,env,url);
   const asset=assets[url.pathname==='/index.html'?'/':url.pathname];
   if(!asset||!['GET','HEAD'].includes(request.method))return new Response('Não encontrado',{status:404});
   const bytes=Uint8Array.from(atob(asset.data),c=>c.charCodeAt(0));
   return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'}});
  }catch(error){console.error(error);return json({error:'Não foi possível concluir a operação online. Seus dados locais foram preservados. Tente novamente.'},500)}
 }
};
