'use strict';
const BMDrafts=(()=>{
 const prefix='belmonte-bm-draft-v1:',fallback=new Map();
 function read(workId){try{return JSON.parse(localStorage.getItem(prefix+workId)||'{"entries":{}}')}catch{return fallback.get(workId)||{entries:{}}}}
 function save(workId,key,data){const all=read(workId);all.entries||={};all.entries[key]={...data,savedAt:new Date().toISOString()};all.active=key;fallback.set(workId,all);try{localStorage.setItem(prefix+workId,JSON.stringify(all));return true}catch{return false}}
 function load(workId,key){const all=read(workId);return all.entries?.[key||all.active||'new']||null}
 function clear(workId,key){const all=read(workId);delete all.entries[key];if(all.active===key)delete all.active;localStorage.setItem(prefix+workId,JSON.stringify(all));fallback.set(workId,all)}
 return {load,save,clear};
})();
const BMEditor=(()=>{
 const quantity=n=>Number(n).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const legacy=w=>w.bms.filter(b=>!BMModel.hasLines(b));
 const hasDetailed=w=>w.bms.some(BMModel.hasLines);
 const budgetTotal=w=>BMModel.money(w.budget.services.reduce((sum,s)=>sum+BMModel.money(s.unitPrice*s.quantity),0));
 function sectionRows(services,columns,render){
  let previous=[];
  return services.map((service,index)=>{
   const headings=BMModel.headings(service);let common=0;
   while(common<headings.length&&common<previous.length&&headings[common].item===previous[common].item&&headings[common].description===previous[common].description)common++;
   const rows=headings.slice(common).map(h=>'<tr class="budget-section"><th colspan="'+columns+'" style="padding-left:'+((h.level||0)*20+10)+'px">'+esc(h.item)+' '+esc(h.description)+'</th></tr>').join('');previous=headings;
   return rows+render(service,index);
  }).join('');
 }
 function mergeImported(existing,imported){
  const used=new Set(),byItem=new Map();
  for(const service of existing){const key=BMModel.key(service);if(!byItem.has(key))byItem.set(key,[]);byItem.get(key).push(service);}
  const signature=s=>JSON.stringify([s.base,s.code,s.description,s.unit,s.group||''].map(v=>String(v||'').trim()));
  const matches=imported.map(source=>{const current=byItem.get(BMModel.key(source))?.find(s=>!used.has(s.id)&&signature(s)===signature(source));if(current)used.add(current.id);return current;});
  for(let i=0;i<imported.length;i++)if(!matches[i]){const current=byItem.get(BMModel.key(imported[i]))?.find(s=>!used.has(s.id));if(current){matches[i]=current;used.add(current.id);}}
  const services=imported.map((source,i)=>{
   const current=matches[i];
   return current?{...structuredClone(current),base:source.base,code:source.code,description:source.description,group:source.group,sections:structuredClone(source.sections||[]),sourceOrder:source.sourceOrder}:structuredClone(source);
  });
  return services.concat(structuredClone(existing.filter(s=>!used.has(s.id))));
 }
 function previousTable(w,b){
  if(!BMModel.hasLines(b))return '';
  const columns=BMModel.measurementColumns(w,b);
  return '<h4>Quantitativos por boletim de medição</h4><div class="service-table-wrap"><table class="service-table"><thead><tr><th>Item</th><th>Serviço</th><th>Unidade</th><th>Total anterior</th>'+columns.map(c=>'<th>BM '+esc(c.number)+' (qtd.)</th>').join('')+'<th>Acumulado</th></tr></thead><tbody>'+sectionRows(BMModel.lineRows(w,b),5+columns.length,r=>'<tr><td>'+esc(r.item)+'</td><td>'+esc(r.description)+'</td><td>'+esc(r.unit)+'</td><td>'+quantity(r.previous)+'</td>'+columns.map(c=>'<td>'+quantity(BMModel.measuredIn(c,r.serviceId))+'</td>').join('')+'<td>'+quantity(r.accumulated)+'</td></tr>')+'</tbody></table></div>';
 }
 function progressNotice(w){
  const p=BMModel.financialProgress(w);
  if(p.remainingPercentage===null)return '<p class="progress-notice" role="status">Informe o valor global da obra para calcular o percentual restante.</p>';
  return '<section class="progress-notice" role="status"><strong>'+p.remainingPercentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% restantes para a conclusão financeira</strong><p>Valor global: '+brl(p.globalValue)+' · Medido acumulado: '+brl(p.measured)+' · Saldo a medir: '+brl(p.remaining)+'</p></section>';
 }
 function excessNotice(w,bm){
  const summary=BMModel.excessSummary(w,bm);if(summary.amount<=0)return '';
  const percentage=summary.percentage===null?'Informe o valor global da obra para calcular o percentual.':summary.percentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% do valor global da obra ('+brl(summary.globalValue)+').';
  return '<p class="budget-warning" role="status"><strong>S. excedente acumulado: '+brl(summary.amount)+'</strong> · '+esc(percentage)+(summary.bmNumber?' · Até o BM '+esc(summary.bmNumber):'')+'</p>';
 }
 function history(w){
  return w.bms.slice().sort((a,b)=>-BMModel.order(a,b)).map(b=>'<details class="item" data-detail="'+b.id+'"><summary>BM '+esc(b.number)+' · '+esc(b.month)+' · '+brl(b.value)+' · '+pending(b,bmDocs)+' pendências'+(BMModel.hasLines(b)?' · por serviços':' · somente valor')+'</summary>'+excessNotice(w,b)+previousTable(w,b)+docsUI(b,bmDocs,b.id)+'<div class="actions"><button data-bmedit="'+b.id+'">Editar BM</button>'+(BMModel.hasLines(b)?'<button data-bmexport="'+b.id+'">Baixar Excel (BM + memória)</button><button data-bmpdf="'+b.id+'">Imprimir BM + memória</button><button data-bmdownloadpdf="'+b.id+'">Baixar PDF das duas planilhas</button>':'')+'<button data-bmdel="'+b.id+'">Excluir BM</button></div></details>').join('');
 }
 function panel(w){
  return '<section class="budget-intro"><div class="line"><h3>Orçamento de serviços</h3><div class="actions"><button data-budgetimport>Importar orçamento Excel</button>'+(w.budget?'<button data-budgetedit>Editar serviços e saldo anterior</button><button data-budgetremove>Excluir orçamento importado</button>':'<button data-budgetedit>Cadastrar serviços manualmente</button>')+'</div></div>'+
   (w.budget?'<p>'+w.budget.services.length+' serviço(s) · Orçamento original dos itens '+brl(budgetTotal(w))+(w.budget.baselineMonth?' · Saldo anterior até '+esc(w.budget.baselineMonth):'')+'</p>':'<p>Importe a planilha contratada para preencher as medições por quantidade de serviço.</p>')+(w.budgetArchives?.length&&!w.budget?'<p>Há um orçamento retirado que pode ser restaurado.</p><button data-budgetrestore>Restaurar último orçamento retirado</button>':'')+'</section>'+progressNotice(w)+excessNotice(w)+'<div id="bm-entry"></div><h3>Medições registradas</h3>'+history(w);
 }
 function legacyForm(w,b){
  return '<h3>'+(b?'Editar BM registrado por valor':'Registrar BM por valor')+'</h3><form id="bmform"><div class="fields">'+field('Número do BM','number',b?.number||'','text','required')+field('Competência','month',b?.month||$('month').value,'month','required')+field('Valor do BM (R$)','value',b?.value??'','number','required min="0" step="0.01"')+'</div><div class="actions"><button class="primary">Salvar BM</button></div></form>';
 }
 function period(month){
  const [year,m]=month.split('-').map(Number);
  return [month+'-01',month+'-'+String(new Date(year,m,0).getDate()).padStart(2,'0')];
 }
 function bind(w,editing){
  let savedDraft=BMDrafts.load(w.id,editing?.id);
  if(!editing&&savedDraft?.editingId){editing=w.bms.find(b=>b.id===savedDraft.editingId);if(!editing)savedDraft=null;}
  const draftKey=editing?.id||'new';
  if(savedDraft&&savedDraft.editingId!==(editing?.id||null))savedDraft=BMDrafts.load(w.id,draftKey);
  const savedBase=editing?JSON.stringify(editing):null;

  if(!w.budget||editing&&!BMModel.hasLines(editing)){
   $('bm-entry').innerHTML=legacyForm(w,editing);bindBM(w,editing,()=>BMDrafts.clear(w.id,draftKey));draftGuard(w,editing,$('bmform'),()=>({fields:Object.fromEntries(new FormData($('bmform')))}),savedDraft);return;
  }
  const initialMonth=savedDraft?.fields?.month||editing?.month||$('month').value,dates=period(initialMonth);
  $('bm-entry').innerHTML='<h3>'+(editing?'Editar BM por serviços':'Novo BM por serviços')+'</h3><form id="bmform"><div class="fields">'+field('Número do BM','number',editing?.number||'','text','required')+field('Competência','month',initialMonth,'month','required')+field('Início do período','startDate',editing?.startDate||dates[0],'date','required')+field('Fim do período','endDate',editing?.endDate||dates[1],'date','required')+'</div><div class="service-table-wrap"><table class="service-table"><thead><tr><th>Item</th><th>Serviço</th><th>Unidade</th><th>Preço unitário</th><th>Contratado vigente</th><th>BMs anteriores (qtd.)</th><th>Quantidade neste BM</th><th>Acumulado</th><th>Saldo</th><th>Valor neste BM</th></tr></thead><tbody id="bm-lines"></tbody></table></div><p id="bm-overrun" class="budget-warning" role="status" hidden></p><p class="bm-total">Valor calculado do BM <strong id="bm-total"></strong></p><div class="actions"><button class="primary">Salvar BM</button>'+(editing?'<button type="button" data-budgetback>Cancelar edição</button>':'')+'</div></form>';
  const form=$('bmform');
  const reportFields=[['Modalidade / número da licitação','reportModality'],['Contratada','reportCompany'],['CNPJ da contratada','reportCnpj'],['Endereço da contratada','reportAddress'],['Ordem de serviços','reportOrder'],['Reprogramação','reportReprogramming'],['Tabelas de referência / versões','reportReferences'],['Recursos','reportResources'],['BDI (%)','reportBdi','number'],['Fator de deságio (%)','reportDiscount','number'],['Valor da Prefeitura para licitação (R$)','reportBidValue','number'],['Data de emissão','reportIssued','date']];
  const reportDetails=document.createElement('details');reportDetails.className='item';
  reportDetails.innerHTML='<summary>Dados do cabeçalho das duas planilhas</summary><div class="fields">'+reportFields.map(([label,name,type])=>field(label,name,editing?.[name]??(name==='reportIssued'?today:''),type||'text',type==='number'?'min="0" step="any"':'')).join('')+'</div>';
  form.insertBefore(reportDetails,form.querySelector('.service-table-wrap'));
  const services=BMModel.orderedServices(w,editing?.lines);
  const values=new Map(services.map(s=>[s.id,savedDraft?.quantities&&s.id in savedDraft.quantities?savedDraft.quantities[s.id]:editing?.lines.find(l=>l.serviceId===s.id)?.quantity||0]));
  const memory=new Map(services.map(s=>[s.id,structuredClone(savedDraft?.memory?.[s.id]||editing?.lines.find(l=>l.serviceId===s.id)?.memory||[])]));
  if(savedDraft?.fields)for(const[k,v]of Object.entries(savedDraft.fields))if(form.elements[k])form.elements[k].value=v;
  function currentLines(){
   return services.map(s=>{
    const priorLine=editing?.lines.find(l=>l.serviceId===s.id);
    return {serviceId:s.id,quantity:values.get(s.id),unit:s.unit,unitPrice:priorLine?.unitPrice??s.unitPrice,contractQuantity:BMModel.allowance(s,form.elements.month.value),memory:memory.get(s.id)};
   });
  }
  function updateTotals(){
   const lines=currentLines(),warnings=[];
   const candidate={...Object.fromEntries(new FormData(form)),id:editing?.id||'current',lines};
   const calculated=BMModel.lineRows(w,candidate);
   calculated.forEach((l,i)=>{
    $('bm-acc-'+i).textContent=quantity(l.contractedAccumulated);
    $('bm-balance-'+i).textContent=quantity(l.balance);
    $('bm-line-value-'+i).textContent=brl(l.periodValue);for(const cell of [$('bm-approved-'+i),$('bm-line-value-'+i),form.querySelector('[data-measure="'+i+'"]')?.closest('td')])cell?.classList.toggle('measured-period',l.quantity!==0);
    $('bm-approved-'+i).textContent=quantity(l.approvedQuantity);
    $('bm-excess-'+i).textContent=quantity(l.excessQuantity)+' · '+brl(l.periodExcessValue);
    if(l.excessAccumulated>1e-8)warnings.push('item '+services[i].item+': '+quantity(l.excessQuantity)+' '+l.unit+' excedente(s) neste BM, '+quantity(l.excessAccumulated)+' no acumulado');
   });
   $('bm-total').textContent=brl(BMModel.money(calculated.reduce((n,l)=>n+l.periodValue,0)));
   $('bm-overrun').hidden=!warnings.length;
   const excess=BMModel.excessSummary(w,candidate);
   $('bm-overrun').textContent=(excess.amount>0?'S. excedente acumulado: '+brl(excess.amount)+' · '+(excess.percentage===null?'Informe o valor global da obra.':excess.percentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% do valor global da obra.')+' ':'')+'O medido fica limitado ao previsto. O restante será informado em S. excedente no BM gerado. '+warnings.join('; ')+'.';
  }
  function renderLines(){
   const current={...Object.fromEntries(new FormData(form)),id:editing?.id||'current',lines:currentLines()};
   const priorColumns=BMModel.measurementColumns(w,current).filter(c=>!c.current);
   form.querySelector('thead tr').innerHTML='<th>Item</th><th>Serviço</th><th>Unidade</th><th>Preço unitário</th><th>Contratado vigente</th><th>Total dos BMs anteriores</th>'+priorColumns.map(c=>'<th>BM '+esc(c.number)+' (qtd.)</th>').join('')+'<th>BM '+esc(current.number||'atual')+' (qtd.)</th><th>Medido dentro do previsto</th><th>S. excedente neste BM</th><th>Acumulado previsto</th><th>Saldo</th><th>Valor neste BM</th>';
   $('bm-lines').innerHTML=sectionRows(services,12+priorColumns.length,(s,i)=>'<tr><td>'+esc(s.item)+'</td><td><b>'+esc(s.description)+'</b><small>'+esc([s.base,s.code].filter(Boolean).join(' '))+'</small></td><td>'+esc(s.unit)+'</td><td>'+brl(s.unitPrice)+'</td><td>'+quantity(BMModel.allowance(s,form.elements.month.value))+'</td><td>'+quantity(BMModel.previous(w,s.id,form.elements.month.value,editing?.id,Object.fromEntries(new FormData(form))))+'</td>'+priorColumns.map(c=>'<td>'+quantity(BMModel.measuredIn(c,s.id))+'</td>').join('')+'<td><input aria-label="Quantidade neste BM do item '+esc(s.item)+'" data-measure="'+i+'" type="number" min="0" step="any" required '+(memory.get(s.id)?.length?'readonly':'')+' value="'+esc(values.get(s.id))+'"></td><td id="bm-approved-'+i+'"></td><td id="bm-excess-'+i+'"></td><td id="bm-acc-'+i+'"></td><td id="bm-balance-'+i+'"></td><td id="bm-line-value-'+i+'"></td></tr>');
   updateTotals();
  }
  form.elements.month.onchange=()=>{
   const dates=period(form.elements.month.value);form.elements.startDate.value=dates[0];form.elements.endDate.value=dates[1];renderLines();
  };
  let memoryUI;
  form.oninput=e=>{
   if(e.target.name==='number'){form.querySelector('thead tr').children[6+BMModel.measurementColumns(w,{...Object.fromEntries(new FormData(form)),id:editing?.id||'current',lines:[]}).filter(c=>!c.current).length].textContent='BM '+(e.target.value||'atual')+' (qtd.)';return}
   if(['startDate','endDate'].includes(e.target.name)){updateTotals();return}
   if(e.target.dataset.measure!==undefined){
    values.set(services[Number(e.target.dataset.measure)].id,e.target.value===''?NaN:Number(e.target.value));if(memoryUI)memoryUI.refresh();else updateTotals();
   }
  };
  form.onsubmit=async e=>{
   e.preventDefault();form.saveDraft?.();const fields=Object.fromEntries(new FormData(form)),lines=currentLines();
   fields.number=fields.number.trim();
   if(!fields.number||lines.some(l=>!Number.isFinite(l.quantity)||l.quantity<0))return alert('Preencha o número do BM e todas as quantidades com valores válidos.');
   if(!confirmBMAction('save',w,fields))return;
   await update(work=>{
    if(work.bms.some(b=>b.id!==editing?.id&&b.number.toLowerCase()===fields.number.toLowerCase()))throw Error('Já existe um BM com este número.');
    const prior=work.bms.find(b=>b.id===editing?.id);
    if(editing&&!prior)throw Error('Este BM foi removido. Atualize o painel.');
    if(editing&&JSON.stringify(prior)!==(savedDraft?.base||savedBase))throw Error('Este BM mudou depois do início do rascunho. Seu rascunho foi preservado. Confira a versão atual antes de substituí-la.');
    const entry={...prior,...fields,id:editing?.id||crypto.randomUUID(),lines,allocationVersion:2,value:BMModel.approvedTotal(work,{...fields,id:editing?.id||'current',lines}),docs:prior?.docs||{},waived:prior?.waived||[]};
    if(prior)work.bms[work.bms.indexOf(prior)]=entry;else work.bms.push(entry);
    BMModel.validateWork(work);
   },editing?.id,()=>BMDrafts.clear(w.id,draftKey));
  };
  renderLines();
  memoryUI=BMReport.memoryEditor(services,memory,totals=>{for(const [id,total]of totals)if(memory.get(id)?.length)values.set(id,total);for(const input of form.querySelectorAll('[data-measure]')){const id=services[Number(input.dataset.measure)].id;input.readOnly=!!memory.get(id)?.length;if(input!==document.activeElement)input.value=values.get(id)}updateTotals()},values);
  form.insertBefore(memoryUI,form.querySelector('.bm-total'));
  draftGuard(w,editing,form,()=>({fields:Object.fromEntries(new FormData(form)),quantities:Object.fromEntries(values),memory:Object.fromEntries(memory)}),savedDraft);
 }
 function draftGuard(w,editing,form,snapshot,restored){
  const key=editing?.id||'new',base=restored?.base??(editing?JSON.stringify(editing):null);
  const status=document.createElement('div');status.className='bm-draft-status';status.setAttribute('role','status');status.innerHTML='<strong></strong><p>Rascunho somente neste aparelho. Clique em Salvar BM para registrar a medição e colocá-la na fila de sincronização.</p><button type="button">Descartar rascunho</button>';form.prepend(status);
  const label=status.querySelector('strong');label.textContent=restored?'Rascunho restaurado de '+new Date(restored.savedAt).toLocaleString('pt-BR'):'Preenchimento com rascunho automático';
  if(restored?.fields)for(const[k,v]of Object.entries(restored.fields))if(form.elements[k])form.elements[k].value=v;
  let last='';
  function save(){
   const data={...snapshot(),editingId:editing?.id||null,base};const text=JSON.stringify(data);if(text===last)return;
   const persisted=BMDrafts.save(w.id,key,data);last=persisted?text:'';status.classList.toggle('draft-error',!persisted);
   label.textContent=persisted?'Rascunho salvo neste aparelho às '+new Date().toLocaleTimeString('pt-BR'):'Não foi possível salvar o rascunho no aparelho. Mantenha esta tela aberta e salve o BM.';
  }
  form.saveDraft=save;
  form.addEventListener('input',save);form.addEventListener('change',save);
  form.addEventListener('click',e=>{if(e.target.closest('[data-memoryadd],[data-memorylink],[data-memoryremove],[data-memorymove]'))save()});
  status.querySelector('button').onclick=()=>{if(confirm('Descartar somente este rascunho? O BM registrado não será alterado.')){BMDrafts.clear(w.id,key);bind(w,editing)}};
 }
 async function exportBM(w,id){
  const bm=w.bms.find(b=>b.id===id);
  if(!BMModel.hasLines(bm))return;
  try{
   BMModel.validateWork(w);
   const response=await fetch('/bm-template.xlsx');
   if(!response.ok)throw Error('Falha ao carregar o modelo Excel.');
   const blob=await XlsxIO.exportBM(w,bm,await response.arrayBuffer());
   const url=URL.createObjectURL(blob);
   download(url,('BM-'+bm.number+'-CT-'+(w.contract||'obra')).replace(/[^a-z0-9._-]/gi,'-')+'.xlsx');
   setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){alert('Falha ao gerar Excel: '+error.message)}
 }
 function editBudget(w,imported,sourceName){
  const existing=w.budget?.services||[];
  const services=imported?mergeImported(existing,imported):structuredClone(existing);
  const latestLegacy=legacy(w).map(b=>b.month).sort().at(-1)||'';
  const baseline=w.budget?.baselineMonth||latestLegacy;
  const locked=hasDetailed(w);
  const used=new Set(w.bms.filter(BMModel.hasLines).flatMap(b=>b.lines.map(l=>l.serviceId)));
  $('content').innerHTML='<div class="line"><h2>Serviços do orçamento</h2><button data-budgetback>Voltar à obra</button></div><p>'+esc(w.name)+'</p><form id="budgetform"><div class="fields">'+field('Quantidades anteriores até a competência','baselineMonth',baseline,'month',locked?'readonly':'')+'</div><p>Informe, em cada serviço, a quantidade já medida até essa competência. Os novos BMs serão calculados a partir dela.</p><div class="service-table-wrap"><table class="service-table budget-table"><thead><tr><th>Item</th><th>Base</th><th>Código</th><th>Descrição</th><th>Unidade</th><th>Preço unitário contratado (R$)</th><th>Quantidade original</th><th>Medido antes do sistema</th><th>Ações</th></tr></thead><tbody id="budget-lines"></tbody></table></div><div class="actions"><button type="button" id="add-service">Adicionar serviço</button><button class="primary">Salvar orçamento</button></div><p id="budget-total"></p></form>'+(existing.length?adjustmentPanel(w):'');
  $('modal').classList.add('works-modal');
  const pageSize=1000;let page=0;
  const pager=document.createElement('div');pager.className='actions';pager.id='budget-pagination';$('budget-lines').closest('.service-table-wrap').after(pager);
  function renderServices(){
   page=Math.min(page,Math.max(0,Math.ceil(services.length/pageSize)-1));const offset=page*pageSize;
   $('budget-lines').innerHTML=sectionRows(services.slice(offset,offset+pageSize),9,(s,index)=>{
    const i=offset+index;
    const immutable=used.has(s.id),opening=locked?'readonly':'';
    const data=(key,type='text',extra='')=>'<input aria-label="'+esc(key)+' do item '+esc(s.item||i+1)+'" data-service="'+i+'" data-key="'+key+'" type="'+type+'" value="'+esc(s[key]??'')+'" '+extra+'>';
    return '<tr><td>'+data('item','text',immutable?'readonly':'required')+'</td><td>'+data('base')+'</td><td>'+data('code')+'</td><td>'+data('description','text',immutable?'readonly':'required')+'</td><td>'+data('unit','text',immutable?'readonly':'required')+'</td><td>'+data('unitPrice','number','min="0" step="any" required '+(immutable?'readonly':''))+'</td><td>'+data('quantity','number','min="0" step="any" required '+(immutable?'readonly':''))+'</td><td>'+data('openingQuantity','number','min="0" step="any" required '+opening)+'</td><td>'+(immutable?'Já medido':'<button type="button" data-remove-service="'+i+'">Remover</button>')+'</td></tr>';
   });
   pager.innerHTML='<button type="button" data-budget-page="previous" '+(page===0?'disabled':'')+'>Anterior</button><span role="status">Serviços '+(services.length?offset+1:0)+'–'+Math.min(offset+pageSize,services.length)+' de '+services.length+' · Todos os serviços serão salvos</span><button type="button" data-budget-page="next" '+(offset+pageSize>=services.length?'disabled':'')+'>Próxima</button>';
   $('budget-total').textContent='Total original dos serviços '+brl(BMModel.money(services.reduce((sum,s)=>sum+BMModel.money((s.quantity||0)*(s.unitPrice||0)),0)));
  }
  pager.onclick=e=>{const button=e.target.closest('[data-budget-page]');if(!button)return;page+=button.dataset.budgetPage==='next'?1:-1;renderServices();};
  // Existing value-only BMs need an explicit opening quantity, including a true zero.
  if(!w.budget&&latestLegacy)for(const service of services)service.openingQuantity='';
  renderServices();
  $('add-service').onclick=()=>{services.push({id:crypto.randomUUID(),item:'',base:'',code:'',description:'',unit:'',unitPrice:0,quantity:0,openingQuantity:latestLegacy&&!locked?'':0});page=Math.floor((services.length-1)/pageSize);renderServices()};
  $('budget-lines').oninput=e=>{
   const el=e.target;if(el.dataset.service===undefined)return;
   const service=services[Number(el.dataset.service)],key=el.dataset.key;
   service[key]=el.type==='number'?(el.value===''?'':Number(el.value)):el.value;
   $('budget-total').textContent='Total original dos serviços '+brl(BMModel.money(services.reduce((sum,s)=>sum+BMModel.money((s.quantity||0)*(s.unitPrice||0)),0)));
  };
  $('budget-lines').onclick=e=>{
   const button=e.target.closest('[data-remove-service]');if(!button)return;
   services.splice(Number(button.dataset.removeService),1);renderServices();
  };
  $('budgetform').onsubmit=async e=>{
   e.preventDefault();
   const baselineMonth=e.target.elements.baselineMonth.value;
   if(latestLegacy&&(!baselineMonth||baselineMonth<latestLegacy))return alert('O saldo anterior deve cobrir os BMs por valor já cadastrados até '+latestLegacy+'.');
   await update(work=>{
    if(locked&&baselineMonth!==work.budget.baselineMonth)throw Error('A competência de abertura já possui medições vinculadas.');
    work.budget={...work.budget,version:1,baselineMonth,sourceName:sourceName||work.budget?.sourceName||'Cadastro manual',services:structuredClone(services)};
    if(imported)work.value=BMModel.contractValue(work);
    BMModel.validateWork(work);
   });
  };
  if($('adjustmentform'))bindAdjustment(w);
 }
 function adjustmentPanel(w){
  const entries=w.budget.services.flatMap(s=>(s.adjustments||[]).map(a=>'<li>Item '+esc(s.item)+' · '+esc(a.month)+' · '+quantity(a.quantity)+' '+esc(s.unit)+' · '+esc(a.reference||'Sem referência')+' <button type="button" data-adjustremove="'+esc(s.id)+'" data-adjustid="'+esc(a.id)+'">Excluir ajuste</button></li>')).join('');
  return '<section class="budget-adjustments"><h3>Ajustes de quantidade por serviço</h3><p>Registre os acréscimos ou supressões autorizados para calcular o contratado vigente de cada competência.</p><form id="adjustmentform"><div class="fields"><label>Serviço<select name="service">'+w.budget.services.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.item+' — '+s.description)+'</option>').join('')+'</select></label>'+field('Competência de vigência','month',$('month').value,'month','required')+field('Quantidade acrescentada ou suprimida','quantity','','number','step="any" required')+field('Referência do aditivo','reference','','text','required')+'</div><div class="actions"><button>Registrar ajuste de quantidade</button></div></form>'+(entries?'<ul>'+entries+'</ul>':'')+'</section>';
 }
 function bindAdjustment(w){
  $('adjustmentform').onsubmit=async e=>{
   e.preventDefault();const fields=Object.fromEntries(new FormData(e.target)),amount=Number(fields.quantity);
   if(!Number.isFinite(amount)||!amount)return alert('Informe a quantidade do ajuste. Para supressão, use um valor negativo.');
   await update(work=>{
    const service=work.budget.services.find(s=>s.id===fields.service);
    if(!service)throw Error('Serviço não encontrado.');
    service.adjustments??=[];service.adjustments.push({id:crypto.randomUUID(),month:fields.month,quantity:amount,reference:fields.reference.trim()});
    for(const b of work.bms.filter(BMModel.hasLines))for(const line of b.lines)if(line.serviceId===service.id)line.contractQuantity=BMModel.allowance(service,b.month);
    if(BMModel.allowance(service,fields.month)<0)throw Error('A supressão excede a quantidade contratada.');
   });
  };
 }
 async function openImport(w){
  let workbook,fileName='',mapping,reading=0;
  $('content').innerHTML='<div class="line"><h2>Importar orçamento Excel</h2><button data-budgetback>Voltar à obra</button></div><p>Selecione o arquivo .xlsx e a coluna do preço final contratado, com BDI e desconto já aplicados quando fizerem parte do preço. A importação mantém a ordem dos tópicos, subtópicos e serviços. Nos itens já cadastrados, atualiza base, código, descrição e hierarquia, preservando preços, quantidades e medições. Itens com numeração repetida são aceitos como serviços separados. Confira os dados antes de salvar.</p><label>Planilha do orçamento<input id="budget-file" type="file" accept=".xlsx"></label><p id="import-status" role="status"></p><div id="import-settings"></div><div id="import-preview"></div>';
  $('modal').classList.add('works-modal');
  $('budget-file').onchange=async e=>{
   const file=e.target.files[0];if(!file)return;const sequence=++reading;
   try{
    if(!/\.xlsx$/i.test(file.name))throw Error('Salve a planilha no formato .xlsx.');
    $('import-status').textContent='Lendo a planilha…';
    const parsed=await XlsxIO.read(await file.arrayBuffer());if(sequence!==reading)return;workbook=parsed;fileName=file.name;
    $('import-status').textContent='';
    const recommended=workbook.sheets.find(s=>/^(bm|or[cç]amento)/i.test(s.name))||workbook.sheets[0];
    settings(recommended.name);
   }catch(error){if(sequence!==reading)return;$('import-status').textContent=error.message;$('import-settings').innerHTML='';$('import-preview').innerHTML=''}
  };
  function settings(name){
   const sheet=workbook.sheets.find(s=>s.name===name);mapping=XlsxIO.detect(sheet);
   const maxColumn=Math.max(0,...sheet.rows.map(r=>r.values.length));
   const columnLabel=i=>{const headers=sheet.rows.filter(r=>r.number<mapping.start).map(r=>r.values[i]).filter(v=>typeof v==='string'&&v.trim());const sample=sheet.rows.filter(r=>r.number>=mapping.start).map(r=>r.values[i]).find(v=>v!==''&&v!==undefined&&typeof v!=='object');return XlsxIO.column(i)+' — '+String(headers.at(-1)||'Sem título').slice(0,45)+(sample!==undefined?' · '+String(sample).slice(0,35):'')};
   const optionsFor=key=>'<option value="-1">Não utilizar</option>'+Array.from({length:Math.min(maxColumn,200)},(_,i)=>'<option value="'+i+'" '+(mapping[key]===i?'selected':'')+'>'+esc(columnLabel(i))+'</option>').join('');
   $('import-settings').innerHTML='<div class="fields"><label>Aba<select id="import-sheet">'+options(workbook.sheets.map(s=>s.name),sheet.name)+'</select></label>'+field('Primeira linha dos serviços','import-start',mapping.start,'number','min="1" required')+field('Última linha dos serviços','import-end',sheet.rows.at(-1)?.number||mapping.start,'number','min="1" required')+
    [['item','Item'],['base','Base / tabela'],['code','Código'],['description','Descrição'],['unit','Unidade'],['unitPrice','Preço unitário contratado'],['quantity','Quantidade contratada']].map(([key,label])=>'<label>'+label+'<select data-map="'+key+'">'+optionsFor(key)+'</select></label>').join('')+'</div><div class="actions"><button id="review-import">Conferir serviços</button></div>';
   $('import-sheet').onchange=e=>settings(e.target.value);
   $('review-import').onclick=review;
   review();
  }
  function review(){
   try{
    const sheet=workbook.sheets.find(s=>s.name===$('import-sheet').value);
    const map={start:Number(document.querySelector('[name="import-start"]').value),end:Number(document.querySelector('[name="import-end"]').value)};
    for(const el of $('import-settings').querySelectorAll('[data-map]'))map[el.dataset.map]=Number(el.value);
    if(['item','description','unit','unitPrice','quantity'].some(k=>map[k]<0))throw Error('Selecione as colunas de item, descrição, unidade, preço e quantidade.');
    if(!Number.isInteger(map.start)||map.start<1||!Number.isInteger(map.end)||map.end<map.start)throw Error('Informe a primeira linha dos serviços.');
    const result=XlsxIO.extract(sheet,map);
    const previewLimit=1000;
    const total=BMModel.money(result.services.reduce((sum,s)=>sum+BMModel.money(s.unitPrice*s.quantity),0));
    $('import-preview').innerHTML='<h3>Conferência da importação</h3><p>'+result.services.length+' serviço(s) · Total '+brl(total)+'</p>'+(result.issues.length?'<div class="budget-warning">'+result.issues.slice(0,20).map(esc).join('<br>')+'</div>':'')+
     '<div class="service-table-wrap"><table class="service-table"><thead><tr><th>Item</th><th>Base</th><th>Código</th><th>Descrição</th><th>Unidade</th><th>Preço unitário</th><th>Quantidade</th></tr></thead><tbody>'+sectionRows(result.services.slice(0,previewLimit),7,s=>'<tr><td>'+esc(s.item)+'</td><td>'+esc(s.base)+'</td><td>'+esc(s.code)+'</td><td>'+esc(s.description)+'</td><td>'+esc(s.unit)+'</td><td>'+brl(s.unitPrice)+'</td><td>'+quantity(s.quantity)+'</td></tr>')+'</tbody></table></div>'+(result.services.length>previewLimit?'<p>Amostra dos primeiros '+previewLimit+' serviços. Os '+result.services.length+' serviços serão levados para a conferência final.</p>':'')+'<p id="import-confirm-status" role="status"></p><div class="actions"><button type="button" id="use-import" class="primary" '+(!result.services.length||result.issues.length?'disabled':'')+'>Usar estes serviços</button></div>';
    $('use-import').onclick=async event=>{
     event.stopPropagation();const button=event.currentTarget;if(button.disabled)return;button.disabled=true;button.textContent='Preparando serviços…';$('import-confirm-status').textContent='Abrindo a conferência final dos '+result.services.length+' serviços…';
     await new Promise(resolve=>setTimeout(resolve,0));
     try{editBudget(w,result.services,fileName);$('budgetform').insertAdjacentHTML('afterbegin','<p role="status">'+result.services.length+' serviços carregados para conferência. Clique em Salvar orçamento para confirmar a importação.</p>');$('content').scrollIntoView({block:'start'});}catch(error){if($('use-import')){$('use-import').disabled=false;$('use-import').textContent='Usar estes serviços';}const status=$('import-confirm-status');if(status)status.textContent='Não foi possível abrir os serviços: '+error.message;else alert('Não foi possível abrir os serviços: '+error.message);}
    };
   }catch(error){$('import-preview').textContent=error.message}
  }
 }
 return {panel,bind,exportBM,editBudget,openImport,mergeImported,sectionRows,excessNotice,progressNotice};
})();
