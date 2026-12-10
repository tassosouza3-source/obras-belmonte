const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ctx=vm.createContext({structuredClone,Intl,console});
vm.runInContext(fs.readFileSync('public/bm-model.js','utf8')+fs.readFileSync('public/bm-report.js','utf8')+';globalThis.M=BMModel;globalThis.R=BMReport;const esc=v=>String(v??"");const brl=v=>String(v);',ctx);
const M=ctx.M,R=ctx.R;
const services=[{id:'source',base:'SINAPI',code:'01',item:'1.2',description:'Origem',unit:'m²',unitPrice:10,quantity:100,openingQuantity:0},{id:'target',base:'SINAPI',code:'02',item:'1.5',description:'Destino',unit:'m³',unitPrice:20,quantity:100,openingQuantity:0}];
const lines=[{serviceId:'target',unit:'m³',unitPrice:20,contractQuantity:100,quantity:0,memory:[{description:'Usar área',referenceServiceId:'source',length:0,width:.5,height:null,factor:1}]},{serviceId:'source',unit:'m²',unitPrice:10,contractQuantity:100,quantity:0,memory:[{description:'Área',length:2,width:3,height:null,factor:1}]}];
M.resolveMemory(lines,true);assert.equal(lines[0].quantity,3);assert.equal(lines[1].quantity,6);assert.equal(lines[0].memory[0].length,6);
lines[1].memory[0].length=4;M.resolveMemory(lines,true);assert.equal(lines[0].quantity,6);assert.equal(lines[1].quantity,12);
const restored=JSON.parse(JSON.stringify(lines));M.resolveMemory(restored);assert.equal(restored[0].memory[0].referenceServiceId,'source');
const bm={id:'bm',number:'01',month:'2026-12',startDate:'2026-12-01',endDate:'2026-12-31',lines:restored,allocationVersion:2,value:240};const work={name:'Teste',value:3000,contract:'001',budget:{services,baselineMonth:''},bms:[bm],amendments:[]};M.validateWork(work);
const layout=R.layouts(work,bm),origin=layout.details.find(d=>d.line.serviceId==='source'),target=layout.details.find(d=>d.line.serviceId==='target');const f=layout.sheets[1].rows[target.parcelRows[0]-1].cells.find(c=>c.col===6);assert.equal(f.formula,'J'+origin.memoryTotal);assert.equal(f.value,12);assert(R.html(work,bm).includes('Quantitativo vinculado ao item 1.2'));
const stale=structuredClone(work);stale.bms[0].lines[0].memory[0].length=8;assert.throws(()=>M.validateWork(stale),/vinculados/);
const circular=structuredClone(lines);circular[1].memory[0].referenceServiceId='target';assert.throws(()=>M.resolveMemory(circular,true),/circular/);
const self=structuredClone(lines);self[0].memory[0].referenceServiceId='target';assert.throws(()=>M.resolveMemory(self,true),/circular/);
const missing=structuredClone(lines);missing[0].memory[0].referenceServiceId='deleted';assert.throws(()=>M.resolveMemory(missing,true),/origem/);
const direct=[{serviceId:'a',quantity:9},{serviceId:'b',quantity:0,memory:[{description:'Ref',referenceServiceId:'a',length:0,factor:2}]}];M.resolveMemory(direct,true);assert.equal(direct[1].quantity,18);direct[0].quantity=0;M.resolveMemory(direct,true);assert.equal(direct[1].quantity,0);

const selected=[{serviceId:'arbitrary-source',quantity:0,memory:[{id:'p1',description:'Área A',length:2,width:3},{id:'p2',description:'Área B',length:4,width:5},{id:'p3',description:'Desconto',length:1,factor:-1}]},{serviceId:'arbitrary-target',quantity:0,memory:[{id:'dest',description:'Somente A e desconto',referenceServiceId:'arbitrary-source',referenceRowIds:['p1','p3'],length:0,factor:2}]}];
M.resolveMemory(selected,true);assert.equal(selected[0].quantity,25);assert.equal(selected[1].quantity,10);assert.equal(selected[1].memory[0].length,5);
selected[0].memory.reverse();M.resolveMemory(selected,true);assert.equal(selected[1].quantity,10);
selected[0].memory.push({id:'new-row',description:'Nova linha',length:100});M.resolveMemory(selected,true);assert.equal(selected[1].quantity,10);
selected[0].memory.find(r=>r.id==='p1').length=3;M.resolveMemory(selected,true);assert.equal(selected[1].quantity,16);
const removed=structuredClone(selected);removed[0].memory=removed[0].memory.filter(r=>r.id!=='p1');assert.throws(()=>M.resolveMemory(removed,true),/removida/);
const empty=structuredClone(selected);empty[1].memory[0].referenceRowIds=[];M.resolveMemory(empty,true);assert.equal(empty[1].quantity,0);assert.throws(()=>M.resolveMemory(empty),/pelo menos uma/);
const subset=structuredClone(work);subset.bms[0].lines.find(l=>l.serviceId==='source').memory=[{id:'first',description:'A',length:3},{id:'second',description:'B',length:7}];subset.bms[0].lines.find(l=>l.serviceId==='target').memory[0].referenceRowIds=['second'];M.resolveMemory(subset.bms[0].lines,true);subset.bms[0].value=M.approvedTotal(subset,subset.bms[0]);M.validateWork(subset);const subsetLayout=R.layouts(subset,subset.bms[0]),src=subsetLayout.details.find(d=>d.line.serviceId==='source'),dst=subsetLayout.details.find(d=>d.line.serviceId==='target');assert.equal(subsetLayout.sheets[1].rows[dst.parcelRows[0]-1].cells.find(c=>c.col===6).formula,'SUM(J'+src.parcelRows[1]+')');assert(R.html(subset,subset.bms[0]).includes('linhas 2'));
const rowGraph=[{serviceId:'a',quantity:0,memory:[{id:'a1',description:'Independente',length:4},{id:'a2',description:'Depende b',referenceServiceId:'b',length:0}]},{serviceId:'b',quantity:0,memory:[{id:'b1',description:'Só a1',referenceServiceId:'a',referenceRowIds:['a1'],length:0}]}];M.resolveMemory(rowGraph,true);assert.equal(rowGraph[0].quantity,8);assert.equal(rowGraph[1].quantity,4);
console.log('Memory links passed: forward references, updates, factors, zero, direct values, persistence, Excel formulas, printed references, stale values and circular/missing source protection.');
// Per-parcel formulas use the same evaluator in saved BMs and exported sheets.
for(const [formula,expected,excel] of [['product',24,'PRODUCT'],['sum',12,'SUM'],['subtract',6,'-'],['divide',4,'/']]){
 const sample={id:'formula-row',description:'Teste de fórmula',length:8,width:2,height:null,factor:formula==='product'?1.5:null,formula};
 const want=formula==='sum'?10:expected;
 assert.equal(M.memoryResult(sample),want);
 const wb=structuredClone(work),b=wb.bms[0];b.lines=[{serviceId:'source',unit:'m²',unitPrice:10,contractQuantity:100,quantity:want,memory:[sample]}];M.resolveMemory(b.lines,true);b.value=M.approvedTotal(wb,b);M.validateWork(wb);
 const out=R.layouts(wb,b),parcel=out.sheets[1].rows[out.details[0].parcelRows[0]-1].cells.find(c=>c.col===10);
 assert.equal(parcel.value,want);assert(parcel.formula.includes(excel));
}
assert.throws(()=>M.memoryResult({formula:'divide',length:4,width:0}),/divisão por zero/);
assert.throws(()=>M.memoryResult({formula:'invalid',length:4}),/Fórmula inválida/);
console.log('Per-row formulas passed: evaluation, validation, Excel, legacy multiplication and zero divisor.');
for(const [formula,expected] of [['areaRectangle',12],['areaTriangle',6],['areaCircle',4*Math.PI],['volumeBox',60],['volumeCylinder',20*Math.PI],['linear',4]]){
 const parcel={description:'Geometria',formula,length:4,width:3,height:5,factor:1};
 assert.equal(M.memoryResult(parcel),expected);
 const wb=structuredClone(work),b=wb.bms[0];b.lines=[{serviceId:'source',unit:'m²',unitPrice:10,contractQuantity:100,quantity:expected,memory:[parcel]}];M.resolveMemory(b.lines,true);b.value=M.approvedTotal(wb,b);M.validateWork(wb);
 const out=R.layouts(wb,b),cell=out.sheets[1].rows[out.details[0].parcelRows[0]-1].cells.find(c=>c.col===10);assert.equal(cell.value,expected);assert(cell.formula);assert(R.html(wb,b).includes('Fórmula:'));
}
assert.equal(M.memoryResult({formula:'volumeBox',length:4,width:3}),0);
console.log('Geometry passed: rectangle, triangle, circle, box, cylinder, linear, validation and exports.');
for(const [text,expected] of [['C*L*A*T',60],['C*L/2',6],['PI*(C/2)^2*A',20*Math.PI],['=2,5*(C+L)',17.5],['-2^2',-4],['2^3^2',512]]){
 const row={description:'Fórmula livre',length:4,width:3,height:5,factor:1,customFormula:text,formula:'custom'};
 assert.equal(M.memoryResult(row),expected);if(expected<0)continue;
 const wb=structuredClone(work),b=wb.bms[0];b.lines=[{serviceId:'source',unit:'m²',unitPrice:10,contractQuantity:1000,quantity:expected,memory:[row]}];M.resolveMemory(b.lines,true);b.value=M.approvedTotal(wb,b);M.validateWork(wb);
 const out=R.layouts(wb,b),cell=out.sheets[1].rows[out.details[0].parcelRows[0]-1].cells.find(c=>c.col===10);assert.equal(cell.value,expected);assert(!cell.formula.includes('undefined'));assert(R.html(wb,b).includes('Fórmula:'));
}
for(const text of ['alert(1)','C/0','C+','C;L','C**L','(C+L'])assert.throws(()=>M.customMemoryFormula(text,{length:4,width:3}));
assert.equal(M.memoryResult({length:4,width:3,height:5,factor:1,customFormula:''}),60);
console.log('Custom formulas passed: arithmetic, dimensions, PI, decimals, precedence, validation, exports and invalid input rejection.');
