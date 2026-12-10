'use strict';
const BMReport=(()=>{
 const negativeRow=row=>row.cells.some(c=>typeof c.value==='number'&&c.value<0);
 const qty=n=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const factors=['length','width','height','factor'];
 const result=r=>BMModel.memoryResult(r);
 const sum=rows=>Math.round(rows.reduce((n,r)=>n+result(r),0)*1e8)/1e8;
 function memoryEditor(services,memory,onChange,values=new Map()){
  for(const rows of memory.values())rows.forEach((row,i)=>{row.id??=BMModel.memoryRowId(row,i)});
  const host=document.createElement('section');host.className='bm-memory';
  host.innerHTML='<h3>Memória de cálculo de quantitativos</h3><p>Use “Puxar valor de outro item” para vincular o total ou somente as linhas escolhidas da memória de qualquer outro item neste BM. O valor da origem entra na primeira dimensão e pode ser multiplicado por largura, altura e taxa. Confira as unidades dos serviços.</p>'+services.map((s,i)=>'<details class="item"><summary>Item '+esc(s.item)+' · '+esc(s.description)+'</summary><div class="service-table-wrap"><table class="service-table"><thead><tr><th>Local / descrição</th><th>Origem / Comp. / base / diâmetro</th><th>Larg. / altura do triângulo</th><th>Prof. / altura</th><th>Taxa</th><th>Quantidade</th><th>Fórmula / ações</th></tr></thead><tbody data-memorybody="'+i+'"></tbody></table></div><div class="actions"><button type="button" data-memoryadd="'+i+'">Adicionar parcela de cálculo</button><button type="button" data-memorylink="'+i+'" '+(services.length<2?'disabled':'')+'>Puxar valor de outro item</button></div><strong data-memorytotal="'+i+'"></strong></details>').join('');
  const temporary=()=>services.map(s=>({serviceId:s.id,quantity:values.get(s.id)||0,memory:memory.get(s.id)||[]}));
  function selections(i,j,parcel){
   const source=services.find(s=>s.id===parcel.referenceServiceId),rows=memory.get(source?.id)||[],selected=parcel.referenceRowIds;
   return '<label>Valores a puxar<select aria-label="Valores a puxar" data-mi="'+i+'" data-mj="'+j+'" data-mk="referenceMode"><option value="total" '+(selected===undefined?'selected':'')+'>Total do item</option><option value="lines" '+(selected!==undefined?'selected':'')+'>Escolher linhas da memória</option></select></label>'+(selected!==undefined?'<fieldset class="memory-selection"><legend>Marque as linhas de origem</legend>'+(rows.length?rows.map((row,k)=>'<label><input type="checkbox" data-mi="'+i+'" data-mj="'+j+'" data-mk="referenceRowIds" value="'+esc(BMModel.memoryRowId(row,k))+'" '+(selected.includes(BMModel.memoryRowId(row,k))?'checked':'')+'><span>Linha '+(k+1)+' · '+esc(row.description||'Sem descrição')+' · '+qty(result(row))+' '+esc(source.unit)+'</span></label>').join(''):'<p>Este item ainda não tem parcelas na memória. Cadastre-as ou use o total do item.</p>')+(!selected.length?'<p>Selecione pelo menos uma linha antes de salvar o BM.</p>':'')+'</fieldset>':'');
  }
  function refresh(){
   const totals=BMModel.resolveMemory(temporary(),true);
   for(let i=0;i<services.length;i++){
    const rows=memory.get(services[i].id)||[];
    host.querySelector('[data-memorytotal="'+i+'"]').textContent=rows.length?' Total '+qty(totals.get(services[i].id))+' '+services[i].unit:' Quantidade informada diretamente no BM';
    rows.forEach((r,j)=>{host.querySelector('[data-parcel="'+i+'-'+j+'"]').textContent=qty(result(r));host.querySelector('[data-parcel=\"'+i+'-'+j+'\"]').closest('tr').classList.toggle('negative-row',factors.some(k=>typeof r[k]==='number'&&r[k]<0)||result(r)<0);const linked=host.querySelector('[data-linkedvalue="'+i+'-'+j+'"]');if(linked)linked.textContent='Valor vinculado: '+qty(r.length)+(r.referenceRowIds!==undefined?' · '+r.referenceRowIds.length+' linha(s) selecionada(s)':' · total do item');const selection=host.querySelector('[data-memoryselection=\"'+i+'-'+j+'\"]');if(selection){const scroll=selection.querySelector('fieldset')?.scrollTop||0,focused=selection.contains(document.activeElement)?{kind:document.activeElement.dataset.mk,value:document.activeElement.value}:null;selection.innerHTML=selections(i,j,r);const fieldset=selection.querySelector('fieldset');if(fieldset)fieldset.scrollTop=scroll;if(focused){const next=[...selection.querySelectorAll('input,select')].find(el=>el.dataset.mk===focused.kind&&(focused.kind!=='referenceRowIds'||el.value===focused.value));next?.focus({preventScroll:true})}}});
   }
   onChange(totals);
  }
  function render(i){const rows=memory.get(services[i].id)||[];
   host.querySelector('[data-memorybody="'+i+'"]').innerHTML=rows.map((r,j)=>{
    const linked=!!r.referenceServiceId;
    const source=linked?'<select aria-label="Item de origem da parcela" data-mi="'+i+'" data-mj="'+j+'" data-mk="referenceServiceId">'+services.filter(s=>s.id!==services[i].id).map(s=>'<option value="'+esc(s.id)+'" '+(s.id===r.referenceServiceId?'selected':'')+'>Item '+esc(s.item)+' · '+esc(s.description)+' ('+esc(s.unit)+')</option>').join('')+'</select><div data-memoryselection="'+i+'-'+j+'">'+selections(i,j,r)+'</div><small data-linkedvalue="'+i+'-'+j+'"></small>':'<input aria-label="length da parcela" type="number" step="any" data-mi="'+i+'" data-mj="'+j+'" data-mk="length" value="'+esc(r.length??'')+'">';
    return '<tr><td><input aria-label="Local ou descrição da parcela" data-mi="'+i+'" data-mj="'+j+'" data-mk="description" value="'+esc(r.description)+'" required></td><td>'+source+'</td>'+['width','height','factor'].map(k=>'<td><input aria-label="'+k+' da parcela" type="number" step="any" data-mi="'+i+'" data-mj="'+j+'" data-mk="'+k+'" value="'+esc(r[k]??'')+'"></td>').join('')+'<td data-parcel="'+i+'-'+j+'">'+qty(result(r))+'</td><td><select aria-label="Fórmula da parcela" data-mi="'+i+'" data-mj="'+j+'" data-mk="formula">'+[['custom','Fórmula digitada'],...BMModel.geometryFormulas].concat(['sum','subtract','divide'].includes(r.formula)?[[r.formula,'Operação anterior preservada']]:[]).map(([value,label])=>'<option value="'+value+'" '+((r.customFormula?.trim()?'custom':r.formula||'product')===value?'selected':'')+'>'+label+'</option>').join('')+'</select><input aria-label="Fórmula personalizada da parcela" data-mi="'+i+'" data-mj="'+j+'" data-mk="customFormula" value="'+esc(r.customFormula||'')+'" placeholder="C*L*A*T"><small>C=comp./base/diâmetro; L=larg.; A=altura; T=taxa. Ex.: C*L/2 ou PI*(C/2)^2*A. Vazio: multiplicação padrão.</small><small>'+esc(BMModel.geometryFormulas.find(f=>f[0]===(r.formula||'product'))?.[2]||'Operação anterior preservada')+'</small><button type="button" data-memorymove="'+i+'" data-row="'+j+'" data-step="-1" '+(j===0?'disabled':'')+' aria-label="Mover linha para cima" title="Mover para cima">↑</button><button type="button" data-memorymove="'+i+'" data-row="'+j+'" data-step="1" '+(j===rows.length-1?'disabled':'')+' aria-label="Mover linha para baixo" title="Mover para baixo">↓</button><button type="button" data-memoryremove="'+i+'" data-row="'+j+'">Remover</button></td></tr>';
   }).join('');
  }
  host.oninput=e=>{
   const d=e.target.dataset;if(d.mi===undefined)return;const i=Number(d.mi),parcel=memory.get(services[i].id)[Number(d.mj)],old=structuredClone(parcel);
   if(d.mk==='customFormula'){
    try{if(e.target.value.trim())BMModel.customMemoryFormula(e.target.value,parcel);e.target.setCustomValidity('');parcel.customFormula=e.target.value;parcel.formula=e.target.value.trim()?'custom':'product';refresh();}
    catch(error){e.target.setCustomValidity(error.message);}
    return;
   }
   if(d.mk==='formula'){parcel.customFormula='';}
   if(d.mk==='referenceMode'){if(e.target.value==='lines')parcel.referenceRowIds=[];else delete parcel.referenceRowIds;}else if(d.mk==='referenceRowIds'){parcel.referenceRowIds=(parcel.referenceRowIds||[]).filter(id=>id!==e.target.value);if(e.target.checked)parcel.referenceRowIds.push(e.target.value);}else {parcel[d.mk]=['description','referenceServiceId','formula'].includes(d.mk)?e.target.value:e.target.value===''?null:Number(e.target.value);if(d.mk==='referenceServiceId')delete parcel.referenceRowIds;}if(d.mk==='referenceServiceId'&&parcel.description.startsWith('Vinculado ao item ')){parcel.description='Vinculado ao item '+services.find(s=>s.id===parcel.referenceServiceId).item;host.querySelector('[data-mi=\"'+i+'\"][data-mj=\"'+d.mj+'\"][data-mk=\"description\"]').value=parcel.description;}
   if(d.mk==='description')return;
   if(d.mk==='formula')render(i);
   try{refresh()}catch(error){for(const key of Object.keys(parcel))delete parcel[key];Object.assign(parcel,old);render(i);refresh();alert(error.message)}
  };
  host.onclick=e=>{
   const button=e.target.closest('button');if(!button)return;const d=button.dataset;
   if(d.memoryadd===undefined&&d.memorylink===undefined&&d.memoryremove===undefined&&d.memorymove===undefined)return;
   const i=Number(d.memoryadd??d.memorylink??d.memoryremove??d.memorymove),id=services[i].id,rows=memory.get(id)||[],old=structuredClone(rows);
   if(d.memoryadd!==undefined)rows.push({id:crypto.randomUUID(),description:'',length:null,width:null,height:null,factor:1});
   else if(d.memorylink!==undefined){const origin=services.find(s=>s.id!==id);if(!origin)return;rows.push({id:crypto.randomUUID(),description:'Vinculado ao item '+origin.item,referenceServiceId:origin.id,length:0,width:null,height:null,factor:1})}
   else if(d.memorymove!==undefined){const from=Number(d.row),to=from+Number(d.step);if(to<0||to>=rows.length)return;rows.splice(to,0,rows.splice(from,1)[0]);}
   else rows.splice(Number(d.row),1);
   memory.set(id,rows);render(i);
   try{refresh()}catch(error){memory.set(id,old);render(i);refresh();alert(error.message)}
  };
  services.forEach((s,i)=>render(i));host.refresh=refresh;refresh();return host;
 }
 function memoryFormula(p,n){
  if(p.customFormula?.trim())return BMModel.customMemoryFormula(p.customFormula,p,n).excel;
  const refs=factors.map((k,i)=>p[k]===null||p[k]===undefined||p[k]===''?null:String.fromCharCode(70+i)+n).filter(Boolean);
  const mode=p.formula==='custom'?'product':p.formula||'product';
  const ref=(col,key,fallback=0)=>p[key]===null||p[key]===undefined||p[key]===''?String(fallback):col+n;
  const l=ref('F','length'),w=ref('G','width'),h=ref('H','height'),rate=ref('I','factor',1);
  const geometry={areaRectangle:l+'*'+w+'*'+rate,areaTriangle:l+'*'+w+'/2*'+rate,areaCircle:'PI()*'+l+'^2/4*'+rate,volumeBox:l+'*'+w+'*'+h+'*'+rate,volumeCylinder:'PI()*'+l+'^2/4*'+h+'*'+rate,linear:l+'*'+rate};
  if(mode in geometry)return geometry[mode];
  return mode==='product'?'PRODUCT(F'+n+':I'+n+')':mode==='sum'?'SUM(F'+n+':I'+n+')':refs.length?refs.join(mode==='divide'?'/':'-'):'0';
 }
 // One layout feeds both the printed packet and the two Excel worksheets.
 function layouts(w,b){
  const lines=BMModel.lineRows(w,b),money=BMModel.money;
  const issued=b.reportIssued||new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const dates=d=>d?d.split('-').reverse().join('/'):'—';
  const baseWidths=[11.89,15.44,16.22,81.22,14.11,17.11,17.11,32.78,25.66,33.44,15.44,27.22,17.11,27.66,16.11,30,13.44,23.44,16,35.11,16.11,16];
  const memoryWidths=[9.44,8.44,8.22,43.44,5.11,10.11,8.11,9.55,11.44,8.89];
  const measurementColumns=BMModel.measurementColumns(w,b);
  const bm={name:'BM',columns:baseWidths.concat(measurementColumns.map(()=>18)),printColumns:22+measurementColumns.length,orientation:'landscape',repeat:13,rows:[],merges:[]};
  const mem={name:'Memória de cálculo',columns:memoryWidths,printColumns:10,orientation:'portrait',repeat:9,rows:[],merges:[]};
  const col=i=>{let s='';for(let n=i;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
  function row(sheet,cells=[],height=18,style='body'){
   const number=sheet.rows.length+1;const entry={number,height,style,cells:cells.map(c=>({col:c[0],value:c[1]??'',span:c[2]||1,style:c[3]||style,formula:c[4],rowspan:c[5]||1}))};
   for(const c of entry.cells)if(c.span>1||c.rowspan>1)sheet.merges.push(col(c.col)+number+':'+col(c.col+c.span-1)+(number+c.rowspan-1));
   sheet.rows.push(entry);return number;
  }
  const cell=(c,v,span=1,style,formula,rowspan)=>[c,v,span,style,formula,rowspan];
  const duration=w.start&&(w.amendmentBaseEnd||w.end)?Math.round((Date.parse(w.amendmentBaseEnd||w.end)-Date.parse(w.start))/86400000):'';
  const termDays=w.amendmentBaseEnd&&w.end?Math.round((Date.parse(w.end)-Date.parse(w.amendmentBaseEnd))/86400000):'';
  const bases=b.reportReferences||[...new Set(lines.map(l=>l.base).filter(Boolean))].join(' / ');
  const globalContract=BMModel.contractValue(w),original=money(lines.reduce((s,l)=>s+l.contractValue,0)),current=money(lines.reduce((s,l)=>s+l.periodValue,0)),accumulated=money(lines.reduce((s,l)=>s+l.accumulatedValue,0));
  const execution=globalContract?Math.min(accumulated/globalContract,1):'n.a.';
  // Model header, matching the supplied A:U arrangement.
  row(bm,[cell(1,'Agente promotor',4,'label'),cell(5,'Modalidade',4,'label'),cell(9,'Empreendimento',10,'label'),cell(19,'BOLETIM DE MEDIÇÃO (BM)',3,'yellow')],20);
  row(bm,[cell(1,'PREFEITURA MUNICIPAL DE SÃO JOSÉ DO BELMONTE',4,'heading'),cell(5,b.reportModality||'',4),cell(9,w.name,10,'heading'),cell(19,b.number,3,'yellow')],32);
  row(bm,[],6);
  row(bm,[cell(1,'Agente emissor',4,'label'),cell(5,'Contratada',5,'label'),cell(10,'Contrato',1,'label'),cell(11,'CNPJ',2,'label'),cell(13,'Endereço',6,'label'),cell(19,'REPROGRAMAÇÃO',3,'blue')],20);
  row(bm,[cell(1,'SECRETARIA DE INFRAESTRUTURA',4,'heading'),cell(5,b.reportCompany||'',5),cell(10,w.contract||''),cell(11,b.reportCnpj||'',2),cell(13,b.reportAddress||'',6),cell(19,b.reportReprogramming||'',3,'blue')],30);
  row(bm,[],6);
  row(bm,[cell(1,'Localização da obra',4,'label'),cell(5,'Ordem de serviços',2,'label'),cell(7,'Início da obra',2,'label'),cell(9,'Prazo (dias)',2,'label'),cell(11,'Aditivo de prazo (dias)',2,'label'),cell(13,'Previsão de término',2,'label'),cell(15,'Término da obra',2,'label'),cell(17,'Responsável',2,'label'),cell(19,'Valor desta medição',3,'green')],24);
  row(bm,[cell(1,w.location||'',4),cell(5,b.reportOrder||'',2),cell(7,dates(w.start),2),cell(9,duration,2,'number'),cell(11,termDays,2,'number'),cell(13,dates(w.end),2),cell(15,w.stage==='Encerrada'?dates(w.end):'',2),cell(17,w.person||'',2),cell(19,current,3,'currency')],25);
  row(bm,[cell(1,'TABELAS DE REFERÊNCIA',4,'label'),cell(5,'BDI',1,'label'),cell(6,'Deságio',1,'label'),cell(7,'Valor da Prefeitura p/ licitação',3,'label'),cell(10,'Valor do contrato',2,'label'),cell(12,'PERÍODO DE',3,'label'),cell(16,'DATA DE EMISSÃO',2,'label'),cell(19,'Percentual de execução',3,'green')],22);
  row(bm,[cell(1,bases,4),cell(5,b.reportBdi===''||b.reportBdi===undefined?'':Number(b.reportBdi)/100,1,'percent'),cell(6,b.reportDiscount===''||b.reportDiscount===undefined?'':Number(b.reportDiscount)/100,1,'percent'),cell(7,b.reportBidValue===''||b.reportBidValue===undefined?'':Number(b.reportBidValue),3,'currency'),cell(10,globalContract,2,'currency'),cell(12,dates(b.startDate)+' a '+dates(b.endDate),3),cell(16,dates(issued),2),cell(19,execution,3,'percent')],30);
  row(bm,[],7);
  row(bm,[cell(1,'Item',1,'header',null,2),cell(2,'BASE',1,'header',null,2),cell(3,'CÓDIGO',1,'header',null,2),cell(4,'Discriminação dos serviços do orçamento',1,'header',null,2),cell(5,'Unid.',1,'header',null,2),cell(6,'Custo unitário',3,'header'),cell(9,'Quantitativo previsto (vigente)',1,'header',null,2),cell(10,'Total licitado',1,'header',null,2),cell(11,'MEDIDO NO PERÍODO',2,'yellow'),cell(13,'S. excedente',2,'header'),cell(15,'S. não executado',2,'header'),cell(17,'Serviço extra',2,'header'),cell(19,'Replanilhamento / acumulado',3,'header')],28);
  row(bm,[cell(6,'S/BDI',1,'header'),cell(7,'C/BDI',1,'header'),cell(8,'C/DESÁGIO',1,'header'),...[[11,'Q. total'],[12,'(R$) total'],[13,'Q. total'],[14,'(R$) total'],[15,'Q. total'],[16,'(R$) total'],[17,'Q. total'],[18,'(R$) total'],[19,'Q. total'],[20,'(R$) total'],[21,'%']].map(([c,v])=>cell(c,v,1,c===11||c===12?'yellow':'header'))],22);
  // Memory of quantities uses the supplied A:J column arrangement.
  row(mem,[cell(1,w.name,5,'peach',null,2),cell(6,'DATA',2,'label'),cell(8,'BDI',1,'label'),cell(9,b.reportBdi===''||b.reportBdi===undefined?'':Number(b.reportBdi)/100,2,'percent')],25);
  row(mem,[cell(6,dates(issued),2),cell(8,'CONTRATO',1,'label'),cell(9,w.contract||'',2)],22);
  row(mem,[cell(6,'FONTE',1,'header'),cell(7,'VERSÃO / REFERÊNCIA',4,'header')],18);
  row(mem,[cell(1,'LOCAL',1,'label'),cell(2,w.location||'',4),cell(6,bases,5)],26);
  row(mem,[cell(1,'RECURSOS',1,'label'),cell(2,b.reportResources||'',4),cell(6,'PERÍODO',1,'label'),cell(7,dates(b.startDate)+' a '+dates(b.endDate),4)],24);
  row(mem,[cell(1,'BM',1,'label'),cell(2,b.number,4,'yellow'),cell(6,'FISCAL',1,'label'),cell(7,w.person||'',4)],22);
  row(mem,[cell(1,'MEMÓRIA DE CÁLCULO DE QUANTITATIVOS',10,'blue')],25);
  row(mem,[],6);
  row(mem,['ITEM','CÓDIGO','TABELA','DESCRIÇÃO','UND','COMP.','LARG.','PROF. / ALTURA','TAXA','QUANT.'].map((v,i)=>cell(i+1,v,1,'header')),28);
  bm.rows[11].cells.push({col:22,value:'Qtd. medida nos BMs anteriores',span:1,rowspan:2,style:'header'});
  measurementColumns.forEach((m,i)=>bm.rows[11].cells.push({col:23+i,value:'BM '+m.number+' (qtd.)',span:1,rowspan:2,style:m.current?'yellow':'header'}));
  const details=[],groups=[],memoryLinks=[];let previousHeadings=[],activeGroups=[];
  lines.forEach((l,i)=>{
   const headings=BMModel.headings(l);let common=0;
   while(common<headings.length&&common<previousHeadings.length&&headings[common].item===previousHeadings[common].item&&headings[common].description===previousHeadings[common].description)common++;
   activeGroups=activeGroups.slice(0,common);
   for(const heading of headings.slice(common)){
    row(mem,[cell(1,heading.item,1,'group'),cell(2,heading.description,9,'group')],22);
    const groupRow=row(bm,[cell(1,heading.item,1,'blue'),cell(2,'',2,'blue'),cell(4,heading.description,7,'blue'),...Array.from({length:12},(_,j)=>cell(j+11,'',1,'blue'))],24,'blue');
    const group={row:groupRow,details:[]};activeGroups.push(group);groups.push(group);
   }
   previousHeadings=headings;
   const serviceRow=row(mem,[cell(1,l.item,1,'service'),cell(2,l.code,1,'service'),cell(3,l.base,1,'service'),cell(4,l.description,1,'service'),cell(5,l.unit,1,'service'),...Array.from({length:5},(_,j)=>cell(j+6,'',1,'service'))],Math.max(24,Math.ceil(l.description.length/48)*11),'service');
   const parcels=l.memory||[],parcelRows=[];
   if(parcels.length)for(const p of parcels){const n=mem.rows.length+1;parcelRows.push(n);const origin=p.referenceServiceId&&lines.find(x=>x.serviceId===p.referenceServiceId),description=p.description+(p.customFormula?.trim()?' · Fórmula: '+p.customFormula:p.formula&&p.formula!=='product'&&p.formula!=='custom'?' · Fórmula: '+(BMModel.geometryFormulas.find(f=>f[0]===p.formula)?.[1]||{sum:'Somar',subtract:'Subtrair',divide:'Dividir'}[p.formula]):'')+(origin?' · Quantitativo vinculado ao item '+origin.item+(p.referenceRowIds!==undefined?' · linhas '+p.referenceRowIds.map(id=>(origin.memory||[]).findIndex((r,i)=>BMModel.memoryRowId(r,i)===id)+1).join(', '):' · total do item'):'');row(mem,[cell(4,description,1,'text'),...factors.map((k,j)=>cell(j+6,p[k]??'',1,'number')),cell(10,result(p),1,'number',memoryFormula(p,n))],Math.max(18,Math.ceil(description.length/48)*11));if(origin)memoryLinks.push({row:n,serviceId:origin.serviceId,rowIds:p.referenceRowIds});}
   else parcelRows.push(row(mem,[cell(4,l.quantity?'Quantidade informada diretamente no BM':'Sem medição no período',1,'text'),cell(10,l.quantity,1,'number')],24));
   const memoryTotal=row(mem,[cell(8,'TOTAL BM '+b.number,2,'yellow'),cell(10,l.quantity,1,'yellowNumber','SUM(J'+parcelRows[0]+':J'+parcelRows.at(-1)+')')],22);
   row(mem,[],8);
   const n=bm.rows.length+1,raw="'Memória de cálculo'!J"+memoryTotal,extra=l.extra===true?l.accumulated:0,excess=l.excessAccumulated,unexecuted=Math.min(l.accumulated-l.contractQuantity,0);
   row(bm,[cell(1,l.item),cell(2,l.base),cell(3,l.code),cell(4,l.description,1,'text'),cell(5,l.unit),cell(6,l.unitPrice,3,'currency'),cell(9,l.contractQuantity,1,'number'),cell(10,l.contractValue,1,'currency','ROUND(F'+n+'*I'+n+',2)'),cell(11,l.approvedQuantity,1,l.quantity!==0?'yellowNumber':'number','MIN('+raw+',MAX(I'+n+'-V'+n+',0))'),cell(12,l.periodValue,1,l.quantity!==0?'yellowCurrency':'currency','ROUND(K'+n+'*F'+n+',2)'),cell(13,excess,1,'number','MAX(V'+n+'+'+raw+'-I'+n+',0)'),cell(14,l.excessValue,1,'currency','ROUND(M'+n+'*F'+n+',2)'),cell(15,unexecuted,1,'number','MIN(V'+n+'+'+raw+'-I'+n+',0)'),cell(16,Math.min(money(l.accumulatedValue-l.contractValue),0),1,'currency','MIN(T'+n+'-J'+n+',0)'),cell(17,extra,1,'number'),cell(18,money(extra*l.unitPrice),1,'currency','ROUND(Q'+n+'*F'+n+',2)'),cell(19,l.contractedAccumulated,1,'number','MIN(V'+n+'+'+raw+',I'+n+')'),cell(20,l.accumulatedValue,1,'currency','ROUND(S'+n+'*F'+n+',2)'),cell(21,l.contractQuantity?Math.min(l.accumulated/l.contractQuantity,1):'n.a.',1,'percent','IFERROR(MIN(S'+n+'/I'+n+',1),"n.a.")'),cell(22,l.previous,1,'number'),...measurementColumns.map((m,i)=>cell(23+i,BMModel.measuredIn(m,l.serviceId),1,m.current?'yellowNumber':'number',m.current?raw:null))],Math.max(26,Math.ceil(l.description.length/65)*12));
   const entry={row:n,line:l,memoryTotal,serviceRow,parcelRows};details.push(entry);for(const group of activeGroups)group.details.push(entry);
  });
  for(const link of memoryLinks){const origin=details.find(d=>d.line.serviceId===link.serviceId);if(!origin)throw Error('Item de origem não encontrado no relatório.');const formula=link.rowIds===undefined?'J'+origin.memoryTotal:'SUM('+link.rowIds.map(id=>{const index=(origin.line.memory||[]).findIndex((r,i)=>BMModel.memoryRowId(r,i)===id);if(index<0)throw Error('Linha de origem não encontrada no relatório.');return 'J'+origin.parcelRows[index]}).join(',')+')';mem.rows[link.row-1].cells.find(c=>c.col===6).formula=formula;}
  function sumRefs(entries,c){return 'SUM('+entries.map(e=>c+e.row).join(',')+')'}
  for(const g of groups){const gr=bm.rows[g.row-1];for(const c of [12,14,16,18,20]){const letter=col(c),key={12:'periodValue',14:'excessValue',16:'unexecutedValue',18:'extraValue',20:'accumulatedValue'}[c];const val=money(g.details.reduce((s,e)=>s+(key==='periodValue'||key==='accumulatedValue'?e.line[key]:key==='excessValue'?e.line.excessValue:key==='unexecutedValue'?Math.min(money(e.line.accumulatedValue-e.line.contractValue),0):e.line.extra===true?money(e.line.accumulated*e.line.unitPrice):0),0));const found=gr.cells.find(x=>x.col===c);Object.assign(found,{value:val,formula:sumRefs(g.details,letter),style:'blueCurrency'});}}
  const total=bm.rows.length+1,excessValue=money(lines.reduce((s,l)=>s+l.excessValue,0)),extraValue=money(lines.reduce((s,l)=>s+(l.extra===true?money(l.accumulated*l.unitPrice):0),0));
  row(bm,[cell(1,'TOTAL GERAL',9,'yellow'),...[[10,original],[12,current],[14,excessValue],[16,money(lines.reduce((s,l)=>s+Math.min(money(l.accumulatedValue-l.contractValue),0),0))],[18,extraValue],[20,accumulated]].map(([c,v])=>cell(c,v,1,'yellowCurrency',sumRefs(details,col(c)))),cell(21,execution,1,'yellowPercent','IFERROR(MIN(T'+total+'/J10,1),"n.a.")')],26);
  // Link headline results to their owning total, preserving live Excel formulas.
  Object.assign(bm.rows[7].cells.find(c=>c.col===19),{formula:'L'+total,style:'yellowCurrency'});
  Object.assign(bm.rows[9].cells.find(c=>c.col===19),{formula:'U'+total,style:'yellowPercent'});
  row(bm,[],10);
  const summary=row(bm,[cell(6,'RESUMO GERAL DO CONTRATO',6,'header')],24);
  const aditivo=money((w.amendments||[]).filter(a=>a.date<=b.endDate&&['Quantidade','Prazo e quantidade'].includes(a.type)).reduce((s,a)=>s+(Number(a.amount)||0),0));
  for(const [label,value,formula,style] of [
   ['VALOR CONTRATADO GLOBAL',globalContract,'J10','currency'],['VALOR DO BM '+b.number,current,'L'+total,'yellowCurrency'],['TOTAL DE SERVIÇOS EXCEDENTES',excessValue,'N'+total,'currency'],['SALDO EM CONTRATO (SERVIÇOS)',money(globalContract-accumulated),'J10-T'+total,'currency'],['TOTAL DE SERVIÇOS EXTRAS',extraValue,'R'+total,'currency'],['VALOR REPLANILHADO / ACUMULADO',accumulated,'T'+total,'currency'],['VALOR DO ADITIVO',aditivo,null,'currency'],['PERCENTUAL DO ADITIVO',globalContract?aditivo/globalContract:'n.a.',null,'percent']]){
   const r=row(bm,[cell(6,label,4,'text'),cell(10,value,2,style,formula)],20);if(label==='PERCENTUAL DO ADITIVO')bm.rows[r-1].cells[1].formula='IFERROR(J'+(r-1)+'/J10,"n.a.")';
  }
  const progress=BMModel.financialProgress(w,b);
  const remainingNote=progress.remainingPercentage===null?'Informe o valor global da obra para calcular o percentual restante.':progress.remainingPercentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% restantes para a conclusão financeira. Valor global: '+brl(progress.globalValue)+'. Medido acumulado até o BM '+b.number+': '+brl(progress.measured)+'. Saldo a medir: '+brl(progress.remaining)+'.';
  row(bm,[],8);row(bm,[cell(1,remainingNote,bm.printColumns,'group')],32);
  row(mem,[],8);row(mem,[cell(1,remainingNote,10,'group')],40);
  const exceeded=lines.filter(l=>l.excessAccumulated>1e-8);
  const excessSummary=BMModel.excessSummary(w,b);
  if(excessSummary.amount>0){
   row(bm,[],8);row(bm,[cell(1,'ATENÇÃO: QUANTITATIVOS EXCEDENTES',bm.printColumns,'yellow')],26);
   row(mem,[],8);row(mem,[cell(1,'ATENÇÃO: QUANTITATIVOS EXCEDENTES',10,'yellow')],26);
   const percentage=excessSummary.percentage===null?'Informe o valor global da obra para calcular o percentual.':excessSummary.percentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% do valor global da obra ('+brl(excessSummary.globalValue)+').';
   const notification='S. excedente acumulado: '+brl(excessSummary.amount)+' - '+percentage;
   row(bm,[cell(1,notification,bm.printColumns,'yellow')],30);row(mem,[cell(1,notification,10,'yellow')],36);
   for(const l of exceeded){
    const note='Item '+l.item+' - previsto: '+qty(l.contractQuantity)+' '+l.unit+'. Informado neste BM: '+qty(l.quantity)+'. Medido dentro do previsto neste BM: '+qty(l.approvedQuantity)+'. S. excedente neste BM: '+qty(l.excessQuantity)+' ('+brl(l.periodExcessValue)+'). S. excedente acumulado: '+qty(l.excessAccumulated)+' ('+brl(l.excessValue)+').';
    row(bm,[cell(1,note,bm.printColumns,'text')],34);row(mem,[cell(1,note,10,'text')],48);
   }
  }
  row(bm,[],20);row(bm,[cell(2,'Responsável pela contratada',8,'signature'),cell(12,w.person||'Responsável pela fiscalização',8,'signature')],25);
  row(mem,[],20);row(mem,[cell(2,'Responsável pela contratada',3,'signature'),cell(6,w.person||'Responsável pela fiscalização',5,'signature')],25);
  return {sheets:[bm,mem],details,total,summary};
 }
 function html(w,b){
  const {sheets,total:layoutsTotal}=layouts(w,b);
  function sheetHTML(s){
   const occupied=new Set();
   const rendered=s.rows.map(r=>{
    const cells=[];let c=1;
    while(c<=s.printColumns){
     if(occupied.has(r.number+':'+c)){c++;continue}
     const data=r.cells.find(x=>x.col===c);
     if(!data){cells.push('<td class="'+(r.cells.length&&!(s.name==='BM'&&r.number>layoutsTotal)?'body':'empty')+'"></td>');c++;continue}
     for(let rr=r.number+1;rr<r.number+data.rowspan;rr++)for(let cc=c;cc<c+data.span;cc++)occupied.add(rr+':'+cc);
     const value=data.value;let display=value;
     if(typeof value==='number')display=/[Cc]urrency/.test(data.style)?brl(value):/[Pp]ercent/.test(data.style)?(value*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':qty(value);
     const tag=['header','label','blue','yellow','heading'].includes(data.style)?'th':'td';
     cells.push('<'+tag+' class="'+esc(data.style)+'" colspan="'+data.span+'" rowspan="'+data.rowspan+'">'+esc(display)+'</'+tag+'>');c+=data.span;
    }
    return '<tr class="'+(s.name!=='BM'&&negativeRow(r)?'negative-row':'')+'" style="height:'+r.height*(s.name==='BM'?.52:.8)+'pt">'+cells.join('')+'</tr>';
   });
   const widths=s.columns.slice(0,s.printColumns),sum=widths.reduce((a,b)=>a+b,0);
   return '<section class="sheet '+(s.name==='BM'?'bm-sheet':'memory-sheet')+'" aria-label="'+esc(s.name)+'"><h1>'+esc(s.name==='BM'?'Planilha do BM':'Memória de cálculo')+'</h1><table><colgroup>'+widths.map(x=>'<col style="width:'+(100*x/sum)+'%">').join('')+'</colgroup><thead>'+rendered.slice(0,s.repeat).join('')+'</thead><tbody>'+rendered.slice(s.repeat).join('')+'</tbody></table></section>';
  }
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BM '+esc(b.number)+' e memória de cálculo - CT '+esc(w.contract||'')+'</title><style>'+css+'</style></head><body><nav><strong>BM e memória de cálculo</strong><button onclick="window.print()">Imprimir / salvar as duas planilhas em PDF</button><p>A impressão inclui as duas planilhas. Na janela de impressão, mantenha todas as páginas selecionadas.</p></nav><main>'+sheets.map(sheetHTML).join('')+'</main></body></html>';
 }
 const css=`@page{size:A4 landscape;margin:7mm}@page bm{size:A4 landscape;margin:7mm}@page memory{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{margin:0;font-family:Arial,sans-serif;color:#111}nav{padding:16px 24px;background:#f3f5f7;font-size:14px;position:sticky;top:0;z-index:2;border-bottom:1px solid #ddd}nav button{padding:10px 16px;margin-left:20px;cursor:pointer}nav p{margin:10px 0 0}.sheet h1{font-size:18px;margin:0 0 15px}.sheet table{border-collapse:collapse;width:100%;table-layout:fixed}.sheet td,.sheet th{border:.5px solid #555;padding:2px;vertical-align:middle;overflow-wrap:anywhere;white-space:pre-wrap;font-weight:normal}.bm-sheet{page:bm;font-size:6.7px}.memory-sheet{page:memory;font-size:8px;break-before:page;page-break-before:always}.sheet tr.negative-row>td,.sheet tr.negative-row>th{color:#c00000!important}.sheet .empty{border:0}.sheet .label{background:#ffffcc;text-align:right}.sheet .header{background:#d8d8d8;font-weight:bold;text-align:center}.sheet .heading{font-weight:bold;text-align:center}.sheet .yellow,.sheet .yellowNumber,.sheet .yellowCurrency,.sheet .yellowPercent{background:#ffff00;font-weight:bold;text-align:center}.sheet .blue,.sheet .blueCurrency{background:#99ccff;font-weight:bold}.sheet .group{background:#dce6f1;font-weight:bold}.sheet .service{background:#fff2cc}.sheet .green{background:#00ff00;font-weight:bold;text-align:center}.sheet .peach{background:#ffcc99;font-weight:bold;text-align:center}.sheet .number,.sheet .currency,.sheet .percent,.sheet .blueCurrency,.sheet .yellowCurrency,.sheet .yellowNumber,.sheet .yellowPercent{text-align:right;white-space:nowrap}.sheet .body{text-align:center}.sheet .text{text-align:left;line-height:1.3}.sheet .signature{border:0;border-top:1px solid #333;text-align:center}.sheet thead{display:table-header-group}.sheet tr{break-inside:avoid;page-break-inside:avoid}@media screen{body{background:#e9edf1}.sheet{background:white;margin:24px auto;padding:20px;box-shadow:0 2px 12px #0002}.bm-sheet{width:1120px}.memory-sheet{width:794px}main{overflow:auto}}@media print{nav,.sheet h1{display:none}body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet{padding:0;margin:0;width:100%}.bm-sheet{font-size:5.8pt}.memory-sheet{font-size:7pt}.sheet table{font:inherit}.sheet td,.sheet th{padding:1.2pt}.sheet .number,.sheet .currency,.sheet .percent,.sheet .blueCurrency,.sheet .yellowCurrency,.sheet .yellowNumber,.sheet .yellowPercent{white-space:normal}}`;
 function print(w,id){return BMPdf.open(w,id)}
 return {negativeRow,result,sum,memoryEditor,layouts,html,print};
})();
