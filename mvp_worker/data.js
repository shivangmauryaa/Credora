'use strict';
const pages = {
  dashboard:['Dashboard','grid'],ai:['Ask Credora','ai'],notifications:['Notifications','bell'],
  analyzer:['Manual checks','scan'],bulk:['Bulk analysis','upload'],datasets:['Datasets','coins'],
  sentiment:['Sentiment intelligence','heart'],products:['Products','layers'],sellers:['Sellers','store'],
  reviewers:['Reviewers','users'],audits:['Trust audits','shield'],flagged:['Flagged reviews','flag'],
  risk:['Risk intelligence','trend'],network:['Fraud network','network'],watchlist:['Watchlist','book'],
  cases:['Audit cases','case'],evidence:['Evidence library','folder'],timeline:['Activity timeline','history'],
  analytics:['Analytics','chart'],reports:['Reports','notes'],ml:['ML performance','model'],
  team:['Team members','users'],roles:['Roles & permissions','shield'],integrations:['Integrations','link'],
  logs:['Audit logs','history'],settings:['Settings','settings']
};
Object.assign(pages,{
 "single": [
  "Analyze review",
  "star"
 ],
 "lookup": [
  "Product analyzer",
  "link"
 ],
 "campaigns": [
  "Campaigns",
  "network"
 ],
 "compareRuns": [
  "Compare runs",
  "swap"
 ],
 "monitor": [
  "Monitoring",
  "bell"
 ],
 "impact": [
  "Rating simulator",
  "sliders"
 ],
 "insights": [
  "Customer insights",
  "heart"
 ],
 "integrity": [
  "Product integrity",
  "shield"
 ],
 "similar": [
  "Similar reviews",
  "copy"
 ],
 "studio": [
  "Image tools",
  "scan"
 ],
 "brief": [
  "Evidence reports",
  "notes"
 ],
 "apiLab": [
  "API playground",
  "model"
 ],
 "quality": [
  "Data quality",
  "check"
 ],
 "replay": [
  "Timeline replay",
  "history"
 ]
});
const team=[];
const stages=['Open','Assigned','Under investigation','Awaiting evidence','Escalated','Confirmed manipulation','Cleared','Inconclusive','Closed'];
const decisions=['Confirm suspicious','Mark as likely genuine','Mark as uncertain','Request additional investigation','Restore excluded feedback','Escalate to senior auditor'];
const priorities=['High','Medium','Low'];
const signals=['Duplicate text','Incentive language','Repetitive praise','Rating mismatch','Promotional wording','Repeated punctuation'];
const fmt=n=>Number(n).toLocaleString('en-US');
const pct=(a,b)=>b?(100*a/b).toFixed(1)+'%':'—';
const unique=a=>[...new Set(a.filter(Boolean))];
const reviewEngine=typeof module!=='undefined'&&module.exports?require('../workspace/engine.js'):Insights;
const norm=reviewEngine.clean;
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
function checkReview(text,rating,isDuplicate=false) {
  const words=norm(text), tags=[];
  const positive=/\b(excellent|amazing|love|great|perfect|happy|good|clear|best|wonderful|recommend|pleased)\b/i.test(words);
  const negative=/\b(worst|awful|refund|terrible|poor|broken|hate|bad|disappointed|unhappy|failed|stopped|defective)\b/i.test(words);
  const lang=reviewEngine.regional(text);
  const tone=lang.tone||(negative&&positive?'Mixed':positive?'Positive':negative?'Negative':'Neutral');
  if(isDuplicate)tags.push(signals[0]);
  if(lang.incentivized||/(?:refund|rebate|cash|discount|voucher|coupon|payment)\s+(?:in exchange )?for\s+(?:an? )?(?:positive |five[- ]star |5[- ]star )?(?:review|rating)\b/i.test(text)||/paid to review|(?:cash|refund|gift|discount|payment|rebate|free (?:sample|product)).{0,40}(in exchange for|for (?:a |an )?(?:positive |five[- ]star )?(?:rating|review))/i.test(text))tags.push(signals[1]);
  if(/\b(amazing|perfect|best|excellent|great|love)\b.*\b\1\b/i.test(words))tags.push(signals[2]);
  if(rating&&((rating<3&&tone==='Positive')||(rating>3&&tone==='Negative')))tags.push(signals[3]);
  if(/must buy|buy (now|this)|everyone should|highly recommended|best (product|purchase) ever|five stars only/i.test(words))tags.push(signals[4]);
  if(/[!?]{3,}/.test(text))tags.push(signals[5]);
  const weights=[70,80,50,55,25,15];
  return {tone,tags,score:Math.min(100,tags.reduce((s,t)=>s+weights[signals.indexOf(t)],0))};
}
function scoreRows(rows){
  const counts=new Map();
  for(const r of rows){
    r.normal=norm(r.text);
    counts.set(r.normal,1+(counts.get(r.normal)||0));
  }
  for(const r of rows)Object.assign(r,checkReview(r.text,r.rating,!!r.normal&&counts.get(r.normal)>1));
  return rows;
}
const datasets=[{name:'',rows:[],origin:'',skipped:0}];
const widgets=['Summary metrics','Review activity','Risk signals','Investigation queue','Priority sellers'];
const emptyFilters=()=>({period:'All dates',category:'',market:'',seller:'',start:'',end:''});
function workspace(data){
  return {filters:emptyFilters(),threshold:50,watch:new Set(),notes:new Map(),jobs:[],cases:[],docs:[],log:[],read:false,hidden:new Set(),data};
}
const workspaces=[workspace(datasets[0].rows)];
let db=workspaces[0],dataset=0,page='dashboard',q='',pageNo=0,statusFilter='',selected=new Set(),entityScope=null,upload=null,chartMode='all';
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
function addLog(action,subject='Workspace',type='Activity'){
  db.log.unshift({action,subject,type,when:new Date().toLocaleString('en-GB')});
}
const findRow=id=>db.data.find(r=>r.id===id);
function createCase(subject,reason,owner='Unassigned',priority='Medium',review=''){
  const c={id:'CASE-'+(101+db.cases.length),subject,reason,owner,priority,status:owner==='Unassigned'?'Open':'Assigned',review,notes:[],evidence:[],due:'',resolution:''};
  db.cases.unshift(c);
  addLog('Opened '+c.id,subject,'Case');
  return c;
}

if(typeof module!=='undefined'&&module.exports)module.exports={scoreRows,checkReview};
