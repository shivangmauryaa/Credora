'use strict';
const pages = {
  dashboard:['Dashboard','grid'],ai:['Chat','ai'],notifications:['Notifications','bell'],
  analyzer:['Review analyzer','scan'],bulk:['Bulk analysis','upload'],datasets:['Datasets','coins'],
  sentiment:['Sentiment intelligence','heart'],products:['Products','layers'],sellers:['Sellers','store'],
  reviewers:['Reviewers','users'],audits:['Trust audits','shield'],flagged:['Flagged reviews','flag'],
  risk:['Risk intelligence','trend'],network:['Fraud network','network'],watchlist:['Watchlist','book'],
  cases:['Audit cases','case'],evidence:['Evidence library','folder'],timeline:['Activity timeline','history'],
  analytics:['Analytics','chart'],reports:['Reports','notes'],ml:['ML performance','model'],
  team:['Team members','users'],roles:['Roles & permissions','shield'],integrations:['Integrations','link'],
  logs:['Audit logs','history'],settings:['Settings','settings'],
  lookup:['Product analyzer','link'],campaigns:['Campaigns','network'],monitor:['Monitoring','bell'],
  compareRuns:['Compare runs','swap'],impact:['Rating simulator','sliders'],insights:['Customer insights','heart'],
  integrity:['Product integrity','shield'],similar:['Similar reviews','copy'],studio:['Image tools','scan'],
  brief:['Evidence reports','notes'],apiLab:['API playground','model'],quality:['Data quality','check'],
  replay:['Timeline replay','history'],assistant:['Ask Credora','ai'],evaluation:['Evaluation','check'],
  overlap:['Shared reviewers','users']
};
const team=[];
const stages=['Open','Assigned','Under investigation','Awaiting evidence','Escalated','Confirmed manipulation','Cleared','Inconclusive','Closed'];
const decisions=['Confirm suspicious','Mark as likely genuine','Mark as uncertain','Request additional investigation','Restore excluded feedback','Escalate to senior auditor'];
const priorities=['High','Medium','Low'];
const signals=['Duplicate text','Incentive language','Repetitive praise','Rating mismatch','Promotional wording','Repeated punctuation','Generated-text pattern'];
const fmt=n=>Number(n).toLocaleString('en-US');
const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
const unique=a=>[...new Set(a.filter(Boolean))];
const norm=t=>String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const iso=d=>new Date(d).toISOString().slice(0,10);
const relative=(days,d)=>iso(Date.parse(d)-86400000*days);
const dateLabel=d=>d?new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Undated';
function buckets(rows,key){
  const map=new Map();
  for(const r of rows){
    const k=typeof key==='function'?key(r):r[key];
    if(!k) continue;
    if(!map.has(k))map.set(k,[]);
    map.get(k).push(r);
  }
  return map;
}
const datasets=[];
const widgets=['Summary metrics','Review activity','Risk signals','Investigation queue','Priority sellers'];
const emptyFilters=()=>({period:'All dates',category:'',market:'',seller:'',start:'',end:''});
function workspace(data){
  return {filters:emptyFilters(),threshold:50,watch:new Set(),notes:new Map(),jobs:[],cases:[],docs:[],log:[],read:false,hidden:new Set(),data};
}
let db=workspace([]),dataset=0,page='dashboard',q='',pageNo=0,statusFilter='',selected=new Set(),entityScope=null,upload=null,chartMode='all';
const isClosed=c=>['Closed','Cleared','Confirmed manipulation','Inconclusive'].includes(c.status);
function flagged(r,threshold=db.threshold){
  if([decisions[1],decisions[4]].includes(r.decision))return false;
  return r.decision?true:r.score>=threshold;
}
function average(rows){
  const rated=rows.filter(r=>r.rating);
  return rated.length?(rated.reduce((s,r)=>s+r.rating,0)/rated.length).toFixed(2):'—';
}
function stats(rows,t=db.threshold){
  const retained=rows.filter(r=>!flagged(r,t)), n=rows.length, count=n-retained.length;
  return {n,count,trust:n?Math.round(100*retained.length/n):null,original:average(rows),adjusted:average(retained),retained:retained.length};
}
function scoped(){
  const f=db.filters;
  const latest=db.latest??=db.data.reduce((d,r)=>r.date>d?r.date:d,'');
  const from=f.period==='Custom range'?f.start:f.period==='All dates'||!latest?'':relative(parseInt(f.period)-1,latest);
  const until=f.period==='Custom range'?f.end:'';
  return db.data.filter(r=>(!from||r.date>=from)&&(!until||(r.date&&r.date<=until))&&(!f.category||f.category===r.category)&&(!f.market||f.market===r.market)&&(!f.seller||f.seller===r.seller));
}
const byRisk=(rows,field)=>[...buckets(rows,field)].map(([name,items])=>({name,items,...stats(items)})).sort((a,b)=>a.trust-b.trust||b.n-a.n);
const findRow=id=>db.data.find(r=>r.id===id);
