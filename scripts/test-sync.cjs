const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto').webcrypto;
const ctx=vm.createContext({crypto,structuredClone,Response,Request,URL,TextEncoder,console,atob,Uint8Array});
vm.runInContext(fs.readFileSync('public/sync-model.js','utf8')+fs.readFileSync('public/bm-model.js','utf8')+fs.readFileSync('worker/index.js','utf8').replace('export default','const worker=')+';globalThis.testWorker=worker;globalThis.model=SyncModel',ctx);
const M=ctx.model,id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const work=(id,name)=>({id,name,stage:'Aguardando projeto',docs:{},waived:[],bms:[],photos:[],history:[]});
let state={records:[work(id,'Original'),work(other,'Outra')],revision:1,migrations:[],operation:null},race=false;
const env={BUCKET:{},DB:{prepare(sql){return {bind(...args){this.args=args;return this},async first(){return {records:JSON.stringify(state.records),revision:state.revision,migrations:JSON.stringify(state.migrations),operation:state.operation}},sql}},async batch(q){const a=q[1].args;if(race){race=false;state.records[1].name='Mudança concorrente';state.revision++}if(a[4]!==state.revision)return [{},{meta:{changes:0}}];state={records:JSON.parse(a[0]),migrations:JSON.parse(a[1]),operation:a[2],revision:state.revision+1};return [{},{meta:{changes:1}}]}}};
const send=async body=>{const response=await ctx.testWorker.fetch(new Request('https://test/api/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),env);return {status:response.status,data:await response.json()}};
(async()=>{
 const before=structuredClone(state.records),after=structuredClone(before);after[0].name='Offline';
 const op={operation:crypto.randomUUID(),changes:M.diff(before,after)};
 race=true;let r=await send(op);assert.equal(r.status,200);assert.equal(state.records[1].name,'Mudança concorrente');assert.equal(state.records[0].name,'Offline');
 // Lost response, followed by another writer, then retry the original operation.
 const later=structuredClone(state.records);later[1].location='Outro dispositivo';let second={operation:crypto.randomUUID(),changes:M.diff(state.records,later)};assert.equal((await send(second)).status,200);const rev=state.revision;r=await send(op);assert.equal(r.status,200);assert.equal(state.revision,rev);assert.equal(state.records.length,2);
 const stale={operation:crypto.randomUUID(),changes:[{id,before:before[0],after:{...before[0],name:'Tentativa antiga'}}]};r=await send(stale);assert.equal(r.status,409);assert.equal(state.records[0].name,'Offline');assert.equal(r.data.conflicts[0],id);
 stale.operation=crypto.randomUUID();stale.changes[0].before=r.data.records[0];assert.equal((await send(stale)).status,200);assert.equal(state.records[0].name,'Tentativa antiga');
 const create=work(crypto.randomUUID(),'Nova obra'),createOp={operation:crypto.randomUUID(),changes:[{id:create.id,before:null,after:create}]};assert.equal((await send(createOp)).status,200);assert.equal((await send(createOp)).status,200);assert.equal(state.records.filter(w=>w.id===create.id).length,1);
 const del={operation:crypto.randomUUID(),changes:[{id:create.id,before:create,after:null}]};assert.equal((await send(del)).status,200);assert.equal(state.records.some(w=>w.id===create.id),false);
 const payload=structuredClone(createOp);payload.operation=crypto.randomUUID();payload.changes[0].after.id=id;assert.equal((await send(payload)).status,400);
 assert.equal(M.same({a:1,b:2},{b:2,a:1}),true);const projected=M.project(before,[{changes:M.diff(before,after)}]);assert.equal(projected[0].name,'Offline');assert.equal(before[0].name,'Original');
 console.log('Sync passed: ordered projection, concurrent CAS, unrelated edits, durable retries without duplication, conflicts, explicit resolution, create/delete and validation.');
})().catch(e=>{console.error(e);process.exitCode=1});
