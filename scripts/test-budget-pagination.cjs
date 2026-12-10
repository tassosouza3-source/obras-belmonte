const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto').webcrypto;
const elements={},node=id=>elements[id]||(elements[id]={innerHTML:'',textContent:'',classList:{add(){}},closest(){return {after(){}}}});
let saved;
const ctx=vm.createContext({console,crypto,structuredClone,document:{createElement(){return node('pager')}},$:id=>id==='adjustmentform'?null:node(id),esc:String,brl:n=>String(n),field:()=>'',update:async fn=>{fn(work);saved=work},alert:m=>{throw Error(m)}});
vm.runInContext(fs.readFileSync('public/bm-model.js','utf8')+fs.readFileSync('public/bm-editor.js','utf8')+';globalThis.Editor=BMEditor;',ctx);
const work={id:crypto.randomUUID(),name:'Obra teste',bms:[]};const services=Array.from({length:1250},(_,i)=>({id:crypto.randomUUID(),item:String(i+1),base:'SINAPI',code:'123',description:'Serviço '+i,unit:'m2',quantity:1,unitPrice:2,openingQuantity:0}));
(async()=>{
ctx.Editor.editBudget(work,services,'orcamento.xlsx');assert.equal((node('budget-lines').innerHTML.match(/data-remove-service=/g)||[]).length,1000);assert.match(node('pager').innerHTML,/1–1000 de 1250/);
function input(index,value){node('budget-lines').oninput({target:{dataset:{service:String(index),key:'quantity'},type:'number',value}})}
function page(direction){node('pager').onclick({target:{closest(){return {dataset:{budgetPage:direction}}}}})}
input(0,'3');page('next');assert.match(node('budget-lines').innerHTML,/data-service="1000"/);input(1000,'4');page('previous');assert.match(node('budget-lines').innerHTML,/data-key="quantity" type="number" value="3"/);
page('next');assert.match(node('pager').innerHTML,/1001–1250/);input(1249,'5');
await node('budgetform').onsubmit({preventDefault(){},target:{elements:{baselineMonth:{value:''}}}});assert.equal(saved.budget.services.length,1250);assert.equal(saved.budget.services[0].quantity,3);assert.equal(saved.budget.services[1000].quantity,4);assert.equal(saved.budget.services[1249].quantity,5);
console.log('Budget pagination passed: 1,250 services, 1,000 rows per page, global indices, edits across pages and complete persistence.');
})().catch(e=>{console.error(e);process.exitCode=1});
