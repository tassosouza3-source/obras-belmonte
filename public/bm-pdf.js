'use strict';
// The same cell layout is used for Excel and the PDF packet.
const BMPdf=(()=>{
 const fills={label:'#ffffcc',header:'#d8d8d8',yellow:'#ffff00',yellowNumber:'#ffff00',yellowCurrency:'#ffff00',yellowPercent:'#ffff00',blue:'#99ccff',blueCurrency:'#99ccff',group:'#dce6f1',service:'#fff2cc',peach:'#ffcc99',green:'#00ff00'};
 const bold=new Set(['heading','header','yellow','yellowNumber','yellowCurrency','yellowPercent','blue','blueCurrency','group','peach','green']);
 const numeric=style=>/[Cc]urrency|[Nn]umber|[Pp]ercent/.test(style);
 const formatted=c=>typeof c.value!=='number'?String(c.value??''):/[Cc]urrency/.test(c.style)?brl(c.value):/[Pp]ercent/.test(c.style)?(100*c.value).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+'%':numeric(c.style)?c.value.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):String(c.value);
 async function bytes(work,bm){
  const {PDFDocument,StandardFonts,rgb}=PDFLib,doc=await PDFDocument.create();
  doc.setTitle('BM '+bm.number+' e memória de cálculo - Contrato '+(work.contract||''));
  doc.setAuthor('Secretaria de Infraestrutura - São José do Belmonte');
  const normal=await doc.embedFont(StandardFonts.Helvetica),heavy=await doc.embedFont(StandardFonts.HelveticaBold);
  const color=hex=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
  const clean=text=>[...String(text).replace(/[\r\n\t]/g,' ').replace(/\u202f/g,' ')].map(c=>{try{normal.encodeText(c);return c}catch{return '?'}}).join('');
  function wrap(text,font,size,width){
   text=clean(text);if(!text)return [];
   const out=[];let line='';
   for(const word of text.split(/\s+/)){
    const next=line?line+' '+word:word;
    if(font.widthOfTextAtSize(next,size)<=width){line=next;continue}
    if(line){out.push(line);line=''}
    if(font.widthOfTextAtSize(word,size)<=width){line=word;continue}
    for(const char of word){if(font.widthOfTextAtSize(line+char,size)>width&&line){out.push(line);line=''}line+=char;}
   }
   if(line)out.push(line);return out;
  }
  const layout=BMReport.layouts(work,bm),pages=[];
  for(const sheet of layout.sheets){
   const landscape=sheet.orientation==='landscape',width=landscape?841.89:595.28,height=landscape?595.28:841.89,margin=landscape?20:28,baseSize=landscape?5.8:7.1;
   const totalWidth=sheet.columns.slice(0,sheet.printColumns).reduce((a,b)=>a+b,0),widths=sheet.columns.slice(0,sheet.printColumns).map(w=>(width-2*margin)*w/totalWidth),xs=[margin];widths.forEach(w=>xs.push(xs.at(-1)+w));
   const metrics=sheet.rows.map(row=>{
    const cells=row.cells.filter(c=>c.col<=sheet.printColumns).map(c=>{
     const w=xs[Math.min(sheet.printColumns,c.col+c.span-1)]-xs[c.col-1],font=bold.has(c.style)?heavy:normal,text=formatted(c);let size=baseSize;
     if(numeric(c.style)&&text){const measured=font.widthOfTextAtSize(clean(text),size);if(measured>w-4)size=Math.max(3.8,size*(w-4)/measured)}
     return {...c,width:w,font,size,lines:wrap(text,font,size,Math.max(w-4,4))};
    });
    const required=Math.max(0,...cells.filter(c=>c.rowspan===1).map(c=>c.lines.length*(c.size+1.2)+4));
    return {row,cells,height:Math.max(row.height*(landscape?.48:.7),required)};
   });
   metrics.forEach((m,i)=>m.cells.filter(c=>c.rowspan>1).forEach(c=>{
    const available=metrics.slice(i,i+c.rowspan).reduce((n,m)=>n+m.height,0),required=c.lines.length*(c.size+1.2)+4;if(required>available)metrics[i+c.rowspan-1].height+=required-available;
   }));
   const headerHeight=metrics.slice(0,sheet.repeat).reduce((n,m)=>n+m.height,0);
   let page,y,occupied;
   function draw(index){
    const m=metrics[index],row=m.row,top=y;const covered=new Set();
    for(const c of m.cells){
     const x=xs[c.col-1],h=metrics.slice(index,index+c.rowspan).reduce((n,m)=>n+m.height,0),bottom=top-h;
     const fill=fills[c.style];
     if(c.style==='signature'){page.drawLine({start:{x,y:top},end:{x:x+c.width,y:top},thickness:.4,color:rgb(0,0,0)});}
     else page.drawRectangle({x,y:bottom,width:c.width,height:h,borderColor:rgb(.3,.3,.3),borderWidth:.35,...(fill?{color:color(fill)}:{})});
     const textHeight=c.lines.length*(c.size+1.2),textTop=top-(h-textHeight)/2-c.size;
     c.lines.forEach((line,j)=>{
      const measured=c.font.widthOfTextAtSize(line,c.size),left=numeric(c.style)?x+c.width-measured-2:c.style==='text'||c.style==='blue'||c.style==='group'||c.style==='service'&&c.col===4?x+2:x+(c.width-measured)/2;
      page.drawText(line,{x:Math.max(x+1,left),y:textTop-j*(c.size+1.2),size:c.size,font:c.font,color:sheet.name!=='BM'&&BMReport.negativeRow(row)?rgb(.753,0,0):rgb(0,0,0)});
     });
     for(let cc=c.col;cc<c.col+c.span;cc++){covered.add(cc);for(let rr=index+1;rr<index+c.rowspan;rr++)occupied.add(rr+':'+cc);}
    }
    const grid=row.cells.length&&!(landscape&&row.number>layout.total);
    if(grid)for(let c=1;c<=sheet.printColumns;c++)if(!covered.has(c)&&!occupied.has(index+':'+c))page.drawRectangle({x:xs[c-1],y:top-m.height,width:widths[c-1],height:m.height,borderColor:rgb(.3,.3,.3),borderWidth:.35});
    y-=m.height;
   }
   function addPage(){page=doc.addPage([width,height]);pages.push({page,sheet:sheet.name});y=height-margin;occupied=new Set();for(let i=0;i<sheet.repeat;i++)draw(i)}
   addPage();
   for(let i=sheet.repeat;i<metrics.length;i++){
    const m=metrics[i],first=m.cells[0],isGroup=first&&['blue','group'].includes(first.style),isService=first?.style==='service',summary=landscape&&m.row.number===layout.summary;
    let keep=m.height;
    if(isGroup||isService)keep+=metrics[i+1]?.height||0;
    if(summary)keep=metrics.slice(i,i+9).reduce((n,m)=>n+m.height,0);
    if(y-keep<margin+14&&y<height-margin-headerHeight-.1)addPage();
    draw(i);
   }
  }
  pages.forEach(({page,sheet},i)=>{const label=clean(sheet+' - BM '+bm.number),number='Página '+(i+1)+' de '+pages.length;page.drawText(label,{x:25,y:13,size:7,font:normal});page.drawText(number,{x:page.getWidth()-25-normal.widthOfTextAtSize(number,7),y:13,size:7,font:normal});});
  return doc.save();
 }
 async function download(work,id){
  const bm=work.bms.find(b=>b.id===id);if(!bm||!BMModel.hasLines(bm))return;
  try{BMModel.validateWork(work);const buffer=await bytes(work,bm),url=URL.createObjectURL(new Blob([buffer],{type:'application/pdf'}));
   const a=document.createElement('a');a.href=url;a.download=('BM-'+bm.number+'-CT-'+(work.contract||'obra')+'-com-memoria').replace(/[^a-z0-9._-]/gi,'-')+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){alert('Falha ao gerar o PDF: '+e.message)}
 }
 async function open(work,id){
  const bm=work.bms.find(b=>b.id===id);if(!bm||!BMModel.hasLines(bm))return;
  const popup=window.open('','_blank');if(!popup)return alert('Permita a abertura do PDF em uma nova aba.');
  popup.document.write('<!doctype html><meta charset="utf-8"><title>Gerando BM e memória</title><p>Gerando as duas planilhas em PDF…</p>');popup.document.close();
  try{BMModel.validateWork(work);const buffer=await bytes(work,bm),url=URL.createObjectURL(new Blob([buffer],{type:'application/pdf'}));popup.location.href=url;setTimeout(()=>URL.revokeObjectURL(url),300000)}catch(e){popup.close();alert('Falha ao gerar o PDF: '+e.message)}
 }
 return {bytes,download,open};
})();
