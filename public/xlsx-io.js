'use strict';
const XlsxIO=(()=>{
 const decoder=new TextDecoder(),encoder=new TextEncoder();
 const xml=text=>{
  const result=new DOMParser().parseFromString(text,'application/xml');
  if(result.getElementsByTagName('parsererror').length)throw Error('Arquivo Excel com XML inválido.');
  return result;
 };
 const elements=(node,name)=>Array.from(node.getElementsByTagNameNS('*',name));
 const text=node=>node?.textContent||'';
 function column(index){
  let result='';
  for(let n=index+1;n>0;n=Math.floor((n-1)/26))result=String.fromCharCode(65+(n-1)%26)+result;
  return result;
 }
 function index(label){return [...label.toUpperCase()].reduce((sum,c)=>sum*26+c.charCodeAt(0)-64,0)-1}
 async function unpack(buffer){
  const bytes=new Uint8Array(buffer),view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let end=-1;
  for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break}
  if(end<0)throw Error('Selecione uma planilha .xlsx válida.');
  const entries=view.getUint16(end+10,true),start=view.getUint32(end+16,true),files=new Map();
  let cursor=start,total=0;
  for(let i=0;i<entries;i++){
   if(cursor+46>bytes.length||view.getUint32(cursor,true)!==0x02014b50)throw Error('Estrutura Excel inválida.');
   const flags=view.getUint16(cursor+8,true),method=view.getUint16(cursor+10,true),size=view.getUint32(cursor+20,true),expanded=view.getUint32(cursor+24,true);
   const nameSize=view.getUint16(cursor+28,true),extra=view.getUint16(cursor+30,true),comment=view.getUint16(cursor+32,true),offset=view.getUint32(cursor+42,true);
   const name=decoder.decode(bytes.subarray(cursor+46,cursor+46+nameSize));
   total+=expanded;
   if(total>80*1024*1024||expanded>30*1024*1024)throw Error('Planilha muito grande. Salve uma cópia com apenas a aba do orçamento.');
   if(flags&1)throw Error('Remova a senha de criptografia da planilha antes de importar.');
   if(view.getUint32(offset,true)!==0x04034b50)throw Error('Arquivo Excel incompleto.');
   const body=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);
   const packed=bytes.slice(body,body+size);
   let data;
   if(method===0)data=packed;
   else if(method===8)data=new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
   else throw Error('Compressão de Excel não suportada. Salve novamente como .xlsx.');
   if(data.length!==expanded)throw Error('Arquivo Excel incompleto.');
   files.set(name,data);
   cursor+=46+nameSize+extra+comment;
  }
  return files;
 }
 const crcTable=Array.from({length:256},(_,n)=>{
  for(let k=0;k<8;k++)n=n&1?0xedb88320^(n>>>1):n>>>1;
  return n>>>0;
 });
 function crc(bytes){let n=0xffffffff;for(const b of bytes)n=crcTable[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0}
 function pack(files){
  const pieces=[],directory=[];let offset=0;
  for(const [name,data] of files){
   const filename=encoder.encode(name),body=ArrayBuffer.isView(data)?new Uint8Array(data.buffer,data.byteOffset,data.byteLength):encoder.encode(data),checksum=crc(body);
   const local=new Uint8Array(30+filename.length),v=new DataView(local.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
   v.setUint32(14,checksum,true);v.setUint32(18,body.length,true);v.setUint32(22,body.length,true);v.setUint16(26,filename.length,true);local.set(filename,30);
   const central=new Uint8Array(46+filename.length),c=new DataView(central.buffer);
   c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);
   c.setUint32(16,checksum,true);c.setUint32(20,body.length,true);c.setUint32(24,body.length,true);c.setUint16(28,filename.length,true);c.setUint32(42,offset,true);central.set(filename,46);
   pieces.push(local,body);directory.push(central);offset+=local.length+body.length;
  }
  const size=directory.reduce((sum,x)=>sum+x.length,0),end=new Uint8Array(22),view=new DataView(end.buffer);
  view.setUint32(0,0x06054b50,true);view.setUint16(8,files.size,true);view.setUint16(10,files.size,true);view.setUint32(12,size,true);view.setUint32(16,offset,true);
  return new Blob([...pieces,...directory,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
 }
 function resolve(path,target){
  const parts=(target.startsWith('/')?target.slice(1):path.slice(0,path.lastIndexOf('/')+1)+target).split('/'),out=[];
  for(const part of parts){if(part==='..')out.pop();else if(part&&part!=='.')out.push(part)}
  return out.join('/');
 }
 async function read(buffer){
  const files=await unpack(buffer);
  const get=path=>{if(!files.has(path))throw Error('A planilha está incompleta.');return xml(decoder.decode(files.get(path)))};
  const strings=files.has('xl/sharedStrings.xml')?elements(get('xl/sharedStrings.xml'),'si').map(si=>elements(si,'t').map(text).join('')):[];
  const rels=new Map(elements(get('xl/_rels/workbook.xml.rels'),'Relationship').map(r=>[r.getAttribute('Id'),resolve('xl/workbook.xml',r.getAttribute('Target'))]));
  const sheets=elements(get('xl/workbook.xml'),'sheet').map(sheet=>{
   const path=rels.get(sheet.getAttribute('r:id')||sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id'));
   const doc=get(path),rows=[];
   for(const row of elements(doc,'row')){
    const values=[];
    for(const cell of elements(row,'c')){
     const coordinate=cell.getAttribute('r')||'',col=index(coordinate.replace(/[0-9]/g,''));
     if(col<0)continue;
     const type=cell.getAttribute('t'),v=elements(cell,'v')[0],formula=elements(cell,'f')[0];
     let value;
     if(type==='s')value=strings[Number(text(v))]??'';
     else if(type==='inlineStr')value=elements(cell,'t').map(text).join('');
     else if(type==='e')value={error:text(v)};
     else if(!v)value=formula?{error:'Fórmula sem valor salvo'}:'';
     else if(type==='str'||type==='b')value=text(v);
     else value=text(v)===''?'':Number(text(v));
     values[col]=value;
    }
    rows.push({number:Number(row.getAttribute('r')),values});
   }
   return {name:sheet.getAttribute('name'),rows};
  });
  return {sheets};
 }
 const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 function detect(sheet){
  const isDescription=v=>/^(descricao|discriminacao|especificacao)/.test(v);
  const header=sheet.rows.find(r=>r.values.some(v=>isDescription(norm(v)))&&r.values.some(v=>/^(item|codigo|cod)$/.test(norm(v))))||sheet.rows.find(r=>r.values.some(v=>norm(v)==='item')&&r.values.some(v=>/^(und|unid|unidade)/.test(norm(v))));
  const values=header?.values||[],headers=values.map(norm);
  const find=(test,fallback=-1)=>{const n=headers.findIndex(test);return n>=0?n:fallback};
  const map={start:(header?.number||1)+1,item:find(v=>/^(item|itens|numeroitem|nitem)$/.test(v),0),base:find(v=>/^(base|banco|fonte|tabela|referencia|origem|sistema|base.*referencia|tabela.*referencia|banco.*dados)$/.test(v)),code:find(v=>/^(codigo|cod|codigos|codigoservico|codservico)$/.test(v)),description:find(isDescription,3),unit:find(v=>/^(und|unid|unidade)/.test(v),4),unitPrice:find(v=>/unitario|precounit/.test(v),5),quantity:find(v=>/quantitativoprevisto|quantidadecontratada/.test(v)||/^(quantidade|qtd|qtde|quant)$/.test(v),8)};
  // A missing Base header must not silently select the neighboring code column.
  if(map.base<0){
   const samples=sheet.rows.filter(r=>r.number>=map.start).slice(0,100),scores=[];
   for(const r of samples)r.values.forEach((v,c)=>{if(typeof v==='string'&&/^(SINAPI|SEINFRA|SICRO|ORSE|SBC|SEDOP|SETOP|SUDECAP|SIURB|FDE|EMOP|CPOS|COMPOSI[CÇ][AÃ]O|PR[OÓ]PRIA)(?:\b|[ /-])/i.test(v.trim()))scores[c]=(scores[c]||0)+1});
   const candidates=scores.map((score,c)=>({score:score||0,c})).filter(x=>x.c!==map.description&&x.c!==map.code).sort((a,b)=>b.score-a.score);
   if(candidates[0]?.score)map.base=candidates[0].c;
  }
  if(map.code<0)map.code=[...headers.keys()].find(c=>c!==map.base&&c!==map.item&&c!==map.description&&/cod/.test(headers[c]))??(map.base===2?1:2);
  return map;
 }
 function number(value){
  if(typeof value==='number')return Number.isFinite(value)?value:NaN;
  if(typeof value!=='string'||!value.trim())return NaN;
  let raw=value.trim().replace(/R\$|\s/g,'');
  if(raw.includes(','))raw=raw.replace(/\./g,'').replace(',','.');
  return /^[-+]?\d*(?:\.\d+)?$/.test(raw)?Number(raw):NaN;
 }
 function extract(sheet,map){
  const services=[],issues=[],sections=[];
  const value=(row,key)=>map[key]<0?'':row.values[map[key]]??'';
  const parts=item=>String(item).trim().replace(/[,]/g,'.').split('.').filter(Boolean).map(n=>String(Number(n)));
  const parent=(a,b)=>a.length<b.length&&a.every((v,i)=>v===b[i]);
  for(const row of sheet.rows.filter(row=>!map.end||row.number<=map.end)){
   let description=value(row,'description');const unit=value(row,'unit');
   if(typeof description==='object'||typeof unit==='object'){if(row.number<map.start)continue;issues.push('Linha '+row.number+' contém fórmula sem resultado salvo. Abra e salve o Excel antes de importar.');continue}
   let item=String(value(row,'item')).trim();
   const noUnit=!String(unit??'').trim()||/^[-–—]+$/.test(String(unit).trim());
   if(noUnit){
    const combined=item.match(/^(\d+(?:[.,]\d+)*[.]?)\s+(.+)$/);
    if(combined){item=combined[1];description=combined[2]}
    // A merged topic may start in B or C even when service descriptions use D.
    if(typeof description!=='string'||!description.trim())description=row.values.find((v,c)=>c!==map.item&&typeof v==='string'&&/[A-Za-zÀ-ÿ]/.test(v)&&!/^R\$/.test(v.trim()))||'';
    if(typeof description!=='string'||!description.trim())continue;

    if(!/^\d+(?:[.,]\d+)*[.]?$/.test(item))continue;
    const path=parts(item);while(path.length>1&&path.at(-1)==='0')path.pop();
    while(sections.length&&!parent(sections.at(-1).path,path))sections.pop();
    sections.push({item:Number.isInteger(value(row,'item'))?String(value(row,'item'))+'.':item,description:description.trim(),level:sections.length,sourceRow:row.number,path});continue;
   }
   if(row.number<map.start)continue;
   if(typeof description!=='string'||!description.trim())continue;
   if(['base','code','item'].some(k=>typeof value(row,k)==='object')){issues.push('Linha '+row.number+' contém código sem resultado salvo.');continue}
   const unitPrice=number(value(row,'unitPrice')),quantity=number(value(row,'quantity'));
   if(!Number.isFinite(unitPrice)||!Number.isFinite(quantity)||unitPrice<0||quantity<0){issues.push('Linha '+row.number+' sem preço ou quantidade numérica válida.');continue}
   if(!item){issues.push('Linha '+row.number+' sem número do item.');continue}
   const servicePath=parts(item);
   const hierarchy=sections.filter(section=>parent(section.path,servicePath)).map(({path,...section})=>({...section}));
   const service={id:crypto.randomUUID(),item,base:String(value(row,'base')).trim(),code:String(value(row,'code')).trim(),description:description.trim(),unit:String(unit).trim(),unitPrice,quantity,openingQuantity:0,group:hierarchy.at(-1)?.description||'',sections:hierarchy,sourceOrder:row.number};
   services.push(service);
  }
  return {services,issues};
 }
 function serialize(doc){return new XMLSerializer().serializeToString(doc)}
 const cellMaps=new WeakMap();
 function setCell(doc,address,value,formula){
  if(!cellMaps.has(doc))cellMaps.set(doc,new Map(elements(doc,'c').map(c=>[c.getAttribute('r'),c])));
  const cell=cellMaps.get(doc).get(address);
  if(!cell)throw Error('Modelo Excel incompleto na célula '+address+'.');
  while(cell.firstChild)cell.removeChild(cell.firstChild);
  cell.removeAttribute('t');
  const ns=doc.documentElement.namespaceURI;
  if(formula){
   const f=doc.createElementNS(ns,'f');f.textContent=formula;cell.appendChild(f);
   if(typeof value==='number'){const v=doc.createElementNS(ns,'v');v.textContent=String(value);cell.appendChild(v)}
   else {cell.setAttribute('t','str');const v=doc.createElementNS(ns,'v');v.textContent=String(value);cell.appendChild(v)}
  }else if(typeof value==='number'){
   const v=doc.createElementNS(ns,'v');v.textContent=String(value);cell.appendChild(v);
  }else{
   cell.setAttribute('t','inlineStr');const inline=doc.createElementNS(ns,'is'),t=doc.createElementNS(ns,'t');
   t.setAttribute('xml:space','preserve');t.textContent=String(value??'');inline.appendChild(t);cell.appendChild(inline);
  }
 }
 async function exportBM(work,bm,templateBuffer){
  const files=await unpack(templateBuffer),layout=BMReport.layouts(work,bm);
  const styleNames=['body','text','number','currency','percent','label','heading','header','yellow','yellowNumber','yellowCurrency','yellowPercent','blue','blueCurrency','group','service','peach','signature','green'];
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const styles=xml(decoder.decode(files.get('xl/styles.xml')));
  let dxfs=elements(styles,'dxfs')[0];
  if(!dxfs){dxfs=styles.createElementNS(ns,'dxfs');const following=Array.from(styles.documentElement.children).find(n=>['tableStyles','colors','extLst'].includes(n.localName));styles.documentElement.insertBefore(dxfs,following||null)}
  const redIndex=dxfs.children.length,dxf=styles.createElementNS(ns,'dxf'),font=styles.createElementNS(ns,'font'),color=styles.createElementNS(ns,'color');color.setAttribute('rgb','FFC00000');font.appendChild(color);dxf.appendChild(font);dxfs.appendChild(dxf);dxfs.setAttribute('count',String(dxfs.children.length));
  files.set('xl/styles.xml',encoder.encode(serialize(styles)));
  layout.sheets.forEach((sheet,i)=>{
   const path='xl/worksheets/sheet'+(i+1)+'.xml',template=xml(decoder.decode(files.get(path))),styleMap={};
   const templateRows=elements(template,'row');
   styleNames.forEach((name,index)=>{const row=templateRows.find(r=>Number(r.getAttribute('r'))===index+1);styleMap[name]=elements(row,'c')[0]?.getAttribute('s')||'0'});
   const end=sheet.rows.length,last=column(sheet.printColumns-1);
   const data=sheet.rows.map(row=>{
    const covered=new Set(),cells=[];
    for(const cell of row.cells){
     const address=column(cell.col-1)+row.number,style=styleMap[cell.style]||styleMap.body;
     const value=cell.value;
     let body;
     if(cell.formula)body='<f>'+escape(cell.formula)+'</f><v>'+escape(value)+'</v>';
     else if(typeof value==='number')body='<v>'+value+'</v>';
     else body='<is><t xml:space="preserve">'+escape(value)+'</t></is>';
     const type=typeof value==='number'?'':cell.formula?' t="str"':' t="inlineStr"';
     cells.push({col:cell.col,xml:'<c r="'+address+'" s="'+style+'"'+type+'>'+body+'</c>'});
     for(let c=cell.col;c<cell.col+cell.span;c++)covered.add(c);
     // Merged ranges retain a full native cell border in Excel.
     for(let c=cell.col+1;c<cell.col+cell.span;c++)cells.push({col:c,xml:'<c r="'+column(c-1)+row.number+'" s="'+style+'"/>'});
    }
    if(row.cells.length&&!(i===0&&row.number>layout.total))for(let c=1;c<=sheet.printColumns;c++)if(!covered.has(c))cells.push({col:c,xml:'<c r="'+column(c-1)+row.number+'" s="'+styleMap.body+'"/>'});
    return '<row r="'+row.number+'" ht="'+row.height+'" customHeight="1">'+cells.sort((a,b)=>a.col-b.col).map(c=>c.xml).join('')+'</row>';
   }).join('');
   const merged=sheet.merges.length?'<mergeCells count="'+sheet.merges.length+'">'+sheet.merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells>':'';
   const content='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="'+ns+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:'+column(sheet.columns.length-1)+end+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0"'+(i===0?' tabSelected="1"':'')+'><pane ySplit="'+sheet.repeat+'" topLeftCell="A'+(sheet.repeat+1)+'" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A'+(sheet.repeat+1)+'" sqref="A'+(sheet.repeat+1)+'"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>'+sheet.columns.map((width,j)=>'<col min="'+(j+1)+'" max="'+(j+1)+'" width="'+width+'" customWidth="1"'+(j>=sheet.printColumns?' hidden="1"':'')+'/>').join('')+'</cols><sheetData>'+data+'</sheetData>'+merged+(sheet.name!=='BM'?'<conditionalFormatting sqref="A1:'+last+end+'"><cfRule type="expression" dxfId="'+redIndex+'" priority="1"><formula>COUNTIF($A1:$'+last+'1,&quot;&lt;0&quot;)&gt;0</formula></cfRule></conditionalFormatting>':'')+'<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.1" footer="0.1"/><pageSetup paperSize="9" orientation="'+sheet.orientation+'" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L'+escape(sheet.name)+' - BM '+escape(bm.number)+'&amp;RPágina &amp;P de &amp;N</oddFooter></headerFooter></worksheet>';
   files.set(path,encoder.encode(content));
  });
  const workbook=xml(decoder.decode(files.get('xl/workbook.xml')));
  for(const n of elements(workbook,'definedNames'))n.remove();
  const names=workbook.createElementNS(ns,'definedNames');
  layout.sheets.forEach((s,i)=>{
   for(const [name,value] of [['_xlnm.Print_Area',"'"+s.name+"'!$A$1:$"+column(s.printColumns-1)+'$'+s.rows.length],['_xlnm.Print_Titles',"'"+s.name+"'!$1:$"+s.repeat]]){
    const node=workbook.createElementNS(ns,'definedName');node.setAttribute('name',name);node.setAttribute('localSheetId',String(i));node.textContent=value;names.appendChild(node);
   }
  });
  const calc=elements(workbook,'calcPr')[0];if(calc)workbook.documentElement.insertBefore(names,calc);else workbook.documentElement.appendChild(names);
  files.set('xl/workbook.xml',encoder.encode(serialize(workbook)));
  if(files.has('xl/calcChain.xml')){
   files.delete('xl/calcChain.xml');
   for(const path of ['xl/_rels/workbook.xml.rels','[Content_Types].xml']){const doc=xml(decoder.decode(files.get(path)));for(const node of Array.from(doc.documentElement.children))if(Array.from(node.attributes).some(a=>a.value.includes('calcChain')))node.remove();files.set(path,encoder.encode(serialize(doc)));}
  }
  return pack(files);
 }
 return {read,detect,extract,column,number,unpack,pack,exportBM};
})();
