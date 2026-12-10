const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const context=vm.createContext({console});
vm.runInContext(['bm-model.js','bm-report.js'].map(f=>fs.readFileSync('public/'+f,'utf8')).join('\n')+`const brl=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});globalThis.api={BMModel,BMReport};`,context);
const {BMModel:M,BMReport:R}=context.api;
const service={id:'a',item:'1.1',base:'SINAPI',code:'001',description:'Teste',unit:'m³',unitPrice:10,quantity:10,openingQuantity:0};
const make=(number,quantity)=>({id:number,number,month:'2026-'+String(Number(number)+8).padStart(2,'0'),startDate:'2026-'+String(Number(number)+8).padStart(2,'0')+'-01',endDate:'2026-'+String(Number(number)+8).padStart(2,'0')+'-28',allocationVersion:2,lines:[{serviceId:'a',quantity,contractQuantity:10,unit:'m³',unitPrice:10}],value:0});
const b1=make('01',8),b2=make('02',5),b3=make('03',2),w={budget:{services:[service],baselineMonth:''},bms:[b1,b2,b3],value:100};
M.syncPrevious(w);M.validateWork(w);
assert.equal(b1.value,80);assert.equal(b2.value,20);assert.equal(b3.value,0);
let row=M.lineRows(w,b2)[0];assert.equal(row.approvedQuantity,2);assert.equal(row.excessQuantity,3);assert.equal(row.excessAccumulated,3);assert.equal(row.contractedAccumulated,10);assert.equal(row.quantity,5);assert.equal(row.balance,0);
const layout=R.layouts(w,b2),entry=layout.details[0],cells=layout.sheets[0].rows[entry.row-1].cells;
assert.equal(cells.find(c=>c.col===11).value,2);assert.equal(cells.find(c=>c.col===13).value,3);assert.equal(cells.find(c=>c.col===14).value,30);assert.equal(cells.find(c=>c.col===19).value,10);assert.equal(cells.find(c=>c.col===24).value,5);
assert(layout.sheets.every(s=>s.rows.some(r=>r.cells.some(c=>String(c.value).includes('ATENÇÃO: QUANTITATIVOS EXCEDENTES')))));
assert(layout.sheets[0].rows.some(r=>r.cells.some(c=>String(c.value).includes('S. excedente neste BM: 3'))));
row=M.lineRows(w,b3)[0];assert.equal(row.approvedQuantity,0);assert.equal(row.excessQuantity,2);assert.equal(row.excessAccumulated,5);
b1.lines[0].quantity=6;M.syncPrevious(w);M.validateWork(w);assert.equal(b2.value,40);assert.equal(M.lineRows(w,b2)[0].excessQuantity,1);
w.bms.splice(0,1);M.syncPrevious(w);M.validateWork(w);assert.equal(b2.value,50);assert.equal(b3.value,20);
// Historical entries created before the allocation rule remain readable.
b2.allocationVersion=undefined;b2.value=50;M.validateWork(w);
console.log('Excedentes: limite acumulado, valor limitado, histórico bruto, aviso nas duas folhas e recálculo após editar/excluir BMs passaram.');
// The imported budget, never an inflated legacy snapshot or excess, owns contract totals.
const inflated=make('01',15),fixed={...w,budget:{services:[{...service}]},bms:[inflated],value:999};inflated.lines[0].contractQuantity=15;inflated.lines[0].unitPrice=12;
const before=JSON.stringify(fixed);const fixedRow=M.lineRows(fixed,inflated)[0];assert.equal(fixedRow.contractQuantity,10);assert.equal(fixedRow.contractValue,100);assert.equal(fixedRow.approvedQuantity,10);assert.equal(fixedRow.excessQuantity,5);assert.equal(fixedRow.excessValue,50);assert.equal(M.contractValue(fixed),100);assert.equal(M.financialProgress(fixed).globalValue,100);assert.equal(M.financialProgress(fixed).measured,100);assert.equal(M.financialProgress(fixed).remaining,0);assert.equal(JSON.stringify(fixed),before);
const output=R.layouts(fixed,inflated),sheet=output.sheets[0];assert.equal(sheet.rows[9].cells.find(c=>c.col===10).value,100);const totalRow=sheet.rows.find(r=>r.cells.some(c=>c.value==='TOTAL GERAL'));assert.equal(totalRow.cells.find(c=>c.col===10).value,100);assert.equal(totalRow.cells.find(c=>c.col===12).value,100);assert.equal(totalRow.cells.find(c=>c.col===14).value,50);assert.equal(totalRow.cells.find(c=>c.col===20).value,100);assert.match(totalRow.cells.find(c=>c.col===21).formula,/J10/);
const summaryContract=sheet.rows.find(r=>r.cells.some(c=>c.value==='VALOR CONTRATADO GLOBAL'));assert.equal(summaryContract.cells.find(c=>c.col===10).value,100);
console.log('Contract totals passed: imported budget is fixed, stale/inflated snapshots ignored, excess stays separate, Excel/PDF cached totals and progress exclude excess.');
