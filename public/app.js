'use strict';
const $=id=>document.getElementById(id);
// Fullscreen is requested only from a user gesture; no data or navigation changes.
const fullscreenButton=$('fullscreenButton');
function updateFullscreenButton(){
  const active=!!document.fullscreenElement;
  fullscreenButton.textContent=active?'⛶ Sair da tela cheia':'⛶ Tela cheia';
  fullscreenButton.setAttribute('aria-pressed',String(active));
  fullscreenButton.title=active?'Sair da tela cheia (Esc)':'Ampliar o painel em tela cheia';
}
fullscreenButton.addEventListener('click',async()=>{
  try{
    if(document.fullscreenElement) await document.exitFullscreen();
    else if(document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen();
    else alert('Este navegador não oferece tela cheia pelo botão. No computador, use F11.');
  }catch(error){
    alert('Não foi possível ativar a tela cheia. Abra o painel diretamente no navegador e tente novamente. No computador, você também pode usar F11.');
  }
  updateFullscreenButton();
});
document.addEventListener('fullscreenchange',updateFullscreenButton);
updateFullscreenButton();
// BM confirmation gate: cancelling leaves the action untouched.
function confirmBMAction(action,work,bm){
 const labels={save:'salvar',edit:'editar',excel:'baixar o Excel',pdf:'baixar o PDF',print:'imprimir / salvar em PDF',file:'baixar o documento'};
 if(!labels[action])return false;
 const context='Obra: '+(work.name||'Sem nome')+'\nContrato: '+(work.contract||'Não informado')+'\nBM: '+(bm?.number||'Novo')+(bm?.month?' · '+bm.month:'');
 const operation=labels[action];
 return confirm('Confirmar ação no BM\n\n'+context+'\n\nDeseja '+operation+'?\nCancelar interrompe esta ação e mantém o preenchimento.');
}
// End BM confirmation gate.
const groups=[['Planejamento','Aguardando projeto','Aguardando planilha','Pronta para licitar'],['Em licitação','ETP','Mapa de risco','Demanda','Anexo','Enviado'],['Aguardando contratação','Aguardando contratação'],['Obras contratadas','A iniciar','Em atividade','Paralisada','Encerrada']];
const people=['Elber Rodrigues','Diego Silva','Tasso Souza','Victor Moura','Ozair Silva','Angelo','Gleymerson Vieira'];
const workDocs=['Projeto','Planilha orçamentária','Cronograma','Memorial descritivo','Contrato','Ordem de serviço','ART/RRT'];
const bmDocs=['Boletim de medição','Relatório fotográfico','Atesto da fiscalização'];
let records=[], view=-1, selected=null, tab=0, db, busy=false, revision=0, ready=false, localGeneration=0, syncError='', syncStarting=false;
const esc=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=n=>Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const now=new Date();
$('month').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).format(now);
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const dateBR=d=>d?d.split('-').reverse().join('/'):'—';
const options=(values,chosen)=>values.map(v=>'<option '+(v===chosen?'selected':'')+'>'+esc(v)+'</option>').join('');
const nextStage={
 'Aguardando projeto':'Aguardando planilha','Aguardando planilha':'Pronta para licitar',
 'Pronta para licitar':'ETP','ETP':'Mapa de risco','Mapa de risco':'Demanda',
 'Demanda':'Anexo','Anexo':'Enviado','Enviado':'Aguardando contratação',
 'Aguardando contratação':'A iniciar','A iniciar':'Em atividade'
};
const groupOf=s=>groups.findIndex(g=>g.slice(1).includes(s));
const due=w=>w.stage==='Em atividade'&&(!w.start||w.start.slice(0,7)<=$('month').value)&&(!w.end||w.end.slice(0,7)>=$('month').value);
const hasMonth=w=>w.bms.some(b=>b.month===$('month').value);
const measured=w=>w.bms.reduce((sum,b)=>sum+Math.round(BMModel.measuredValue(w,b)*100),0)/100;
const percent=w=>BMModel.contractValue(w)?100*measured(w)/BMModel.contractValue(w):0;
function days(w,reference=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())){
 return w.end?Math.round((Date.parse(w.end)-Date.parse(reference))/86400000):Infinity;
}
function contractAlert(w,reference){
 if(groupOf(w.stage)!==3||w.stage==='Encerrada')return '';
 const remaining=days(w,reference);
 if(!Number.isFinite(remaining)||remaining>30)return '';
 if(remaining<0)return 'Contrato vencido em '+dateBR(w.end)+' · há '+Math.abs(remaining)+' dia(s)';
 if(remaining===0)return 'O contrato vence hoje ('+dateBR(w.end)+')';
 return 'O contrato está vencendo · faltam '+remaining+' '+(remaining===1?'dia':'dias')+' para '+dateBR(w.end);
}
const summary=w=>[contractAlert(w),due(w)&&!hasMonth(w)?'BM do mês pendente':''].filter(Boolean).join(' · ');

async function apiCall(path,options={}){
 let response;
 try{response=await fetch(path,{...options,headers:{'Content-Type':'application/json',...options.headers},cache:'no-store'})}
 catch{throw Error('Sem conexão. Reconecte à internet e tente novamente.')}
 let data;
 try{data=await response.json()}catch{throw Error('Sua sessão expirou. Abra o painel novamente e entre na sua conta.')}
 if(!response.ok){
  if(response.status===409&&Array.isArray(data.records)){
   records=data.records;revision=data.revision;render();
  }
  throw Error(data.error||'Falha ao acessar os dados online.');
 }
 return data;
}
const uploaded=new Map();
async function uploadData(data){
 if(/^\/api\/files\/[a-f0-9]{64}$/.test(data))return data;
 if(!data.startsWith('data:'))throw Error('Arquivo inválido.');
 if(uploaded.has(data))return uploaded.get(data);
 const blob=await (await fetch(data)).blob();
 if(blob.size>25*1024*1024)throw Error('Cada arquivo pode ter até 25 MB.');
 const bytes=await blob.arrayBuffer();
 const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
 const url='/api/files/'+hash;
 const response=await fetch(url,{method:'PUT',headers:{'Content-Type':blob.type||'application/octet-stream'},body:blob});
 if(!response.ok)throw Error('Falha ao enviar um arquivo. Tente novamente.');
 uploaded.set(data,url);
 return url;
}
async function uploadAttachments(list){
 for(const work of list){
  for(const obj of [work,...work.bms]){
   for(const file of Object.values(obj.docs))file.data=await uploadData(file.data);
  }
  for(const photo of work.photos)photo.data=await uploadData(photo.data);
 }
}
async function change(mutator){
 if(busy||!ready)return false;
 busy=true;
 try{
  const before=structuredClone(records),next=structuredClone(records);mutator(next);
  for(const work of next){BMModel.syncPrevious(work);BMModel.validateWork(work)}
  for(const work of next){for(const obj of [work,...work.bms])for(const f of Object.values(obj.docs))f.data=await SyncStore.stage(f.data);for(const p of work.photos)p.data=await SyncStore.stage(p.data)}
  await SyncStore.enqueue(before,next,localGeneration);
  await loadLocal(true);
  $('notice').textContent='Salvo neste aparelho. A fila será enviada automaticamente ao reconectar.';
  setTimeout(()=>syncNow(),0);return true;
 }catch(error){alert('Não foi possível salvar: '+error.message);return false}
 finally{busy=false}
}
const localUrls=new Map();
async function loadLocal(force=false){
 const state=await SyncStore.read();
 if(force||!busy&&!$('modal').open){records=state.records;revision=state.revision;localGeneration=state.generation;render()}
 const urls=new Set(JSON.stringify(state.records).match(/\/api\/files\/[a-f0-9]{64}/g)||[]);
 for(const url of urls)if(!localUrls.has(url)){const f=await SyncStore.file(url);if(f)localUrls.set(url,URL.createObjectURL(f.blob))}
 renderQueue(state);return state;
}
function renderQueue(state){
 const queue=state.queue,head=queue[0],p=state.progress,active=syncStarting||p?.active&&Date.now()-p.updatedAt<150000;
 const names=op=>op.changes.map(c=>c.after?.name||c.before?.name||c.id).join(', ');
 const phase=p?.active?p.phase:'Iniciando sincronização…';
 $('sync').disabled=!!active;$('sync').textContent=active?'Sincronizando…':'Atualizar dados';
 $('syncStatus').textContent=active?phase:queue.length?(navigator.onLine?'Envio pendente':'Sem conexão')+' · '+queue.length+' operação(ões) salva(s) no aparelho':syncError?'Sem acesso ao servidor · cópia local':navigator.onLine?'Dados sincronizados':'Modo offline · dados neste aparelho';
 const progress=active?'<div class="sync-live" role="status" aria-live="polite"><span class="sync-spinner" aria-hidden="true"></span><strong>'+esc(phase)+'</strong><p>Não precisa clicar novamente. Aguarde a confirmação do servidor.</p>'+(p?.total?'<progress max="'+p.total+'" value="'+p.completed+'" aria-label="Pendências confirmadas"></progress><small>'+p.completed+' de '+p.total+' pendência(s) confirmada(s)</small>':'')+'</div>':'';
 const success=!active&&!queue.length&&p?.completed>0&&!p.failed?'<div class="sync-success" role="status"><strong>Envio concluído</strong><p>'+p.completed+' pendência(s) confirmada(s) pelo servidor. Os dados já estão disponíveis nos outros dispositivos.</p></div>':'';
 $('syncQueue').innerHTML=progress+success+(queue.length?'<div class="offline-queue"><strong>Fila de Sincronização · '+queue.length+'</strong><p>As alterações só aparecem em outros dispositivos após confirmação do servidor.</p><ol>'+queue.map(op=>'<li>'+esc(new Date(op.createdAt).toLocaleString('pt-BR'))+' · '+esc(names(op))+' · '+(op.status==='conflict'?'Conflito':op.status==='rejected'?'Revisar operação':'Pendente')+'</li>').join('')+'</ol>'+(!active&&head.error?'<p role="alert">'+esc(head.error)+'</p>':'')+(head.status==='conflict'?'<p>A obra inteira está em conflito. Compare as duas versões antes de decidir.</p><button id="reviewConflict">Comparar versões</button>':'<button id="retryQueue" '+(active?'disabled':'')+'>'+(active?'Enviando…':'Enviar pendências agora')+'</button>')+'</div>':'');
 if($('retryQueue'))$('retryQueue').onclick=()=>syncNow(true);
 if($('reviewConflict'))$('reviewConflict').onclick=()=>reviewConflict(head);
}
function conflictRows(local,remote){
 const labels={name:'Obra / objeto',stage:'Etapa',person:'Responsável',location:'Localidade',etp:'Número do ETP',process:'Processo administrativo',contract:'Contrato',value:'Valor (R$)',start:'Início',end:'Data final',docs:'Documentos',waived:'Não se aplica',bms:'Medições',photos:'Fotos',history:'Histórico',date:'Data',caption:'Legenda',bm:'BM vinculado',number:'Número',month:'Competência',budget:'Orçamento',services:'Serviços',item:'Item',base:'Base',code:'Código',description:'Descrição',unit:'Unidade',unitPrice:'Preço unitário',quantity:'Quantidade',lines:'Quantitativos medidos',memory:'Memória de cálculo',amendments:'Aditivos',amount:'Valor do aditivo',reference:'Termo',type:'Tipo',newEnd:'Novo prazo',data:'Arquivo',fileName:'Nome do arquivo',openingQuantity:'Quantidade anterior',allocationVersion:'Regra de excedentes',id:'Identificador'};
 function flatten(value,path='',out={}){
  if(Array.isArray(value)){if(!value.length)out[path]='Nenhum';value.forEach((v,i)=>flatten(v,path+' / '+(v?.number?'BM '+v.number:v?.item?'Item '+v.item:v?.caption||v?.name||String(i+1)),out))}
  else if(value&&typeof value==='object'){if(!Object.keys(value).length)out[path]='Nenhum';for(const [k,v]of Object.entries(value))if(k!=='id')flatten(v,path?(path+' / '+(labels[k]||k)):(labels[k]||k),out)}
  else out[path]=value===null?'Registro excluído':value===undefined||value===''?'Não informado':String(value);
  return out;
 }
 const a=flatten(local),b=flatten(remote),rows=[];
 const format=v=>/^\/api\/files\/[a-f0-9]{64}$/.test(v||'')?'<a href="'+esc(localUrls.get(v)||v)+'" target="_blank" rel="noopener">Abrir arquivo desta versão</a>':esc(v??'Não informado');
 for(const key of new Set([...Object.keys(a),...Object.keys(b)]))if(a[key]!==b[key])rows.push('<tr><th scope="row">'+esc(key||'Registro')+'</th><td>'+format(a[key])+'</td><td>'+format(b[key])+'</td></tr>');
 return '<div class="service-table-wrap"><table class="service-table"><thead><tr><th>Informação diferente</th><th>Neste aparelho</th><th>No servidor</th></tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
}
function reviewConflict(op){
 const dialog=document.createElement('dialog');dialog.className='sync-conflict';
 dialog.innerHTML='<h2>Resolver conflito</h2><p>Compare as informações diferentes. Escolher a versão deste aparelho substituirá os dados das obras desta operação no servidor. Operações seguintes serão verificadas separadamente.</p>'+op.changes.map(c=>'<h3>'+esc(c.after?.name||c.before?.name)+'</h3>'+conflictRows(c.after,op.remote.records.find(w=>w.id===c.id)||null)).join('')+'<div class="actions"><button data-choice="server">Usar versão do servidor</button><button data-choice="local">Usar versão deste aparelho</button><button data-cancel>Decidir depois</button></div>';
 document.body.append(dialog);dialog.showModal();dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();
 for(const button of dialog.querySelectorAll('[data-choice]'))button.onclick=async()=>{try{button.disabled=true;await SyncStore.resolve(op.seq,button.dataset.choice);dialog.close();if($('modal').open)$('modal').close();await loadLocal(true);await syncNow()}catch(e){alert(e.message)}finally{button.disabled=false}};
}

async function syncNow(retry=false){
 if(busy||!ready||syncStarting)return;
 syncStarting=true;
 try{await loadLocal();
  const result=retry?await SyncStore.retry():await SyncStore.flush();
  if(!result?.busy&&!result?.offline){syncError='';const local=await loadLocal();if(!local.queue.length)$('notice').textContent='Todos os envios foram confirmados pelo servidor.';}
 }catch(error){syncError=error.message;$('notice').textContent='Pendências preservadas no aparelho: '+error.message}
 finally{syncStarting=false;await loadLocal()}
}
async function refresh(){await syncNow()}

function render(){
 const labels=['Visão geral',...groups.map(g=>g[0]),'Pendências'];
 $('nav').innerHTML=labels.map((l,i)=>'<button class="'+(view===i-1?'active':'')+'" data-view="'+(i-1)+'">'+l+'</button>').join('');
 $('title').textContent=labels[view+1];
 const expiring=records.filter(w=>contractAlert(w)).sort((a,b)=>a.end.localeCompare(b.end));
 $('deadlineAlerts').innerHTML=expiring.length?'<div class="deadline-banner" role="status"><strong>Vencimento dos contratos · '+expiring.length+'</strong>'+expiring.map(w=>'<button class="deadline-link" data-open="'+w.id+'">'+esc(w.name)+' · '+esc(contractAlert(w))+'</button>').join('')+'</div>':'';

 const stats=[['Em planejamento',0,w=>groupOf(w.stage)===0],['Em licitação',1,w=>groupOf(w.stage)===1],['Aguardando contratação',2,w=>groupOf(w.stage)===2],['A iniciar',3,w=>w.stage==='A iniciar'],['Em atividade',3,w=>w.stage==='Em atividade'],['Encerradas',3,w=>w.stage==='Encerrada'],['BM do mês pendente',4,w=>due(w)&&!hasMonth(w)]];
 $('stats').innerHTML=stats.map(([label,i,test])=>'<button class="stat" data-view="'+i+'">'+label+'<strong>'+records.filter(test).length+'</strong></button>').join('');
 const person=$('person'),chosen=person.value;
 person.innerHTML='<option value="">Todos os responsáveis</option>'+options([...new Set([...people,...records.map(w=>w.person).filter(Boolean)])],chosen);
 const q=$('search').value.toLocaleLowerCase('pt-BR');
 const list=records.filter(w=>[w.name,w.contract,w.process,w.etp].join(' ').toLocaleLowerCase('pt-BR').includes(q)&&(!$('person').value||w.person===$('person').value));
 const columns=view===-1?groups.map(g=>[g[0],g.slice(1)]):view===4?[['BM do mês pendente',[]],['Prazos próximos ou vencidos',[]],['BM com documentos pendentes',[]],['Documentos da obra pendentes',[]]]:groups[view].slice(1).map(s=>[s,[s]]);
 $('board').innerHTML='<div class="kanban">'+columns.map(([label,stages],i)=>{
  const items=list.filter(w=>view!==4?stages.includes(w.stage):i===0?due(w)&&!hasMonth(w):i===1?!!contractAlert(w):i===2?w.bms.some(b=>b.month===$('month').value&&pending(b,bmDocs)>0):pending(w,workDocs)>0);
  return '<section class="column"><h2>'+label+' · '+items.length+'</h2>'+(items.map(w=>'<button class="card" data-open="'+w.id+'"><span class="pill">'+esc(w.stage)+'</span><strong>'+esc(w.name)+'</strong><small>'+esc(w.person||'Atribuir responsável')+'</small>'+(w.contract?'<small>Contrato '+esc(w.contract)+'</small>':'')+(w.value?'<small>'+brl(BMModel.contractValue(w))+' · '+percent(w).toFixed(1)+'% medido · '+BMModel.financialProgress(w).remainingPercentage.toLocaleString('pt-BR',{maximumFractionDigits:1})+'% restante</small>':'')+(summary(w)?'<span class="pill warn">'+esc(summary(w))+'</span>':'')+'</button>').join('')||'<div class="empty">Nenhuma obra nesta etapa</div>')+'</section>'
 }).join('')+'</div>';
}
const current=()=>records.find(w=>w.id===selected);
const pending=(obj,labels)=>labels.filter(l=>!obj.docs[l]&&!obj.waived?.includes(l)&&!(l==='Boletim de medição'&&BMModel.hasLines(obj))).length;
function download(data,name){
 data=localUrls.get(data)||data;
 const a=document.createElement('a'); a.href=data;a.download=name;a.click();
}
function readFile(file){
 return new Promise((resolve,reject)=>{
  const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.readAsDataURL(file);
 });
}
function field(label,name,val='',type='text',extra=''){
 return '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(val)+'" '+extra+'></label>';
}
function edit(w={}, target){
 $('modal').classList.remove('work-fullscreen');
 const stage=target||w.stage||groups[view]?.[1]||groups[0][1];
 $('content').innerHTML='<div class="line"><h2>'+ (w.id?'Editar cadastro':'Cadastrar obra')+'</h2><button data-close>Fechar</button></div><form id="edit"><div class="fields">'+field('Nome da obra ou objeto','name',w.name,'text','required maxlength="200"')+'<label>Etapa<select name="stage">'+groups.map(g=>'<optgroup label="'+g[0]+'">'+options(g.slice(1),stage)+'</optgroup>').join('')+'</select></label>'+field('Responsável','person',w.person,'text','list="team"')+'<datalist id="team">'+options(people)+'</datalist>'+field('Localidade','location',w.location)+field('Número do ETP','etp',w.etp)+field('Processo administrativo','process',w.process)+field('Número do contrato','contract',w.contract)+field('Valor global (R$)','value',w.value,'number','min="0" step="0.01"')+field('Data de início','start',w.start,'date')+field('Data final vigente do contrato (após aditivos)','end',w.end,'date')+'</div><div class="actions"><button class="primary">Salvar cadastro</button></div></form>';
 if(!$('modal').open)$('modal').showModal();
 const form=$('edit');
 if((w.amendments||[]).some(hasTerm))form.elements.end.readOnly=true;
 function sync(){
  const s=form.elements.stage.value,g=groupOf(s),early=g===1&&['ETP','Mapa de risco'].includes(s);
  for(const [name,show,required] of [['etp',g>=1,g===1],['process',g>=1&&!early,(g===1&&!early)||g===2],['contract',g===3,g===3],['value',g===3,false],['start',g===3,false],['end',g===3,false]]){
   const input=form.elements[name];input.parentElement.hidden=!show;input.disabled=!show;input.required=required;
  }
 }
 form.elements.stage.onchange=sync;sync();
 form.onsubmit=async e=>{
  e.preventDefault();const fields=Object.fromEntries(new FormData(form));
  fields.name=fields.name.trim();fields.person=fields.person.trim();
  if(!fields.name||['etp','process','contract'].some(k=>form.elements[k].required&&!fields[k]?.trim()))return alert('Preencha os campos obrigatórios.');
  if(fields.start&&fields.end&&fields.end<fields.start)return alert('O prazo final deve ser igual ou posterior ao início.');
  if('value' in fields)fields.value=Number(fields.value);
  const id=w.id||crypto.randomUUID();
  if(await change(next=>{
   const prior=next.find(x=>x.id===id);
   if(w.id&&!prior)throw Error('Esta obra foi removida. Atualize o painel antes de continuar.');
   const entry={docs:{},waived:[],bms:[],photos:[],history:[],...prior,...fields,id};
   if((prior?.amendments||[]).some(hasTerm))entry.end=prior.end;
   if(prior?.stage!==entry.stage)entry.history.push({stage:entry.stage,date:today});
   if(prior)next[next.indexOf(prior)]=entry;else next.push(entry);
  })){selected=id;tab=0;detail()}
 };
}
function docsUI(obj,labels,bmId=''){
 return labels.map((label,i)=>{
  const f=obj.docs[label],skip=obj.waived?.includes(label);
  if(label==='Boletim de medição'&&BMModel.hasLines(obj)&&!f)return '<div class="item line"><span>Boletim de medição <span class="pill">Gerado pelo sistema</span></span><button data-bmexport="'+bmId+'">Baixar Excel (BM + memória)</button></div>';
  return '<div class="item line"><span>'+label+' <span class="pill '+(!f&&!skip?'warn':'')+'">'+(f?'Anexado':skip?'Não se aplica':'Pendente')+'</span></span><div class="actions">'+(f?'<button data-file="'+i+'" data-bm="'+bmId+'">Baixar '+esc(f.name)+'</button><button data-dropfile="'+i+'" data-bm="'+bmId+'">Remover</button>':'<label><input type="file" data-doc="'+i+'" data-bm="'+bmId+'"></label><button data-waive="'+i+'" data-bm="'+bmId+'">'+(skip?'Marcar como obrigatório':'Não se aplica')+'</button>')+'</div></div>'
 }).join('');
}
function detail(){
 $('bmform')?.saveDraft?.();
 const w=current();if(!w)return;
 $('modal').classList.add('work-fullscreen');
 const panels=['Resumo','Documentos','Medições (BM)','Fotos e relatório','Aditivos'];
 let body='';
 if(tab===0)body=BMEditor.progressNotice(w)+BMEditor.excessNotice(w)+'<p><span class="pill">'+esc(w.stage)+'</span> '+esc(w.location||'')+'</p><p><b>Responsável</b> · '+esc(w.person||'Pendente')+'</p><p><b>ETP</b> · '+esc(w.etp||'—')+' &nbsp; <b>Processo</b> · '+esc(w.process||'—')+' &nbsp; <b>Contrato</b> · '+esc(w.contract||'—')+'</p><p><b>Início e prazo vigente</b> · '+dateBR(w.start)+' a '+dateBR(w.end)+'</p>'+(contractAlert(w)?'<p class="deadline-banner" role="status">'+esc(contractAlert(w))+'</p>':'') +'<p>'+esc(amendmentSummary(w))+'</p><button data-tab="4">Consultar e registrar aditivos</button><p><b>Valor global</b> · '+brl(BMModel.contractValue(w))+' &nbsp; <b>Medido acumulado</b> · '+brl(measured(w))+' &nbsp; <b>Saldo</b> · '+brl(BMModel.contractValue(w)-measured(w))+'</p><progress max="100" value="'+percent(w)+'" aria-label="Avanço financeiro"></progress><p>'+percent(w).toFixed(1)+'% de avanço financeiro medido</p><p>'+esc(w.notes||'')+'</p><div class="actions"><button data-edit>Editar cadastro e etapa</button>'+ (nextStage[w.stage]?'<button class="primary" data-advance>Avançar para '+esc(nextStage[w.stage])+'</button>':'')+'<button data-delete>Excluir obra</button></div><h3>Histórico de etapas</h3>'+w.history.map(h=>'<small>'+dateBR(h.date)+' · '+esc(h.stage)+'</small>').reverse().join('');
 if(tab===1)body='<p>'+pending(w,workDocs)+' documentos pendentes no checklist da obra</p>'+docsUI(w,workDocs);
 if(tab===2)body=BMEditor.panel(w);
 if(tab===3)body='<form id="photoform"><div class="fields">'+field('Data da foto','date',today,'date','required')+'<label>Selecionar fotos<input type="file" name="photo" multiple accept="image/jpeg,image/png,image/webp,image/gif"></label><div class="camera-action"><button type="button" id="takePhoto">Tirar foto</button><input type="file" name="camera" accept="image/jpeg,image/png,image/webp" capture="environment" hidden><small>Abra a câmera do celular e confirme a foto para adicionar à seleção.</small></div><label>Vincular ao BM<select name="bm"><option value="">Registro geral da obra</option>'+w.bms.map(b=>'<option value="'+b.id+'">BM '+esc(b.number)+' · '+esc(b.month)+'</option>').join('')+'</select></label></div><p id="photoCaptions"></p><div class="actions"><button class="primary">Adicionar fotos</button></div></form><div class="actions"><label>Fotos do relatório <select id="reportFilter"><option value="">Todas</option>'+w.bms.map(b=>'<option value="'+b.id+'">BM '+esc(b.number)+'</option>').join('')+'</select></label><button data-print>Imprimir / salvar PDF</button></div><div class="photos">'+w.photos.map(p=>'<figure class="item" data-photofigure="'+p.id+'"><img src="'+esc(localUrls.get(p.data)||p.data)+'" alt="'+esc(p.caption)+'"><figcaption>'+esc(p.caption)+'<small>'+dateBR(p.date)+(p.bm?' · BM '+esc(w.bms.find(b=>b.id===p.bm)?.number):'')+'</small><button data-photoedit="'+p.id+'">Editar legenda</button><button data-photodel="'+p.id+'">Remover foto</button></figcaption></figure>').join('')+'</div>';
 if(tab===4)body=amendmentPanel(w);
 $('content').innerHTML='<div class="line"><h2>'+esc(w.name)+'</h2><button data-close>Fechar</button></div><div class="tabs">'+panels.map((p,i)=>'<button class="'+(tab===i?'active':'')+'" data-tab="'+i+'">'+p+'</button>').join('')+'</div>'+body;
 if(!$('modal').open)$('modal').showModal();
 if($('amendmentform'))bindAmendments(w);
 if(tab===2)BMEditor.bind(w);
 if($('photoform'))bindPhotos($('photoform'));
}
const hasTerm=a=>a.type==='Prazo'||a.type==='Prazo e quantidade';
const hasQuantity=a=>a.type==='Quantidade'||a.type==='Prazo e quantidade';
const amendmentList=w=>(w.amendments||[]).slice().sort((a,b)=>a.date.localeCompare(b.date));
function amendmentPercentage(w,amount){
 const value=Number(w.value);
 if(!Number.isFinite(value)||value<=0)return 'Informe o valor global do objeto para calcular o percentual';
 if(!Number.isFinite(amount))return 'Valor do aditivo não informado';
 return (amount/value*100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% do valor do objeto';
}
function amendmentSummary(w){
 const list=w.amendments||[],term=list.filter(hasTerm).length,quantity=list.filter(hasQuantity).length;
 const amount=list.filter(hasQuantity).reduce((total,a)=>total+(Number.isFinite(a.amount)?Math.round(a.amount*100):0),0)/100;
 const extra=term&&w.amendmentBaseEnd?Math.round((Date.parse(w.end)-Date.parse(w.amendmentBaseEnd))/86400000):0;
 return list.length+' aditivo(s) registrado(s) · '+term+' de prazo · '+quantity+' de quantidade'+(quantity?' · valor acumulado informado: '+brl(amount)+' · '+amendmentPercentage(w,amount):'')+(term?' · variação acumulada do prazo: '+extra+' dia(s)':'');
}
function applyAmendments(w){
 const terms=amendmentList(w).filter(hasTerm);
 if(terms.length){
  if(!w.amendmentBaseEnd)throw Error('Informe a data final anterior ao primeiro aditivo.');
  if(terms.some(a=>w.start&&a.newEnd<w.start))throw Error('A data final do aditivo deve ser igual ou posterior ao início do contrato.');
  w.end=terms.at(-1).newEnd;
 }else if(w.amendmentBaseEnd){w.end=w.amendmentBaseEnd;delete w.amendmentBaseEnd}
}
function amendmentPanel(w){
 const list=amendmentList(w),legacy=w.termAmendment==='Sim'||w.quantityAmendment==='Sim';
 return '<p>'+esc(amendmentSummary(w))+'</p>'+
  (legacy?'<p>O cadastro anterior informava aditivo '+esc([w.termAmendment==='Sim'?'de prazo':'',w.quantityAmendment==='Sim'?'de quantidade':''].filter(Boolean).join(' e '))+'. Registre os termos abaixo com as respectivas datas para incluí-los no histórico.</p>':'')+
  '<form id="amendmentform"><h3>Registrar aditivo</h3><div class="fields">'+
  field('Data de realização do aditivo','date',today,'date','required')+
  '<label>Tipo de aditivo<select name="type">'+options(['Prazo','Quantidade','Prazo e quantidade'],'Prazo')+'</select></label>'+
  field('Número do termo (opcional)','reference','','text','maxlength="100"')+
  field('Data final anterior ao primeiro aditivo','baseEnd',w.amendmentBaseEnd||w.end,'date')+
  field('Nova data final do contrato','newEnd','','date')+
  field('Valor do aditivo (R$)','amount','','number','step="0.01"')+
  '</div><div class="actions"><button class="primary">Salvar aditivo</button><button type="button" data-amendcancel hidden>Cancelar edição</button></div></form>'+
  '<h3>Histórico de aditivos</h3>'+
  (list.length?list.slice().reverse().map(a=>'<article class="item"><div class="line"><strong>'+esc(dateBR(a.date))+' · '+esc(a.type)+(a.reference?' · Termo '+esc(a.reference):'')+'</strong><div class="actions"><button data-amendedit="'+a.id+'">Editar</button><button data-amenddel="'+a.id+'">Excluir</button></div></div>'+
  (hasTerm(a)?'<p>Nova data final · '+esc(dateBR(a.newEnd))+'</p>':'')+
  (hasQuantity(a)?'<p>'+(Number.isFinite(a.amount)?'Valor do aditivo · '+brl(a.amount)+' · '+esc(amendmentPercentage(w,a.amount)):esc(a.description||'Valor não informado'))+'</p>':'')+'</article>').join(''):'<p>Nenhum aditivo registrado com data.</p>');
}
function bindAmendments(w,editing){
 const form=$('amendmentform');
 if(editing){
  for(const key of ['date','type','reference','newEnd','amount'])form.elements[key].value=editing[key]??'';
  form.querySelector('h3').textContent='Editar aditivo';
  form.querySelector('[data-amendcancel]').hidden=false;
 }
 function sync(){
  const type=form.elements.type.value,term=hasTerm({type}),quantity=hasQuantity({type});
  for(const [key,show] of [['newEnd',term],['amount',quantity],['baseEnd',term&&!w.amendmentBaseEnd]]){
   const input=form.elements[key];input.parentElement.hidden=!show;input.disabled=!show;input.required=show;
  }
 }
 form.elements.type.onchange=sync;sync();
 form.onsubmit=async e=>{
  e.preventDefault();
  const fields=Object.fromEntries(new FormData(form));
  fields.reference=fields.reference.trim();
  const entry={...editing,id:editing?.id||crypto.randomUUID(),date:fields.date,type:fields.type,reference:fields.reference,newEnd:fields.newEnd||''};
  if(hasQuantity(entry))entry.amount=Number(fields.amount);else delete entry.amount;
  if(hasQuantity(entry)&&(!fields.amount?.trim()||!Number.isFinite(entry.amount)))return alert('Informe o valor do aditivo.');
  await update(work=>{
   work.amendments??=[];
   if(hasTerm(entry)&&!work.amendmentBaseEnd)work.amendmentBaseEnd=fields.baseEnd;
   if(editing){
    const index=work.amendments.findIndex(a=>a.id===editing.id);
    if(index<0)throw Error('Este aditivo foi removido. Atualize o painel.');
    work.amendments[index]=entry;
   }else work.amendments.push(entry);
   applyAmendments(work);
  });
 };
}
function bindPhotos(form){
 const picker=form.elements.photo,camera=form.elements.camera;let chosen=[];
 function append(files){
  const captions=chosen.map((_,i)=>form.elements['caption'+i]?.value||'');
  chosen.push(...files);
  $('photoCaptions').innerHTML='<strong>'+chosen.length+' foto(s) selecionada(s)</strong>'+chosen.map((f,i)=>field('Legenda · '+esc(f.name),'caption'+i,captions[i]||'','text','required maxlength="300"')).join('');
 }
 picker.onchange=()=>{append([...picker.files]);picker.value=''};
 camera.onchange=()=>{append([...camera.files]);camera.value=''};
 $('takePhoto').onclick=()=>camera.click();
 form.onsubmit=async e=>{
  e.preventDefault();
  const data=new FormData(form),files=chosen.slice(),id=selected,button=form.querySelector('button.primary');
  if(button.disabled)return;if(!files.length)return alert('Tire uma foto ou selecione imagens antes de adicionar.');
  if(files.some(file=>!/^image\/(jpeg|png|webp|gif)$/.test(file.type)))return alert('Selecione imagens JPG, PNG, WEBP ou GIF. Para fotos HEIC, use o formato mais compatível (JPEG) na câmera.');
  if(files.some(file=>file.size>25*1024*1024))return alert('Cada foto pode ter até 25 MB.');
  const captions=files.map((_,i)=>(data.get('caption'+i)||'').trim());
  if(captions.some(caption=>!caption))return alert('Informe a legenda de cada foto.');
  button.disabled=picker.disabled=camera.disabled=$('takePhoto').disabled=true;button.textContent='Salvando no aparelho…';
  try{
   const photos=await Promise.all(files.map(async(file,i)=>({id:crypto.randomUUID(),date:data.get('date'),caption:captions[i],bm:data.get('bm'),data:await readFile(file)})));
   const saved=await change(all=>{const work=all.find(item=>item.id===id);if(!work||photos[0].bm&&!work.bms.some(b=>b.id===photos[0].bm))throw Error('A obra ou o BM foi removido.');work.photos.push(...photos)});
   if(saved&&selected===id&&tab===3&&$('modal').open)detail();
  }catch(err){alert('Falha ao ler as fotos: '+err.message)}
  finally{button.disabled=picker.disabled=camera.disabled=false;if($('takePhoto'))$('takePhoto').disabled=false;button.textContent='Adicionar fotos'}
 };
}

async function update(fn,expanded,onSaved){
 const id=selected;
 if(await change(all=>{const work=all.find(w=>w.id===id);if(!work)throw Error('Esta obra foi removida em outro dispositivo.');fn(work)})){if(onSaved){onSaved();if($('bmform'))$('bmform').saveDraft=null}detail();if(expanded){const el=document.querySelector('[data-detail="'+expanded+'"]');if(el)el.open=true}}
}
function bindBM(w,editing,onSaved){
 const form=$('bmform');
 if(editing){
  for(const k of ['number','month','value'])form.elements[k].value=editing[k];
  form.querySelector('button').textContent='Salvar BM';
  form.scrollIntoView({block:'nearest'});
 }
 form.onsubmit=async e=>{
  e.preventDefault();const data=Object.fromEntries(new FormData(form));data.number=data.number.trim();data.value=Number(data.value);
  if(!data.number)return alert('Informe o número do BM.');
  if(w.bms.some(b=>b.number.toLowerCase()===data.number.toLowerCase()&&b.id!==editing?.id))return alert('Já existe um BM com este número nesta obra.');
  form.saveDraft?.();
  if(!confirmBMAction('save',w,data))return;
  await update(x=>editing?Object.assign(x.bms.find(b=>b.id===editing.id),data):x.bms.push({...data,id:crypto.randomUUID(),docs:{},waived:[]}),editing?.id,onSaved);
 };
}
const docTarget=(w,id)=>id?w.bms.find(b=>b.id===id):w;
const docLabel=(id,index)=>(id?bmDocs:workDocs)[index];
$('content').onchange=async e=>{
 const el=e.target;if(!('doc' in el.dataset)||!el.files.length)return;
 const file=el.files[0],{bm,doc}=el.dataset,label=docLabel(bm,doc);
 try{const data=await readFile(file);await update(w=>{const target=docTarget(w,bm);target.docs[label]={name:file.name,data};target.waived=(target.waived||[]).filter(l=>l!==label)},bm)}catch(err){alert(err.message)}
};
$('content').onclick=async e=>{
 const btn=e.target.closest('button');if(!btn)return;
 const d=btn.dataset,w=current();
 if('close'in d){$('bmform')?.saveDraft?.();return $('modal').close();}
 if('printworks'in d){
  $('report').innerHTML=$('worksReport').outerHTML;
  window.print();return;
 }
 if('tab'in d){tab=Number(d.tab);return detail()}
 if('edit'in d)return edit(w);
 if('advance'in d)return edit(w,nextStage[w.stage]);
 if('amendcancel'in d)return detail();
 if('amendedit'in d)return bindAmendments(w,w.amendments.find(a=>a.id===d.amendedit));
 if('amenddel'in d&&confirm('Excluir este aditivo? A data final será recalculada com os aditivos restantes.'))return update(work=>{
  work.amendments=(work.amendments||[]).filter(a=>a.id!==d.amenddel);applyAmendments(work);
 });
 if('delete'in d&&confirm('Excluir esta obra, seus BMs, documentos e fotos?')){if(await change(all=>{const index=all.findIndex(x=>x.id===w.id);if(index<0)throw Error('Esta obra já foi removida.');all.splice(index,1)}))$('modal').close();return}
 if('budgetback'in d)return detail();
 if('budgetimport'in d)return BMEditor.openImport(w);
 if('budgetremove'in d&&confirm('Excluir o orçamento importado para colocar outro? Os BMs existentes serão mantidos por valor, com seus documentos e fotos. Uma cópia do orçamento e das medições por serviço ficará disponível para restauração.'))return update(work=>BMModel.removeBudget(work));
 if('budgetrestore'in d&&confirm('Restaurar o último orçamento retirado e suas medições por serviço?'))return update(work=>BMModel.restoreBudget(work));
 if('budgetedit'in d)return BMEditor.editBudget(w);
 if('bmedit'in d){
  if(!confirmBMAction('edit',w,w.bms.find(b=>b.id===d.bmedit)))return;
  BMEditor.bind(w,w.bms.find(b=>b.id===d.bmedit));
  requestAnimationFrame(()=>{
   $('bm-entry')?.scrollIntoView({block:'start',behavior:'instant'});
   $('bmform')?.elements.number?.focus({preventScroll:true});
  });
  return;
 }
 if('bmdownloadpdf'in d){if(!confirmBMAction('pdf',w,w.bms.find(b=>b.id===d.bmdownloadpdf)))return;btn.disabled=true;try{await BMPdf.download(w,d.bmdownloadpdf)}finally{btn.disabled=false}return}
 if('bmpdf'in d){if(!confirmBMAction('print',w,w.bms.find(b=>b.id===d.bmpdf)))return;return BMReport.print(w,d.bmpdf);}
 if('bmexport'in d){if(!confirmBMAction('excel',w,w.bms.find(b=>b.id===d.bmexport)))return;btn.disabled=true;try{await BMEditor.exportBM(w,d.bmexport)}finally{btn.disabled=false}return}
 if('adjustremove'in d&&confirm('Excluir este ajuste de quantidade e recalcular o contratado vigente dos BMs?'))return update(work=>{
  const service=work.budget.services.find(s=>s.id===d.adjustremove);
  if(!service)throw Error('Serviço não encontrado.');
  service.adjustments=service.adjustments.filter(a=>a.id!==d.adjustid);
  for(const b of work.bms.filter(BMModel.hasLines))for(const line of b.lines)if(line.serviceId===service.id)line.contractQuantity=BMModel.allowance(service,b.month);
 });
 if('bmdel'in d&&confirm('Excluir este BM e seus documentos? As fotos ficarão no registro geral.'))return update(x=>{x.bms=x.bms.filter(b=>b.id!==d.bmdel);for(const p of x.photos)if(p.bm===d.bmdel)p.bm=''});
 if('photocancel'in d)return detail();
 if('photoedit'in d){
  const photo=w.photos.find(p=>p.id===d.photoedit);if(!photo)return;
  const figure=document.querySelector('[data-photofigure="'+photo.id+'"]');
  figure.querySelector('figcaption').innerHTML='<form data-photocaptionform><label>Legenda da foto<textarea name="caption" rows="3" maxlength="2000">'+esc(photo.caption)+'</textarea></label><div class="actions"><button class="primary">Salvar legenda</button><button type="button" data-photocancel>Cancelar</button></div></form>';
  const form=figure.querySelector('form');form.onsubmit=async event=>{event.preventDefault();const caption=form.elements.caption.value.trim();await update(work=>{const current=work.photos.find(p=>p.id===photo.id);if(!current)throw Error('A foto foi removida.');current.caption=caption;})};form.elements.caption.focus();return;
 }
 if('photodel'in d&&confirm('Remover esta foto?'))return update(x=>{x.photos=x.photos.filter(p=>p.id!==d.photodel)});
 if('file'in d){if(d.bm&&docLabel(d.bm,d.file)==='Boletim de medição'&&!confirmBMAction('file',w,w.bms.find(b=>b.id===d.bm)))return;const f=docTarget(w,d.bm).docs[docLabel(d.bm,d.file)];return download(f.data,f.name)}
 if('dropfile'in d&&confirm('Remover este anexo?'))return update(x=>{delete docTarget(x,d.bm).docs[docLabel(d.bm,d.dropfile)]},d.bm);
 if('waive'in d)return update(x=>{const target=docTarget(x,d.bm),label=docLabel(d.bm,d.waive);target.waived??=[];target.waived=target.waived.includes(label)?target.waived.filter(l=>l!==label):[...target.waived,label]},d.bm);
 if('print'in d){
  const filter=$('reportFilter').value,photos=w.photos.filter(p=>!filter||p.bm===filter).sort((a,b)=>a.date.localeCompare(b.date));
  if(!photos.length)return alert('Adicione fotos para gerar o relatório.');
  const bm=w.bms.find(b=>b.id===filter);
  $('report').innerHTML=photoReport(w,photos,bm);
  await Promise.all([...$('report').querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
  const priorTitle=document.title;
  document.title='RF-'+String(w.contract||'SEM-CONTRATO').trim().replace(/[\\/:*?"<>|]+/g,'-');
  const restoreTitle=()=>{document.title=priorTitle};window.addEventListener('afterprint',restoreTitle,{once:true});
  try{window.print()}catch(error){window.removeEventListener('afterprint',restoreTitle);restoreTitle();throw error}
 }
};
const contractOrder=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
function compareContracts(a,b){
 const first=String(a.contract||'').trim(),second=String(b.contract||'').trim();
 if(!first&&second)return 1;
 if(first&&!second)return -1;
 return contractOrder.compare(first,second)||contractOrder.compare(a.name,b.name);
}
function reportDeadlineState(w,reference){
 if(!contractAlert(w,reference))return '';
 return days(w,reference)<0?'expired':'due';
}
function reportOverview(ordered,reference){
 const stages=[
  ['Em atividade',ordered.filter(w=>w.stage==='Em atividade').length,'active'],
  ['A iniciar',ordered.filter(w=>w.stage==='A iniciar').length,'starting'],
  ['Paralisadas',ordered.filter(w=>w.stage==='Paralisada').length,'paused'],
  ['Encerradas',ordered.filter(w=>w.stage==='Encerrada').length,'closed'],
  ['Em planejamento',ordered.filter(w=>groupOf(w.stage)===0).length,'planning'],
  ['Em licitação',ordered.filter(w=>groupOf(w.stage)===1).length,'bidding'],
  ['Aguardando contratação',ordered.filter(w=>groupOf(w.stage)===2).length,'waiting']
 ];
 const attention=ordered.filter(w=>reportDeadlineState(w,reference)).slice().sort((a,b)=>a.end.localeCompare(b.end)||compareContracts(a,b));
 const expired=attention.filter(w=>reportDeadlineState(w,reference)==='expired').length;
 const dueCount=attention.length-expired;
 return '<div class="report-overview"><h3>Resumo por situação</h3><div class="report-metrics">'+stages.map(([label,count,tone])=>'<div class="report-metric report-'+tone+'"><strong>'+count+'</strong><span>'+label+'</span></div>').join('')+'</div></div>'+
  '<section class="report-attention"><h3>Atenção aos prazos</h3><p><b>'+expired+' contrato(s) vencido(s)</b> · <b>'+dueCount+' vencendo em até 30 dias</b></p>'+
  (attention.length?'<ul>'+attention.map(w=>'<li class="report-'+reportDeadlineState(w,reference)+'"><strong>Contrato '+esc(String(w.contract||'').trim()||'não informado')+' · '+esc(w.name)+'</strong><br>'+esc(contractAlert(w,reference))+' · '+esc(w.stage)+'</li>').join('')+'</ul>':'<p>Nenhum contrato vencido ou vencendo nos próximos 30 dias.</p>')+'</section>';
}
function worksReport(list,issuedAt=new Date()){
 const ordered=list.slice().sort(compareContracts);
 const reference=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(issuedAt);
 const issued=issuedAt.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
 const totalValue=ordered.reduce((total,w)=>total+Math.round(BMModel.contractValue(w)*100),0)/100;
 const totalMeasured=ordered.reduce((total,w)=>total+Math.round(measured(w)*100),0)/100;
 const rows=ordered.map(w=>{
  const deadline=reportDeadlineState(w,reference);
  const tone=({'Em atividade':'active','A iniciar':'starting','Paralisada':'paused','Encerrada':'closed'})[w.stage]||'planning';
  const amounts=(w.amendments||[]).filter(hasQuantity).filter(a=>Number.isFinite(a.amount));
  const added=amounts.reduce((total,a)=>total+Math.round(a.amount*100),0)/100;
  const amendmentText=amounts.length?brl(added)+'<small>'+esc(amendmentPercentage(w,added))+'</small>':'—';
  return '<tr class="report-row report-'+(deadline||tone)+'"><td>'+esc(String(w.contract||'').trim()||'Sem contrato')+'</td><td><strong>'+esc(w.name)+'</strong>'+(w.location?'<small>'+esc(w.location)+'</small>':'')+'</td><td>'+esc(w.person||'Não informado')+'</td><td><span class="report-status report-'+tone+'">'+esc(w.stage)+'</span></td><td>'+brl(BMModel.contractValue(w))+'</td><td>'+brl(measured(w))+'</td><td>'+percent(w).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%'+(BMModel.financialProgress(w).remainingPercentage===null?'':'<small>'+BMModel.financialProgress(w).remainingPercentage.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'% restante</small>')+'</td><td>'+amendmentText+'</td><td class="report-deadline '+(deadline?'report-'+deadline:'')+'">'+esc(dateBR(w.end))+(deadline?'<small><strong>'+esc(contractAlert(w,reference))+'</strong></small>':'')+'</td></tr>';
 }).join('');
 return '<section id="worksReport" class="works-report"><div class="works-heading"><p>Prefeitura de São José do Belmonte · Secretaria de Infraestrutura</p><h2>Relatório geral de obras</h2><p>'+ordered.length+' obra(s) cadastrada(s) · Emitido em '+esc(issued)+'</p><p>Ordenação crescente pelo número do contrato · Cadastros sem contrato ao final</p></div>'+reportOverview(ordered,reference)+'<table><thead><tr><th scope="col">Contrato</th><th scope="col">Obra / localidade</th><th scope="col">Responsável</th><th scope="col">Situação</th><th scope="col">Valor global</th><th scope="col">Medido acumulado</th><th scope="col">Avanço financeiro</th><th scope="col">Aditivos de quantidade</th><th scope="col">Data final vigente</th></tr></thead><tbody>'+rows+'</tbody></table><p class="works-totals"><b>Valor global total</b> · '+brl(totalValue)+' &nbsp; <b>Medido acumulado total</b> · '+brl(totalMeasured)+'</p></section>';
}
$('worksReportButton').onclick=async()=>{
 if(busy||!ready)return;
 busy=true;$('worksReportButton').disabled=true;
 try{
  if(!records.length){alert('Cadastre uma obra para gerar o relatório.');return}
  selected=null;
  $('content').innerHTML='<div class="line"><h2>Relatório de todas as obras</h2><div class="header-actions"><button class="primary" data-printworks>Imprimir / salvar PDF</button><button data-close>Fechar</button></div></div><div class="works-preview">'+worksReport(records)+'</div>';
  $('modal').classList.add('works-modal');
  if(!$('modal').open)$('modal').showModal();
 }catch(error){alert('Falha ao gerar o relatório: '+error.message)}
 finally{busy=false;$('worksReportButton').disabled=false}
};
$('modal').addEventListener('close',()=>$('modal').classList.remove('works-modal'));
function photoReport(w,photos,bm){
 const fields=[
  ['Responsável',w.person||'—'],
  ['Data de emissão',dateBR(today)]
 ];
 if(w.contract)fields.push(['Contrato',w.contract]);
 if(bm)fields.push(['Boletim de medição',bm.number+' · '+bm.month]);
 const metadata=fields.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join('');
 const location=w.location?'<div class="rf-location"><dt>Endereço / localidade</dt><dd>'+esc(w.location)+'</dd></div>':'';
 const pageCount=photos.length?1+Math.ceil(Math.max(0,photos.length-4)/6):0;
 const pages=[];
 for(let i=0;i<photos.length;){
  const pageSize=i===0?4:6;
  const cells=photos.slice(i,i+pageSize).map((p,j)=>'<figure><div class="rf-photo-frame"><img class="rf-photo" src="'+esc(localUrls.get(p.data)||p.data)+'" alt=""></div><figcaption><span class="rf-number">Foto '+String(i+j+1).padStart(2,'0')+'</span><p>'+esc(p.caption)+'</p></figcaption></figure>');
  const header=i===0?'<div class="rf-intro"><h1>Relatório fotográfico</h1><p class="rf-object">'+esc(w.name)+'</p><dl class="rf-details">'+metadata+location+'</dl></div>':'';
  pages.push('<section class="rf-page'+(i===0?'':' rf-continuation')+'"><img class="rf-letterhead" src="report-letterhead.png" alt=""><div class="rf-content">'+header+'<div class="rf-grid">'+cells.join('')+'</div></div><p class="rf-pagination">Página '+(pages.length+1)+' de '+pageCount+'</p></section>');
  i+=pageSize;
 }
 return pages.join('');
}

$('add').onclick=()=>{selected=null;edit()};
document.body.addEventListener('click',e=>{
 const el=e.target.closest('[data-view],[data-open]');if(!el)return;
 if(el.dataset.view!==undefined){view=Number(el.dataset.view);render()}
 if(el.dataset.open){selected=el.dataset.open;tab=0;detail()}
});
for(const id of ['search','person','month'])$(id).oninput=render;
$('person').innerHTML='<option value="">Todos os responsáveis</option>'+options(people);
$('backup').onclick=async()=>{
 if(busy||!ready)return;
 busy=true;$('syncStatus').textContent='Preparando backup com os anexos…';
 try{
  const snapshot=structuredClone(records);
  async function inlineFile(data){
   if(data.startsWith('data:'))return data;
   const response=await fetch(localUrls.get(data)||data);
   if(!response.ok)throw Error('Falha ao baixar um anexo. Tente novamente.');
   return readFile(await response.blob());
  }
  for(const work of snapshot){
   for(const obj of [work,...work.bms])for(const file of Object.values(obj.docs))file.data=await inlineFile(file.data);
   for(const photo of work.photos)photo.data=await inlineFile(photo.data);
  }
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,records:snapshot})],{type:'application/json'}));
  download(url,'backup-obras-'+today+'.json');setTimeout(()=>URL.revokeObjectURL(url),1000);
  $('syncStatus').textContent='Backup exportado';
 }catch(error){alert(error.message)}finally{busy=false}
};
const uuid=x=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x);
const safeFile=f=>f&&typeof f.name==='string'&&typeof f.data==='string'&&/^data:[^,]*;base64,[a-z0-9+/=]*$/i.test(f.data);
const validDocs=o=>o.docs&&Object.values(o.docs).every(safeFile)&&Array.isArray(o.waived);
function validBackup(w){
 return w&&uuid(w.id)&&typeof w.name==='string'&&groupOf(w.stage)>=0&&validDocs(w)&&Array.isArray(w.history)&&w.history.every(h=>typeof h.date==='string')&&Array.isArray(w.bms)&&w.bms.every(b=>uuid(b.id)&&typeof b.number==='string'&&typeof b.month==='string'&&Number.isFinite(b.value)&&validDocs(b))&&Array.isArray(w.photos)&&w.photos.every(p=>uuid(p.id)&&typeof p.date==='string'&&typeof p.data==='string'&&/^data:image\/(jpeg|png|webp|gif);base64,[a-z0-9+/=]*$/i.test(p.data));
}
$('restore').onchange=async e=>{
 try{const file=e.target.files[0];if(!file)return;const data=JSON.parse(await file.text());if(data.version!==1||!Array.isArray(data.records)||!data.records.every(validBackup)||new Set(data.records.map(w=>w.id)).size!==data.records.length)throw Error('Formato inválido.');if(confirm('Substituir os registros online pelo backup selecionado? Essa alteração aparecerá em todos os seus dispositivos.'))await change(all=>{all.length=0;for(const entry of data.records)all.push(entry)})}catch(err){alert('Falha ao restaurar: '+err.message)}finally{e.target.value=''}
};
function localRead(key){
 return new Promise((resolve,reject)=>{
  const request=db.transaction('data').objectStore('data').get(key);
  request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
 });
}
function localWrite(key,value){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('data','readwrite');tx.objectStore('data').put(value,key);
  tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);
 });
}
async function initialize(){
 $('add').disabled=$('backup').disabled=$('restore').disabled=true;
 try{
  const cached=await loadLocal(true);ready=true;
  $('add').disabled=$('backup').disabled=$('restore').disabled=$('worksReportButton').disabled=false;
  SyncStore.onChange(()=>loadLocal().catch(()=>{}));
  if(!cached.initialized)$('notice').textContent='Nenhuma cópia das obras foi carregada neste aparelho. Conecte-se para receber os cadastros existentes.';
  // Preserve the original migration of pre-cloud browser records.
  if(navigator.onLine&&db&&!await localRead('cloudMigrated')){
   const local=await localRead('records')||[];
   if(local.length){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(local)));const migrationId=[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');const next=structuredClone(local);await uploadAttachments(next);await apiCall('/api/migrate',{method:'POST',body:JSON.stringify({migrationId,records:next})})}
   await localWrite('cloudMigrated',true);
  }
  await syncNow();
 }catch(error){$('notice').textContent='Não foi possível acessar o armazenamento local: '+error.message+'. Não feche formulários ainda não salvos.'}
}
$('prepareOffline').onclick=async()=>{
 const button=$('prepareOffline');button.disabled=true;
 try{
  if(!navigator.onLine)throw Error('Conecte-se à internet para preparar este aparelho.');
  await SyncStore.flush();const state=await loadLocal(true);
  if(!('serviceWorker'in navigator))throw Error('Este navegador não oferece abertura offline.');
  const registration=await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('O acesso offline não ficou pronto. Reabra e tente novamente.')),30000))]);
  if(!registration.active)throw Error('Reabra o painel e tente novamente.');
  const urls=new Set(JSON.stringify(state.records).match(/\/api\/files\/[a-f0-9]{64}/g)||[]);let i=0;
  for(const url of urls){$('offlineReady').textContent='Preparando anexos '+(++i)+'/'+urls.size;const response=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('Um anexo não pôde ser baixado. Tente novamente.');await SyncStore.cacheFile(url,await response.blob())}
  if(navigator.storage?.persist)await navigator.storage.persist();
  await loadLocal(true);$('offlineReady').textContent='Acesso offline preparado · '+state.records.length+' obra(s), '+urls.size+' anexo(s).';
  alert('Aparelho preparado. Você pode cadastrar obras, medições, documentos e fotos sem internet. A fila será enviada quando houver conexão. Não limpe os dados do navegador antes de confirmar o envio.');
 }catch(e){alert('Preparação incompleta: '+e.message)}finally{button.disabled=false}
};
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').then(()=>SyncStore.registerSync()).catch(e=>{$('offlineReady').textContent='Abertura offline indisponível: '+e.message});
window.addEventListener('online',()=>syncNow());
window.addEventListener('offline',()=>loadLocal());
$('sync').onclick=()=>ready?refresh():initialize();
window.addEventListener('focus',()=>{if(ready&&!$('modal').open)refresh()});
setInterval(()=>{if(ready&&!document.hidden)syncNow()},30000);
let initialized=false;
function start(){
 if(initialized)return;initialized=true;initialize();
}
try{
 const request=indexedDB.open('painel-obras-belmonte',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('data');
 request.onerror=()=>{start()};
 request.onsuccess=()=>{db=request.result;start()};
}catch{start()}

$('modal').addEventListener('close',()=>$('modal').classList.remove('work-fullscreen'));
