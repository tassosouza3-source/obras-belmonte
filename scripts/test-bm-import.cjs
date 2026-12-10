const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ctx=vm.createContext({brl:n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),console,TextDecoder,TextEncoder,crypto:crypto.webcrypto,structuredClone,Blob,Response,DecompressionStream});
vm.runInContext(['bm-model.js','xlsx-io.js','bm-report.js','bm-editor.js'].map(p=>fs.readFileSync('public/'+p,'utf8')).join('\n')+'\nglobalThis.api={BMModel,XlsxIO,BMReport,BMEditor};',ctx);
const {BMModel:model,XlsxIO:io,BMReport:report,BMEditor:editor}=ctx.api;
const sheet={rows:[{number:1,values:['Item','Código','Banco de dados','Descrição','Und','Preço unitário','Quantidade']},{number:2,values:['1.0','','','Tópico A']},{number:3,values:['1.1','','','Subtópico A1']},{number:4,values:['1.1.1','001','SINAPI','Serviço A','m',5,20]},{number:5,values:['1.2','','','Subtópico A2']},{number:6,values:['1.2.1','002','ORSE','Serviço B','un',10,30]},{number:7,values:['2.0','','','Tópico B']},{number:8,values:['2.1','003','SEINFRA','Serviço C','m²',20,10]}]};
const map=io.detect(sheet);assert.equal(map.base,2);assert.equal(map.code,1);assert.equal(map.quantity,6);
const parsed=io.extract(sheet,map);assert.equal(parsed.issues.length,0);assert.equal(parsed.services.length,3);assert.equal(parsed.services[0].base,'SINAPI');assert.equal(parsed.services[0].code,'001');
assert.equal(parsed.services[0].sections.map(s=>s.item).join('/'),'1.0/1.1');assert.equal(parsed.services[1].sections.map(s=>s.item).join('/'),'1.0/1.2');assert.equal(parsed.services[2].sections.map(s=>s.item).join('/'),'2.0');
for(const alias of ['Base','Banco','Fonte','Tabela de referência','Origem']){const copy=structuredClone(sheet);copy.rows[0].values[2]=alias;assert.equal(io.detect(copy).base,2,alias)}
const inferred=structuredClone(sheet);inferred.rows[0].values[2]='';assert.equal(io.detect(inferred).base,2);
const none=structuredClone(sheet);none.rows[0].values[2]='';none.rows.forEach(r=>{r.values[2]=''});assert.equal(io.detect(none).base,-1);
const old=structuredClone(parsed.services).reverse();old[0].base='BASE INCORRETA';old[0].quantity=777;old[0].openingQuantity=2;
const merged=editor.mergeImported(old,parsed.services);assert.equal(merged.map(s=>s.item).join(','),'1.1.1,1.2.1,2.1');assert.equal(merged[2].id,old[0].id);assert.equal(merged[2].quantity,777);assert.equal(merged[2].base,'SEINFRA');
const services=merged;const bms=[['01','2026-11-10',3],['02','2026-11-20',4],['03','2026-12-10',5]].map(([number,endDate,quantity],i)=>({id:'bm'+i,number,month:endDate.slice(0,7),startDate:endDate.slice(0,7)+'-01',endDate,lines:services.slice().reverse().map(s=>({serviceId:s.id,quantity,unit:s.unit,unitPrice:s.unitPrice,contractQuantity:s.quantity})),value:quantity*35}));
const work={name:'Teste',value:1000,contract:'001',budget:{services,baselineMonth:'2026-10'},bms};
model.syncPrevious(work);assert.equal(bms[2].lines.find(l=>l.serviceId===services[2].id).previousQuantity,9);assert.equal(model.lineRows(work,bms[2])[0].item,'1.1.1');
bms[0].lines.forEach(l=>l.quantity=1);model.syncPrevious(work);assert.equal(bms[2].lines.find(l=>l.serviceId===services[2].id).previousQuantity,7);
work.bms.splice(1,1);model.syncPrevious(work);assert.equal(bms[1].lines.find(l=>l.serviceId===services[2].id).previousQuantity,3);
const layout=report.layouts(work,bms[1]),bm=layout.sheets[0],memory=layout.sheets[1];assert.equal(bm.printColumns,22+model.measurementColumns(work,bms[1]).length);assert(bm.rows[11].cells.some(c=>c.col===22&&c.value.includes('anteriores')));
const headings=bm.rows.filter(r=>r.cells.some(c=>c.col===4&&c.style==='blue')).map(r=>r.cells.find(c=>c.col===1).value);assert.equal(headings.join(','),'1.0,1.1,1.2,2.0');
assert.equal(layout.details.map(e=>e.line.item).join(','),'1.1.1,1.2.1,2.1');
assert.equal(memory.rows.filter(r=>r.cells.some(c=>c.style==='group'&&c.col===1&&c.span===1)).map(r=>r.cells[0].value).join(','),'1.0,1.1,1.2,2.0');
assert.equal(bm.rows[layout.details[0].row-1].cells.find(c=>c.col===22).value,1);
const mergedTopics={rows:[{number:1,values:['Item','Código','Base','Descrição','Und','Preço unitário','Quantidade']},{number:2,values:[1,'SERVIÇOS PRELIMINARES','','','']},{number:3,values:['1.1','001','SINAPI','Placa','m²',5,10]},{number:4,values:['2. MOVIMENTO DE TERRA','','','','—']},{number:5,values:['2.1','','ESCAVAÇÕES','','-']},{number:6,values:['2.1.1','002','ORSE','Escavação','m³',10,20]}]};
const topicMap=io.detect(mergedTopics);topicMap.start=3;
const topicResult=io.extract(mergedTopics,topicMap);assert.equal(topicResult.services.length,2);assert.equal(topicResult.services[0].sections[0].item,'1.');assert.equal(topicResult.services[0].sections[0].description,'SERVIÇOS PRELIMINARES');assert.equal(topicResult.services[1].sections.map(h=>h.item).join('/'),'2./2.1');assert.equal(topicResult.services[1].sections[0].description,'MOVIMENTO DE TERRA');
console.log('Importação: Base/Código, aliases, ordem, hierarquia, reimportação com IDs preservados e saldo anterior após editar/excluir BMs passaram.');
// Repeated item numbers remain independent services, including on reimport.
{
const repeatedSheet=structuredClone(sheet);repeatedSheet.rows.push({number:9,values:['2.1','004','ORSE','Serviço D','m²',30,12]},{number:10,values:['2.1','003','SEINFRA','Serviço C','m²',20,10]});
const repeated=io.extract(repeatedSheet,io.detect(repeatedSheet));assert.equal(repeated.issues.length,0);assert.equal(repeated.services.length,5);assert.equal(new Set(repeated.services.map(s=>s.id)).size,5);
const independent={budget:{services:repeated.services},bms:[]};model.validateWork(independent);
assert.throws(()=>model.validateWork({budget:{services:[repeated.services[0],repeated.services[0]]},bms:[]}),/identificadores/);
const reimport=editor.mergeImported(repeated.services,io.extract(repeatedSheet,io.detect(repeatedSheet)).services);assert.equal(reimport.length,5);assert.equal(new Set(reimport.map(s=>s.id)).size,5);assert.deepEqual(Array.from(reimport,s=>s.id),Array.from(repeated.services,s=>s.id));
const reversedRepeat=editor.mergeImported(repeated.services,io.extract(repeatedSheet,io.detect(repeatedSheet)).services.reverse());assert.equal(reversedRepeat[1].id,repeated.services[3].id);assert.equal(new Set(reversedRepeat.map(s=>s.id)).size,5);
const lines=repeated.services.map((s,i)=>({serviceId:s.id,quantity:i+1,unitPrice:s.unitPrice,unit:s.unit,contractQuantity:s.quantity}));const bm={id:'repeat-bm',number:'01',month:'2026-12',startDate:'2026-12-01',endDate:'2026-12-31',lines,value:model.total(lines)};independent.bms=[bm];model.validateWork(independent);assert.equal(model.lineRows(independent,bm).length,5);assert.equal(model.lineRows(independent,bm)[3].quantity,4);assert.equal(model.lineRows(independent,bm)[4].quantity,5);
console.log('Repeated item numbers passed: no skipped rows, unique IDs, stable reimport and independent measurements.');

}
