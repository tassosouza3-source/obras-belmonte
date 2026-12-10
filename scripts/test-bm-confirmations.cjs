const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const source=fs.readFileSync('public/app.js','utf8');
const gate=source.slice(source.indexOf('function confirmBMAction('),source.indexOf('// End BM confirmation gate.'));
const work={name:'Obra de teste',contract:'007/2026'},bm={number:'03',month:'2026-12'};
for(const action of ['save','edit','excel','pdf','print','file']){
 for(const [answers,expected,count] of [[[false],false,1],[[true],true,1]]){
  const messages=[],ctx=vm.createContext({confirm:message=>{messages.push(message);return answers[messages.length-1];}});vm.runInContext(gate,ctx);
  let operations=0;if(ctx.confirmBMAction(action,work,bm))operations++;
  assert.equal(operations,expected?1:0);assert.equal(messages.length,count);
  assert(messages[0].includes('Confirmar ação no BM'));assert(messages.every(m=>m.includes('007/2026')&&m.includes('03')&&m.includes('Obra de teste')));
 }
}
let called=false;const ctx=vm.createContext({confirm:()=>{called=true;return true;}});vm.runInContext(gate,ctx);assert.equal(ctx.confirmBMAction('unrelated',work,bm),false);assert.equal(called,false);
console.log('BM confirmations passed: one approval required for six actions, cancellation and identifying context.');
