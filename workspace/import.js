'use strict';
// UTF-8 CSV import with quoted fields, doubled quotes and embedded newlines.
function parseCSV(text){
  text=text.replace(/^\uFEFF/,'');
  const result=[];
  let row=[],value='',quoted=false;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){
      if(quoted&&text[i+1]==='"'){value+='"';i++;}
      else if(quoted||!value)quoted=!quoted;
      else value+=c;
    }else if(!quoted&&(c===','||c==='\r'||c==='\n')){
      row.push(value.trim());value='';
      if(c!==','){
        if(c==='\r'&&text[i+1]==='\n')i++;
        if(row.some(Boolean))result.push(row);
        row=[];
      }
    }else value+=c;
  }
  if(quoted)throw new Error('Unclosed quotation mark in the CSV.');
  row.push(value.trim());if(row.some(Boolean))result.push(row);
  if(result.length<2)throw new Error('Include a header and at least one row of review data.');
  return result;
}
const fields={
  text:['text_','text','review_text','review','content','body'],rating:['rating','stars','star_rating'],
  category:['category','product_category'],seller:['seller_name','seller','seller_id'],product:['product_name','product','product_id'],
  reviewer:['reviewer_id','user_id','reviewer'],date:['timestamp','review_date','date'],market:['marketplace','market'],verified:['verified_purchase','verified']
};
function download(name,content,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function safeCSV(v){
  const text=String(v??'');
  return '"'+(/^[\s]*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}
function csv(name,records){
  if(!records.length)return toast('No records to export');
  const columns=Object.keys(records[0]);
  const out=[columns.map(safeCSV).join(','),...records.map(r=>columns.map(k=>safeCSV(r[k])).join(','))];
  download(name+'.csv','\uFEFF'+out.join('\r\n'),'text/csv;charset=utf-8');
}
function sendJSON(name,data){download(name+'.json',JSON.stringify(data,null,2),'application/json');}
function reviewRecords(items){
  return items.map(({normal,tags,...r})=>({...r,signals:tags.join(' | '),screening:flagged(r)?'Flagged':'Unflagged',decision:r.decision||'',note:r.note||''}));
}
function report(title,items,meta={}){
  exportContext={title,items,meta};
  const summary=Object.entries(meta).map(([k,v])=>line(k,Array.isArray(v)?v.join(' · '):v)).join('');
  show(title,`<div class="print-report"><h3>Credora · ${esc(datasets[dataset].name)}</h3>
    ${items?statsCard(items):''}${summary}
    ${items?line('Risk threshold',db.threshold+'/100')+line('Retained reviews',fmt(stats(items).retained))+line('Most common signals',signals.map(s=>[s,items.filter(r=>r.tags.includes(s)).length]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x.join(' · ')).join(', ')||'None')+
      items.filter(r=>flagged(r)).slice(0,3).map(r=>line(r.id,r.text.slice(0,200))).join(''):''}
    ${hint('Screening combines model estimates, wording checks and normalized exact matches. Trust scores show the percentage of retained reviews. Review source material before acting.')}</div>
    ${group(btn('print','Print / PDF','notes','lime')+btn('exportCSV','CSV','export')+btn('exportJSON','JSON','export'))}`,true);
}
Object.assign(actions,{
  useData:i=>activate(i),
  dropData:v=>form('Remove dataset',hint('Permanently remove '+datasets[v].name+' and its reviews, cases, checks and conversations for all members? Your original CSV is unaffected.'),'Remove',()=>saving(async()=>{
    const target=datasets[v];
    await api('/datasets/'+target.id,'DELETE',undefined,{version:target.version});
    await hydrate(await api('/workspace'));navigate('datasets');
  })),
  template:()=>download('Credora-template.csv','text,rating,category,seller,product,marketplace,reviewer_id,timestamp,verified_purchase,product_url,review_id,review_url,model,variant,launch_date,label\r\n','text/csv;charset=utf-8'),
  export:()=>scoped().length?downloadSummary():toast('Select reviews to export first.'),
  listExport:()=>{
    if(['sellers','products','reviewers','watchlist'].includes(page)){
      const field={products:'product',reviewers:'reviewer'}[page]||'seller';
      let list=byRisk(scoped(),field);
      if(page==='watchlist'||statusFilter==='On watchlist')list=list.filter(s=>db.watch.has(s.name));
      if(statusFilter==='High concern')list=list.filter(s=>s.trust<75);
      if(statusFilter==='Trust 75+')list=list.filter(s=>s.trust>=75);
      csv('Credora-'+page,list.filter(s=>s.name.toLowerCase().includes(q.toLowerCase())).map(({items,...r})=>r));return;
    }
    csv('Credora-reviews',reviewRecords(visibleReviews()));
  },
  selected:()=>csv('Credora-selection',reviewRecords(db.data.filter(r=>selected.has(r.id)))),
  entityReport:()=>report(detailsContext.value+' · Trust report',scoped().filter(r=>r[detailsContext.field]===detailsContext.value)),
  caseExport:()=>report('Investigation report',null,activeCase),
  jobReport:()=>report('Trust audit report',null,jobContext),
  exportCSV:()=>{const c=exportContext;csv('Credora-report',c.items?reviewRecords(c.items):[c.meta]);},
  exportJSON:()=>{const {title,meta,items,server}=exportContext;sendJSON('Credora-report',{title,meta,server,...(items?{summary:stats(items),reviews:reviewRecords(items)}:{})});},
  print:()=>window.print(),
  analysisExport:()=>sendJSON('Credora-review',lastAnalysis),
  logsCSV:()=>csv('Credora-log',db.log)
});

