'use strict';
const BMModel=(()=>{
 const memoryRowId=(row,index)=>row.id||'legacy-'+index;
 const geometryFormulas=[
  ['areaRectangle','Área retangular / quadrada','Comprimento × largura × taxa'],
  ['areaTriangle','Área triangular','Base (Comp.) × altura (Larg.) ÷ 2 × taxa'],
  ['areaCircle','Área circular','π × diâmetro (Comp.)² ÷ 4 × taxa'],
  ['volumeBox','Volume retangular','Comprimento × largura × profundidade/altura × taxa'],
  ['volumeCylinder','Volume cilíndrico','π × diâmetro (Comp.)² ÷ 4 × altura × taxa'],
  ['linear','Comprimento / quantidade','Comprimento ou quantidade (Comp.) × taxa'],
  ['product','Produto dos campos (padrão anterior)','Multiplica todos os campos preenchidos']
 ];
 // Parse arithmetic explicitly, without evaluating JavaScript or spreadsheet code.
 function customMemoryFormula(text,row,excelRow){
  if(typeof text!=='string'||text.length>500)throw Error('Fórmula inválida (máximo de 500 caracteres).');
  const input=text.trim().replace(/^=/,'').replace(/,/g,'.').toUpperCase();
  const tokens=input.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:E[+-]?\d+)?|[A-Z]+|[()+*/^\-]/g)||[];
  if(tokens.join('')!==input.replace(/\s/g,'')||!tokens.length)throw Error('Use números, C, L, A, T, PI e os sinais + - * / ^ ( ).');
  let at=0;
  const vars={C:['length','F'],L:['width','G'],A:['height','H'],T:['factor','I']};
  function primary(){
   const token=tokens[at++];
   if(token==='('){const value=add();if(tokens[at++]!==')')throw Error('Feche os parênteses da fórmula.');return value;}
   if(token==='PI'){if(tokens[at]==='('&&tokens[at+1]===')')at+=2;return {value:Math.PI,excel:'PI()'};}
   if(vars[token]){const [key,col]=vars[token],raw=row[key],empty=raw===null||raw===undefined||raw==='';return {value:empty?1:Number(raw),excel:empty?'1':col+excelRow};}
   if(token&&/^(?:\d|\.)/.test(token))return {value:Number(token),excel:String(Number(token))};
   throw Error('Confira os valores e operadores da fórmula.');
  }
  function combine(a,op,b){const value=op==='+'?a.value+b.value:op==='-'?a.value-b.value:op==='*'?a.value*b.value:op==='/'?a.value/b.value:a.value**b.value;return {value,excel:'('+a.excel+op+b.excel+')'};}
  function power(){let a=primary();if(tokens[at]==='^'){at++;a=combine(a,'^',unary());}return a;}
  function unary(){if(tokens[at]==='+'||tokens[at]==='-'){const op=tokens[at++],b=unary();return {value:op==='-'?-b.value:b.value,excel:'('+op+b.excel+')'};}return power();}
  function multiply(){let a=unary();while(tokens[at]==='*'||tokens[at]==='/'){const op=tokens[at++];a=combine(a,op,unary());}return a;}
  function add(){let a=multiply();while(tokens[at]==='+'||tokens[at]==='-'){const op=tokens[at++];a=combine(a,op,multiply());}return a;}
  const out=add();if(at!==tokens.length||!Number.isFinite(out.value))throw Error('Fórmula incompleta ou resultado inválido. Confira também divisões por zero.');return out;
 }
 function memoryResult(row){
  if(row.customFormula?.trim())return customMemoryFormula(row.customFormula,row).value;
  const mode=row.formula==='custom'?'product':row.formula||'product';
  if(![...geometryFormulas.map(f=>f[0]),'sum','subtract','divide'].includes(mode))throw Error('Fórmula inválida na memória.');
  const values=['length','width','height','factor'].map(k=>row[k]).filter(v=>v!==null&&v!==undefined&&v!=='').map(Number);
  const num=k=>row[k]===null||row[k]===undefined||row[k]===''?0:Number(row[k]);
  const rate=row.factor===null||row.factor===undefined||row.factor===''?1:Number(row.factor),l=num('length'),w=num('width'),h=num('height');
  const geometric={areaRectangle:l*w*rate,areaTriangle:l*w/2*rate,areaCircle:Math.PI*l*l/4*rate,volumeBox:l*w*h*rate,volumeCylinder:Math.PI*l*l/4*h*rate,linear:l*rate};
  let value=mode in geometric?geometric[mode]:mode==='product'?values.reduce((a,b)=>a*b,1):mode==='sum'?values.reduce((a,b)=>a+b,0):values.length?values.slice(1).reduce((a,b)=>mode==='divide'?a/b:a-b,values[0]):0;
  if(!Number.isFinite(value))throw Error('Resultado inválido: confira os valores e evite divisão por zero.');
  return value;
 }
 function resolveMemory(lines,apply=false){
  const byId=new Map(lines.map(l=>[l.serviceId,l])),totals=new Map(),rowTotals=new Map(),visiting=new Set();
  function enter(key){if(visiting.has(key))throw Error('Referência circular entre itens ou parcelas da memória.');visiting.add(key)}
  function parcelFor(serviceId,index){
   const line=byId.get(serviceId),parcel=line.memory[index],key=JSON.stringify([serviceId,memoryRowId(parcel,index)]);
   if(rowTotals.has(key))return rowTotals.get(key);enter(key);
   const linked=parcel.referenceServiceId!==undefined&&parcel.referenceServiceId!=='';
   if(linked&&typeof parcel.referenceServiceId!=='string')throw Error('Referência de item inválida.');
   let origin=null;
   if(linked){
    const source=byId.get(parcel.referenceServiceId);if(!source)throw Error('O item de origem da memória não está neste BM.');
    if(parcel.referenceRowIds!==undefined){
     const ids=parcel.referenceRowIds;
     if(!Array.isArray(ids)||ids.length>2000||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error('Seleção de parcelas inválida.');
     if(!ids.length&&!apply)throw Error('Selecione pelo menos uma linha da memória de origem.');
     origin=0;for(const id of ids){const i=(source.memory||[]).findIndex((r,j)=>memoryRowId(r,j)===id);if(i<0)throw Error('Uma linha vinculada foi removida. Revise as parcelas selecionadas.');origin+=parcelFor(source.serviceId,i)}
     origin=Math.round(origin*1e8)/1e8;
    }else origin=totalFor(source.serviceId);
   }
   const value=memoryResult(linked?{...parcel,length:origin}:parcel);
   if(!Number.isFinite(value))throw Error('Resultado inválido na memória de cálculo.');
   if(linked){if(apply)parcel.length=origin;else if(typeof parcel.length!=='number'||Math.abs(parcel.length-origin)>0.000001)throw Error('Atualize os valores vinculados na memória de cálculo antes de salvar.');}
   visiting.delete(key);rowTotals.set(key,value);return value;
  }
  function totalFor(id){
   if(totals.has(id))return totals.get(id);const line=byId.get(id);if(!line)throw Error('O item de origem da memória não está neste BM.');
   const key='total:'+id;enter(key);let total=line.quantity;
   if(line.memory?.length){const ids=line.memory.map(memoryRowId);if(new Set(ids).size!==ids.length)throw Error('Parcelas duplicadas na memória de cálculo.');total=Math.round(line.memory.reduce((sum,_,i)=>sum+parcelFor(id,i),0)*1e8)/1e8;}
   visiting.delete(key);totals.set(id,total);if(apply&&line.memory?.length)line.quantity=total;return total;
  }
  for(const line of lines)totalFor(line.serviceId);return totals;
 }
 const money=value=>Math.round((value+Number.EPSILON)*100)/100;
 const hasLines=b=>Array.isArray(b.lines);
 const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 const key=s=>String(s.item||'').trim().toUpperCase();
 const order=(a,b)=>(a.endDate||a.month+'-31').localeCompare(b.endDate||b.month+'-31')||String(a.number||'').localeCompare(String(b.number||''),'pt-BR',{numeric:true})||String(a.id||'').localeCompare(String(b.id||''));
 const contractValue=w=>w.budget?.services?.length?money(w.budget.services.reduce((sum,s)=>sum+money(s.quantity*s.unitPrice),0)):Number(w.value)||0;
 const measuredValue=(w,b)=>w.budget&&hasLines(b)?approvedTotal(w,b):Number(b.value)||0;
 const allowance=(s,month)=>s.quantity+(s.adjustments||[]).filter(a=>a.month<=month).reduce((sum,a)=>sum+a.quantity,0);
 function previous(w,serviceId,month,excludeId,candidate={}){
  const service=w.budget.services.find(s=>s.id===serviceId);
  return (service?.openingQuantity||0)+w.bms.filter(b=>b.id!==excludeId&&hasLines(b)&&order(b,{...candidate,month,id:excludeId||candidate.id||''})<0).reduce((sum,b)=>sum+b.lines.filter(l=>l.serviceId===serviceId).reduce((n,l)=>n+l.quantity,0),0);
 }
 function lineRows(w,bm){
  const byService=new Map(w.budget.services.map(s=>[s.id,s])),byLine=new Map(bm.lines.map(l=>[l.serviceId,l])),totals=new Map(w.budget.services.map(s=>[s.id,s.openingQuantity||0]));
  for(const priorBM of w.bms)if(priorBM.id!==bm.id&&hasLines(priorBM)&&order(priorBM,bm)<0)for(const line of priorBM.lines)totals.set(line.serviceId,(totals.get(line.serviceId)||0)+line.quantity);
  return orderedServices(w,bm.lines).map(s=>byLine.get(s.id)).map(l=>{
   const service=byService.get(l.serviceId);l={...l,contractQuantity:allowance(service,bm.month),unitPrice:service.unitPrice};
   const prior=totals.get(l.serviceId)||0,accumulated=prior+l.quantity;
   const approvedQuantity=Math.min(l.quantity,Math.max(l.contractQuantity-prior,0));
   const contractedAccumulated=Math.min(accumulated,l.contractQuantity),excessQuantity=Math.max(l.quantity-approvedQuantity,0),excessAccumulated=Math.max(accumulated-l.contractQuantity,0);
   return {...byService.get(l.serviceId),...l,previous:prior,accumulated,balance:Math.max(l.contractQuantity-accumulated,0),approvedQuantity,contractedAccumulated,excessQuantity,excessAccumulated,
    contractValue:money(l.contractQuantity*l.unitPrice),periodValue:money(approvedQuantity*l.unitPrice),
    accumulatedValue:money(contractedAccumulated*l.unitPrice),excessValue:money(excessAccumulated*l.unitPrice),periodExcessValue:money(excessQuantity*l.unitPrice)};
  });
 }
 function measurementColumns(w,current){
  const prior=w.bms.filter(b=>hasLines(b)&&b.id!==current.id&&order(b,current)<0).slice().sort(order);
  return prior.map(b=>({id:b.id,number:b.number,month:b.month,current:false,lines:b.lines})).concat([{id:current.id||'current',number:current.number||'atual',month:current.month,current:true,lines:current.lines||[]}]);
 }
 function measuredIn(column,serviceId){return column.lines.filter(l=>l.serviceId===serviceId).reduce((sum,l)=>sum+l.quantity,0)}
 function orderedServices(w,lines){
  const ids=lines?new Set(lines.map(l=>l.serviceId)):null;
  return w.budget.services.filter(s=>!ids||ids.has(s.id));
 }
 function headings(service){
  return Array.isArray(service.sections)?service.sections:service.group?[{item:service.item.split('.')[0]+'.0',description:service.group,level:0}]:[];
 }
 function syncPrevious(w){
  if(!w.budget)return;
  for(const b of w.bms.filter(hasLines)){for(const line of b.lines)line.previousQuantity=previous(w,line.serviceId,b.month,b.id,b);if(b.allocationVersion===2)b.value=approvedTotal(w,b);}
 }
 function financialProgress(w,through){
  const globalValue=contractValue(w);
  const entries=through?w.bms.filter(b=>b.id===through.id||b.month<through.month||b.month===through.month&&(!hasLines(b)||order(b,through)<=0)):w.bms;
  const measured=money(entries.reduce((sum,b)=>sum+Math.round(measuredValue(w,b)*100),0)/100);
  if(globalValue<=0)return {globalValue,measured,remaining:null,remainingPercentage:null,measuredPercentage:null};
  const remaining=money(Math.max(globalValue-measured,0));
  return {globalValue,measured,remaining,remainingPercentage:Math.max(0,Math.min(100,(globalValue-measured)/globalValue*100)),measuredPercentage:measured/globalValue*100};
 }
 function excessSummary(w,bm){
  if(!w.budget||bm&&!hasLines(bm))return {amount:0,percentage:null,globalValue:contractValue(w)};
  const latest=bm||w.bms.filter(hasLines).slice().sort(order).at(-1);
  if(!latest)return {amount:0,percentage:contractValue(w)>0?0:null,globalValue:contractValue(w)};
  const complete={...latest,lines:w.budget.services.map(s=>latest.lines.find(l=>l.serviceId===s.id)||{serviceId:s.id,unit:s.unit,unitPrice:s.unitPrice,quantity:0,contractQuantity:allowance(s,latest.month)})};
  const amount=money(lineRows(w,complete).reduce((sum,l)=>sum+l.excessValue,0)),globalValue=contractValue(w);
  return {amount,globalValue,percentage:globalValue>0?amount/globalValue*100:null,bmNumber:latest.number};
 }
 function removeBudget(w){
  if(!w.budget)return;
  w.budgetArchives??=[];
  w.budgetArchives.push({id:globalThis.crypto?.randomUUID?.()||String(Date.now()),removedAt:new Date().toISOString(),budget:structuredClone(w.budget),bms:w.bms.filter(hasLines).map(b=>({id:b.id,lines:structuredClone(b.lines),allocationVersion:b.allocationVersion,value:b.value}))});
  delete w.budget;
  for(const b of w.bms){delete b.lines;delete b.allocationVersion;}
 }
 function restoreBudget(w){
  if(w.budget)throw Error('Retire o orçamento atual antes de restaurar outro.');
  const archive=w.budgetArchives?.at(-1);if(!archive)throw Error('Não há orçamento para restaurar.');
  w.budget=structuredClone(archive.budget);
  for(const saved of archive.bms){const b=w.bms.find(b=>b.id===saved.id);if(b){b.lines=structuredClone(saved.lines);b.value=saved.value;if(saved.allocationVersion!==undefined)b.allocationVersion=saved.allocationVersion;}}
  w.budgetArchives.pop();syncPrevious(w);validateWork(w);
 }
 function approvedTotal(w,bm){return money(lineRows(w,bm).reduce((sum,l)=>sum+l.periodValue,0))}
 function total(lines){return money(lines.reduce((sum,l)=>sum+money(l.quantity*l.unitPrice),0))}
 function validateWork(w){
  if(w.budget===undefined){if(w.bms.some(hasLines))throw Error('O BM por serviços precisa de um orçamento.');return}
  const budget=w.budget;
  if(!budget||!Array.isArray(budget.services)||!budget.services.length)throw Error('Cadastre os serviços do orçamento.');
  const services=budget.services,ids=new Set();
  const nonnegative=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  if(budget.baselineMonth&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(budget.baselineMonth))throw Error('Competência do saldo anterior inválida.');
  for(const s of services){
   if(!s||typeof s.id!=='string'||ids.has(s.id))throw Error('Existem identificadores de serviços duplicados no orçamento.');
   ids.add(s.id);
   if(['item','base','code','description','unit'].some(k=>typeof s[k]!=='string')||!s.item.trim()||!s.description.trim()||!s.unit.trim())throw Error('Preencha item, descrição e unidade dos serviços.');
   if(!nonnegative(s.quantity)||!nonnegative(s.unitPrice)||!nonnegative(s.openingQuantity))throw Error('Quantidades e preços devem ser números positivos ou zero.');
   if(s.openingQuantity&&!budget.baselineMonth)throw Error('Informe a competência do saldo anterior.');
   if(s.adjustments!==undefined&&(!Array.isArray(s.adjustments)||s.adjustments.some(a=>!a||typeof a.id!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(a.month)||typeof a.quantity!=='number'||!Number.isFinite(a.quantity)||typeof a.reference!=='string')))throw Error('Ajuste de quantidade inválido.');
   for(const adjustment of s.adjustments||[])if(allowance(s,adjustment.month)<-1e-8)throw Error('A quantidade contratada após o ajuste não pode ser negativa.');
  }
  for(const b of w.bms){
   if(!hasLines(b)){
    if(budget.baselineMonth&&b.month>budget.baselineMonth)throw Error('O saldo anterior deve cobrir os BMs já registrados somente por valor.');
    if(!budget.baselineMonth)throw Error('Informe a competência do saldo anterior para os BMs antigos.');
    continue;
   }
   if(budget.baselineMonth&&b.month<=budget.baselineMonth)throw Error('O BM por serviços deve ser posterior à competência do saldo anterior.');
   if(!validDate(b.startDate)||!validDate(b.endDate)||b.endDate<b.startDate||b.startDate.slice(0,7)!==b.month||b.endDate.slice(0,7)!==b.month)throw Error('Informe o período do BM dentro da competência selecionada.');
   if(!b.lines.length||new Set(b.lines.map(l=>l.serviceId)).size!==b.lines.length)throw Error('Serviços duplicados ou ausentes no BM.');
   resolveMemory(b.lines);
   for(const l of b.lines){
    const s=services.find(s=>s.id===l.serviceId);
    if(!s||!nonnegative(l.quantity)||!nonnegative(l.unitPrice)||!nonnegative(l.contractQuantity)||!Number.isSafeInteger(Math.round(l.quantity*l.unitPrice*100)))throw Error('Serviço inválido no BM.');
    if(l.memory!==undefined){
     if(!Array.isArray(l.memory)||l.memory.length>2000)throw Error('Memória de cálculo inválida.');
     let calculated=0;for(const m of l.memory){if(!m||typeof m.description!=='string'||!m.description.trim())throw Error('Informe a descrição de cada parcela da memória.');let product=1;for(const k of ['length','width','height','factor']){const v=m[k];if(v===null||v===undefined||v==='')continue;if(typeof v!=='number'||!Number.isFinite(v))throw Error('Dimensão inválida na memória.');product*=v;}calculated+=memoryResult(m);}
     if(l.memory.length&&(!Number.isFinite(calculated)||Math.abs(calculated-l.quantity)>0.000001))throw Error('A memória de cálculo diverge da quantidade do serviço.');
    }
    if(l.unitPrice!==s.unitPrice||l.unit!==s.unit)throw Error('Preço e unidade de serviços já medidos devem ser preservados.');
   }
   if(Math.abs(b.value-(b.allocationVersion===2?approvedTotal(w,b):total(b.lines)))>.001)throw Error('O valor do BM diverge das quantidades dos serviços.');
  }
  const ordered=w.bms.filter(hasLines).slice().sort((a,b)=>a.month.localeCompare(b.month));
  for(const b of ordered)for(const l of b.lines){
   if(allowance(services.find(s=>s.id===l.serviceId),b.month)<-1e-8)throw Error('A quantidade contratada após o ajuste não pode ser negativa.');
  }
 }
 return {contractValue,measuredValue,customMemoryFormula,geometryFormulas,memoryResult,memoryRowId,resolveMemory,money,key,order,hasLines,allowance,previous,lineRows,measurementColumns,measuredIn,orderedServices,headings,syncPrevious,total,approvedTotal,financialProgress,excessSummary,removeBudget,restoreBudget,validateWork};
})();
