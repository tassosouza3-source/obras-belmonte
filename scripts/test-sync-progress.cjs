const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const source=fs.readFileSync('public/sync-store.js','utf8');
const drain=source.slice(source.indexOf(' async function drain(){'),source.indexOf(' async function flush(){'));
let queue=[],uploaded=false,fail=false,puts=0;const events=[],url='/api/files/'+'a'.repeat(64);
const ctx=vm.createContext({navigator:{onLine:true},running:false,JSON,Set,Math,AbortSignal,progress:async p=>events.push({...p}),read:async()=>({queue}),file:async()=>({url,blob:new Blob(['photo'],{type:'image/png'}),uploaded}),markUploaded:async()=>uploaded=true,fetch:async()=>{puts++;return {ok:true}},request:async(path,opts)=>{if(path==='/api/state')return {records:[],revision:1};if(fail)throw Error('Connection lost');return {operation:JSON.parse(opts.body).operation}},acknowledge:async op=>{assert.equal(queue[0].id,op.id);queue.shift()},cache:async()=>{},updateHead:async()=>{},registerSync:async()=>{}});
vm.runInContext(drain+';globalThis.run=drain',ctx);
const op=id=>({id,changes:[{after:{photos:[{data:url}]}}],status:'pending'});
(async()=>{
 queue=[op('1'),op('2')];await ctx.run();assert.equal(puts,1);assert.equal(queue.length,0);assert(events.some(e=>/Enviando arquivo/.test(e.phase)));assert(events.some(e=>/Aguardando confirmação/.test(e.phase)));assert.equal(events.at(-1).completed,2);assert.equal(events.at(-1).active,false);assert.equal(events.at(-1).failed,false);
 uploaded=false;queue=[op('3')];fail=true;await assert.rejects(ctx.run());assert.equal(queue.length,1);assert.equal(uploaded,true);assert.equal(events.at(-1).failed,true);const before=puts;fail=false;await ctx.run();assert.equal(puts,before);assert.equal(queue.length,0);
 console.log('Progress passed: upload/confirmation stages, confirmed counts, preserved queue after failure, and no repeated file upload on later writes or retries.');
})().catch(e=>{console.error(e);process.exitCode=1});
