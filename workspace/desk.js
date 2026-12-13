'use strict';
// Credora workspace • shared state, saved datasets and investigation views.
const Desk=(()=>{
const I=Insights,main=$('#page'),onFile=location.protocol==='file:',base=new URL('.',document.currentScript.src);
const screens={lookup:product,campaigns:patterns,similar:patterns,monitor:monitor,network:patterns,impact:simulate,insights:topics,integrity:integrity,compareRuns:compareRuns,studio:images,quality:quality,brief:brief,evaluation:evaluation,apiLab:playground,replay:replay,assistant:assistant,integrations:integrations};
const handles=id=>Object.hasOwn(screens,id);
let summaries=[],viewData=null,scan=null,scanData=null,revision=0,picked=0,kind='',pageno=0,topicMode='complaints',without=false,topicChoice=0,focusRows=null,caseID='',draftText='',interval=null,activeDate='',captured=[],selectedURL='',simState=null,selectedItem='',reportPage=0,activeReport=null,providerProduct=null;
let limits={minimum:5,multiple:3};
let feedTimer=null,feedTask=0,liveSnapshot=null,shotTask=0;
function resetFeed(){
 clearTimeout(feedTimer);feedTimer=null;feedTask++;liveSnapshot=null;
}
const src=()=>datasets[dataset];
const key=()=>String(src().id);
const settingsKey=()=>['credora.monitor',session.account,session.owner].join('.');
const runTitle=x=>x.name+' · '+new Date(x.time).toLocaleString('en-GB',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
function remember(){
  if(viewData!==db.data){
    pools=[];excluded=[];compareExport=[];activeReport=null;activeSource=null;providerProduct=null;
    resetFeed();shotTask++;revision++;draftText='';lastAnswer=null;
    limits={minimum:5,multiple:3};
    try{const saved=JSON.parse(localStorage.getItem(settingsKey()));
      if(saved?.minimum>0&&saved?.multiple>0)limits=saved;
    }catch{}
  }
  if(db.data!==viewData){viewData=db.data;scanData=null;activeDate='';focusRows=null;caseID='';simState=null;selectedItem='';picked=0;kind='';pageno=0;scan=null;reportPage=0;topicChoice=0;without=false;}
}
function observe(){
  const data=db.data;
  if(!scan||scanData!==data){scan=I.inspect(data,limits.minimum,limits.multiple);scanData=data;}
  return scan;
}
function leaving(from,to){
  resetFeed();shotTask++;
  clearInterval(interval);
  interval=null;if(from!==to){pageno=0;picked=0;kind='';if(to!=='brief'){focusRows=null;caseID='';}if(to!=='impact')simState=null;}
  if(from==='lookup'&&to!=='lookup'){providerProduct=null;activeSource=null;selectedURL='';}
  if(from==='studio'&&to!=='studio'){captured.forEach(x=>URL.revokeObjectURL(x.preview));captured=[];}
}
const button=(id,title,icon='',type='',v='')=>`<button type="button" class="d-btn ${type}" data-d="${id}" data-v="${esc(v)}">${ic(icon)}<span>${esc(title)}</span></button>`;
const link=(id,label=pages[id][0],type='')=>`<a class="d-btn ${type}" href="${esc(router.href(id))}" data-go="${id}">${ic(pages[id][1])}<span>${esc(label)}</span></a>`;
const bar=(...items)=>'<div class="d-row">'+items.join('')+'</div>';
const note=text=>`<p class="d-note">${esc(text)}</p>`;
const cap=(txt,style='')=>`<span class="d-chip ${style}">${esc(txt)}</span>`;
const byId=id=>document.getElementById(id);
const qty=(n,word)=>fmt(n)+' '+word+(n===1?'':/(?:alias|match|status)$/.test(word)?'es':'s');
const flagCount=rows=>rows.filter(r=>flagged(r)).length;
const labelStar=rows=>average(rows)==='—'?'—':average(rows)+' ★';
const dateRange=rows=>{const d=I.names(rows,'date').sort();return !d.length?'No dates':d[0]===d.at(-1)?dateLabel(d[0]):dateLabel(d[0])+' – '+dateLabel(d.at(-1));};
const sourceLink=r=>{try{const u=new URL(r.sourceURL);return u.protocol==='https:'&&u.username===''&&u.password===''?' <a class="d-external" href="'+esc(u.href)+'" target="_blank" rel="noopener noreferrer">Original review ↗</a>':'';}catch{return '';}};
const metrics=pairs=>`<div class="d-metrics">${pairs.map(([label,value,small])=>`<div><span>${esc(label)}</span><strong>${esc(value)}</strong>${small?'<small>'+esc(small)+'</small>':''}</div>`).join('')}</div>`;
const split=(a,b)=>`<div class="d-split"><section>${a}</section><aside>${b}</aside></div>`;
const head=(title,actions='')=>`<div class="d-line"><h2>${esc(title)}</h2>${actions}</div>`;
const block=(title,desc,action='')=>`<section class="d-blank">${ic('info')}<h3>${esc(title)}</h3>${note(desc)}${action}</section>`;
const cards=(rows)=>rows.map(([icon,name,text])=>`<div class="d-cardrow">${ic(icon)}<div><h3>${esc(name)}</h3>${note(text)}</div></div>`).join('');
const chart=(pairs)=>`<div class="d-chart">${pairs.map(([label,n])=>`<div><span>${esc(label)}</span><i><b style="width:${100*n/Math.max(1,...pairs.map(a=>a[1]))}%"></b></i><strong>${fmt(n)}</strong></div>`).join('')}</div>`;
const columns=(arr)=>`<div class="d-thead">${arr.map(t=>'<b>'+esc(t)+'</b>').join('')}</div>`;
const reviewBtn=(r,caption)=>btn('review',caption||'Row '+fmt(r.row),'','tiny soft',r.id);
const markQuote=(text,other)=>{
 const common=other&&I.words(other);
 return text.split(/([\p{L}\p{M}\p{N}]+)/u).map(x=>common&&[...I.words({text:x})].some(w=>common.has(w))?'<mark>'+esc(x)+'</mark>':esc(x)).join('');
};
function quote(r,other){
  return `<article class="d-quote">${bar(reviewBtn(r),r.rating?cap(r.rating+' ★','honey'):'',esc(r.date?dateLabel(r.date):''))}<p dir="auto">${markQuote(r.text,other)}</p><small>${esc([r.product,r.seller,r.reviewer,r.decision].filter(Boolean).join(' · '))}${sourceLink(r)}</small></article>`;
}
function samples(rows,n=3){return rows.slice(0,n).map(r=>quote(r)).join('')+(rows.length>n?button('allRows','View all '+fmt(rows.length)+' rows','layers','text',pool(rows)):'');}
let pools=[];
function pool(rows){return pools.push(rows)-1;}
function rowDialog(rows,at=0){
 if(!rows)return;
 const index=pool(rows);
 show('Source reviews',`<div class="d-modal">${bar(cap(qty(rows.length,'review')),button('pdf','Prepare report','notes','',index))}${rows.slice(at,at+6).map(r=>quote(r)).join('')}${bar(at?button('listPage','Previous','','',index+':'+(at-6)):'',at+6<rows.length?button('listPage','Next','right','',index+':'+(at+6)):'')}</div>`,true);
}
function pager(n,per=8){
 const last=Math.max(0,Math.ceil(n/per)-1);pageno=Math.max(0,Math.min(last,pageno));
 return n?`<div class="d-line d-pages"><span>${fmt(pageno*per+1)}–${fmt(Math.min(n,pageno*per+per))} of ${fmt(n)}</span>${bar(pageno?button('page','Previous','','',pageno-1):'',pageno<last?button('page','Next','right','',pageno+1):'')}</div>`:'';
}
function selectBox(id,label,options,val){
 return `<label class="d-field"><span>${esc(label)}</span><select id="${id}">${options.map(([k,t])=>option(String(k),String(val),t)).join('')}</select></label>`;
}
function openReport(rows,id=''){focusRows=rows;caseID=id;reportPage=0;navigate('brief');}
const topicsNav=[['campaigns','Campaigns'],['similar','Similarity'],['network','Network'],['overlap','Shared reviewers'],['monitor','Monitoring'],['replay','Replay']];
const intelNav=[['insights','Topics'],['integrity','Product integrity'],['impact','Simulator'],['quality','Data quality'],['evaluation','Evaluation'],['ml','Model performance']];
function tabs(id){
 const links=topicsNav.some(t=>t[0]===id)?topicsNav:intelNav.some(t=>t[0]===id)?intelNav:['datasets','compareRuns'].includes(id)?[['datasets','All datasets'],['compareRuns','Compare runs']]:null;
 return links?'<nav class="d-tabs" aria-label="Related tools">'+links.map(([k,t])=>`<a href="${esc(router.href(k))}" data-go="${k}" ${k===id?'aria-current="page"':''}>${esc(t)}</a>`).join('')+'</nav>':'';
}
const intro={
 campaigns:['Investigate unusual review activity','Find groups with similar writing, shared reviewers or unusual timing.','Product, timestamp and reviewer ID'],
 similar:['Compare review wording','Compare duplicate and near-matching reviews, with shared words highlighted.','Product and reviewer ID'],
 network:['Discover shared audiences','See which reviewers appear together across multiple products.','Reviewer ID and product or seller'],
 monitor:['Watch for sudden changes','Check for bursts of one-star and five-star activity when you open a run.','Timestamp, rating and product'],
 replay:['Replay review activity','Move through the dates in a run to see how ratings and volume changed.','Timestamp and rating'],
 insights:['Understand customer feedback','Find recurring issues and strengths, then compare the results after screening.','Rating, product and timestamp'],
 impact:['Test a rating scenario','Explore how suspicious groups or specific rules affect the average.','Rating and verified purchase'],
 integrity:['Check for product mismatches','Compare the model mentioned in a review with the catalog and launch date.','Model, variant and launch date'],
 quality:['Check data coverage','See which analyses your file supports and where gaps limit a finding.','Product, reviewer ID, timestamp and rating'],
 evaluation:['Check screening accuracy','Compare the initial rule flags with independently labeled examples.','Label with 1 for suspicious and 0 for genuine'],
 brief:['Document an investigation','Turn review evidence and analyst observations into a report.','Review ID, review URL and timestamp'],
 datasets:['Keep your runs together','Return to saved results, compare runs and choose the active dataset.','Product and timestamp']
};
function art(){
 return `<svg class="d-art" viewBox="0 0 350 190" fill="none" aria-hidden="true">
 <g stroke="currentColor" opacity=".18"><circle cx="180" cy="96" r="83"/><circle cx="180" cy="96" r="62"/><circle cx="180" cy="96" r="41"/><path d="M0 96h350M180 0v190" stroke-dasharray="2 6"/></g>
 <g stroke="currentColor" stroke-width="1.5"><path d="M45 50 97 120 180 96 268 48 315 110 249 151 180 96 137 38 97 120M268 48 249 151" stroke-dasharray="4 4"/>
 ${[[45,50],[97,120],[137,38],[249,151],[268,48],[315,110]].map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i%3===1?10:6}" fill="${i%3===1?'#baf56b':'var(--panel)'}"/>`).join('')}
 </g><circle cx="180" cy="96" r="25" fill="#005337"/><path d="m170 96 7 7 14-15" stroke="#baff78" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function starter(id){
 const [title,desc,required]=intro[id]||intro.datasets;
 return split(`<div class="d-start">${art()}<h2>${esc(title)}</h2>${note(desc)}${bar(link('bulk','Import a CSV','primary'),btn('template','CSV template','export','soft'))}</div>`,
   head('Before you import')+cards([['notes','One review per row','Use a UTF-8 CSV with a header. Review text is the only required field for screening.'],['layers','Fields for this view',required+'. Missing fields limit what can be checked.'],['lock','Saved on this device','Your uploads stay in your local workspace. Reopen them from Datasets.']])+link('datasets','Saved datasets','text'));
}
function shortcuts(){return `<div class="d-short">${(db.data.length?['campaigns','impact','insights','brief','assistant']:['campaigns','assistant','lookup','studio','apiLab']).map(k=>link(k,pages[k][0],'text')).join('')}</div>`;}
function afterRender(){
  if(page==='dashboard'&&!androidNav)main.insertAdjacentHTML('beforeend',shortcuts());
  if(page==='datasets'){
    for(const [i,row] of $$('.record',main).entries()){
      const item=datasets[i+1];
      if(item)row.insertAdjacentHTML('beforeend',button('results','Results','notes','text',item.id));
    }
  }
 if(page==='reports')main.insertAdjacentHTML('afterbegin',bar(link('brief','Prepare evidence report','primary'),link('compareRuns')));
 if(page==='settings')main.insertAdjacentHTML('beforeend',bar(link('integrations'),link('apiLab'),link('quality')));
 if(page==='notifications'&&db.data.length)main.insertAdjacentHTML('afterbegin',bar(link('monitor','Check review activity','primary')));
}
function header(id){
 const right= ['apiLab','studio','integrations'].includes(id)?'':bar(db.data.length?button('pickRun',src().name,'coins','file'):'',id==='datasets'?link('bulk','Import CSV','primary'):db.data.length&&id!=='assistant'?link('assistant','Ask Credora'):'');
 return `<div class="d-line d-top"><h1>${esc(pages[id][0])}</h1>${right}</div>${tabs(id)}`;
}
function paint(html){if(byId('desk'))byId('desk').innerHTML=html;}
function draw(id){
 if(!handles(id))return false;
 clearInterval(interval);resetFeed();interval=null;pools=[];revision++;remember();
 document.title=pages[id][0]+' · Credora';
 main.innerHTML='<div class="d-area">'+header(id)+'<div id="desk"></div></div>';
 if(!db.data.length&&intro[id])paint(starter(id)+(id==='monitor'?feedPanel():''));
 else{
  const rev=revision;
  try{
    const view=screens[id]();
    if(typeof view==='string'){paint(view);if(id==='impact')scenario();}
    else if(view?.then)view.then(html=>{if(revision===rev&&page===id&&typeof html==='string')paint(html);}).catch(e=>{if(revision===rev)paint(block('Unable to load this view',e.message,link('bulk')));});
  }catch(e){paint(block('Unable to load this view',e.message,link('bulk')));}
 }
 return true;
}
function sendDraft(frame){
  if(!draftText)return;
  frame.contentWindow.postMessage({type:'draft',text:draftText},location.origin);
  draftText='';
}
function refresh(){draw(page);}
function reviewExtras(r){
 const lang=I.regional(r.text);
 return (r.sourceId?line('Review ID',r.sourceId):'')+line('Language clues',lang.language)+(lang.incentivized?line('Reward terms',lang.quote+' · '+lang.prompt):'')+sourceLink(r)+group(btn('deskReport','Include in report','notes','soft',r.id)+btn('deskTranslate','English translation','comment','soft',r.id));
}
function caseTools(c){return btn('deskCase','Evidence report','notes','soft',c.id);}
function patternRows(){
 const {patterns}=observe();return patterns.filter(x=>page==='similar'?x.similarity:page==='network'?x.entities:!kind||x.kind===kind);
}
function patterns(){
 const info=observe(),list=patternRows(),pagesNav=pager(list.length);
 if(picked<0||picked>=list.length||Math.floor(picked/8)!==pageno)picked=pageno*8;
 const item=list[picked],kinds=I.names(info.patterns,'kind');
 const selector=page==='campaigns'?selectBox('groupType','Pattern',[['','All groups'],...kinds.map(x=>[x,x])],kind):'';
 const left=head(qty(list.length,'group'),selector)+note('Patterns can overlap. Priority helps order the investigation and does not establish abuse.')+
   (!list.length?block('No matching groups',page==='network'?'At least two reviewer IDs must be shared by a pair of products or sellers.':'The available rows did not meet these pattern checks.',link('quality')):`<div class="d-gridlist">${columns(['Pattern','Rows','Priority'])}${list.slice(pageno*8,pageno*8+8).map((g,i)=>`<button class="d-tablebtn ${g===item?'selected':''}" data-d="pick" data-v="${i+pageno*8}"><span><strong>${esc(g.title)}</strong><small>${esc(g.kind)}${g.similarity?' · '+Math.round(100*g.similarity)+'% match':''}</small></span><b>${fmt(g.rows.length)}</b>${cap(g.priority,g.priority==='High'?'honey':'')}</button>`).join('')}</div>${pagesNav}`)
   +(info.capped?note('Similar text search is limited to 12,000 representative texts. Exact matches cover the entire file.'):'')+(info.truncated?note('The network compares up to 20 products per reviewer.'):'');
 if(!item)return split(left,head('Checks')+cards([['copy','Wording','Normalized duplicates and token overlap, including common synonyms.'],['network','Connections','Reviewer IDs linked to multiple products.'],['calendar','Timing','One-star or five-star volume over a daily baseline.']]));
 return split(left,head('Group details',cap(item.priority,item.priority==='High'?'honey':''))+`<h3>${esc(item.title)}</h3>`+note(dateRange(item.rows))+bar(...item.clues.map(c=>cap(c)))+
 (item.entities?networkGraph(item):'')+bar(button('pdf','Build report','notes','primary',pool(item.rows)),button('simulateGroup','Test impact','sliders','',pool(item.rows)),button('case','Open case','case','text',pool(item.rows)))+
 head(item.similarity?'Compare wording':'Source reviews',button('allRows','All rows','layers','text',pool(item.rows)))+quote(item.rows[0],item.rows[1])+quote(item.rows[1],item.rows[0]));
}
function networkGraph(g){
 const users=g.users.slice(0,6);
 return `<div class="d-graph"><svg viewBox="0 0 400 155" aria-label="Shared reviewer network" role="img">${users.map((u,i)=>{
   const x=28+i*340/Math.max(1,users.length-1);
   return `<path d="M100 35L${x} 110L300 35" fill="none" stroke="var(--d-edge)" stroke-width="2"/><circle cx="${x}" cy="110" r="7" fill="var(--pine)"/><text x="${x}" y="138">${esc(u)}</text>`;
 }).join('')}${g.entities.map((t,i)=>`<circle cx="${100+200*i}" cy="35" r="12" fill="#a6e55a"/><text x="${100+200*i}" y="15">${esc(t.slice(0,20))}</text>`).join('')}</svg>${bar(...users.map(u=>button('reviewer',u,'users','tiny',u)))}${g.users.length>6?note('First six shared reviewers displayed. Open all rows for the full group.'):''}</div>`;
}

function feedPanel(){
 const hint=db.data.find(r=>r.url&&I.productKey(r.url))?.url||'';
 return `<details class="d-feed"><summary>${ic('refresh')} Monitor a connected product feed</summary>
 ${note('Requires a configured review provider. Checks run only while this page stays open. Each request sends the product URL to your provider. No alerts are sent automatically.')}
 <form class="d-picks" id="liveForm"><label class="d-field"><span>Listing</span><input type="url" name="url" required placeholder="Amazon or Flipkart product URL" value="${esc(hint)}"></label>
 <label class="d-field"><span>Check interval</span><select name="minutes"><option value="0">Once</option><option value="5">Every 5 minutes</option><option value="15">Every 15 minutes</option><option value="60">Hourly</option></select></label><button class="d-btn primary">Check feed</button></form>
 <div id="feedState" aria-live="polite"></div></details>`;
}
async function checkFeed(values){
 const info=I.productKey(values.url),delay=Number(values.minutes);
 if(!info||![0,5,15,60].includes(delay))throw Error('Use a full Amazon or Flipkart product link and a listed interval.');
 resetFeed();
 const task=feedTask,area=byId('feedState'),form=byId('liveForm');
 const stop=button('stopFeed','Stop checks','close');
 let previous=null;
 const update=async()=>{
   if(task!==feedTask||!area.isConnected)return;
   area.innerHTML=bar(note('Requesting a snapshot…'),stop);
   try{
     const data=await api('product',{url:info.url});
     if(task!==feedTask||!area.isConnected)return;
     const rows=data.rows,alerts=I.spikes(rows,limits.minimum,limits.multiple);
     liveSnapshot={rows,info};
     const time=new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'});
     const change=previous===null?'First check':(rows.length>previous?'+':'')+(rows.length-previous)+' rows since last check';
     const status=delay?'Next check in '+delay+' min':'Checked once';
     previous=rows.length;
     area.innerHTML=head(data.title||info.id,cap(status))+note('Updated at '+time+' · '+change)+
       metrics([['Reviews',fmt(rows.length)],['Flagged',fmt(rows.filter(r=>r.score>=50).length)],['Rating',labelStar(rows)],['Spikes',fmt(alerts.length)]])+
       (alerts.length?note(alerts[0].label+' · '+dateLabel(alerts[0].date)+' · '+qty(alerts[0].rows.length,'review')):note('No spike detected in this snapshot.'))+
       bar(button('importSnapshot','Preview as a new run','upload','primary'),delay?stop:'');
     if(delay)feedTimer=setTimeout(update,delay*60000);
   }catch(e){if(task===feedTask&&area.isConnected){resetFeed();area.innerHTML=bar(note(e.message),link('integrations','Connections','text'));}}
   finally{if(form.isConnected)form.querySelector('button').disabled=false;}
 };
 await update();
}
function monitor(){
 const alerts=observe().alerts,nav=pager(alerts.length,6);
 const alertList=alerts.slice(pageno*6,pageno*6+6).map(a=>`<div class="d-event">${bar(cap(a.label,a.star===1?'honey':''),dateLabel(a.date))}<h3>${esc(a.name)} · ${qty(a.rows.length,'review')}</h3>
 ${note(a.limited?'Fewer than three days of prior history. Check for a launch or promotion.':'Previous '+a.days+' days averaged '+a.baseline.toFixed(1)+' such reviews per day.')}
 ${bar(button('allRows','Inspect rows','search','text',pool(a.rows)),button('pdf','Build report','notes','text',pool(a.rows)),button('sendAlert','Send alert','bell','text',alerts.indexOf(a)))}</div>`).join('');
 return split(head('Activity alerts',cap(qty(alerts.length,'event')))+note('Based on the active import. Promotions, launches and service problems can cause real spikes.')+(alertList||block('No spikes detected','Use dated reviews with star ratings. Check field coverage and your threshold.',link('quality')))+nav,
 head('Detection settings')+`<form class="d-form" id="monitorForm">${input('Minimum reviews per day','minimum',limits.minimum,'number','required min="2" max="1000000"')}${input('Multiple of recent volume','multiple',limits.multiple,'number','required min="1" max="100" step=".5"')}<button class="d-btn primary">Apply thresholds</button></form>`+
 note('Each product is compared with the preceding 14 days, using at least one review a day as a baseline. Limited history uses the minimum alone.')+
 head('Notifications')+note('Review alerts here or send an individual summary to a configured channel. To monitor new activity, import a new snapshot or refresh a product feed.')+bar(link('integrations','Alert channels'),link('compareRuns')))+feedPanel();
}
function topics(){
 const rows=without?db.data.filter(r=>!flagged(r)):db.data;
 const ts=I.topicStats(rows).filter(t=>t[topicMode].length).sort((a,b)=>b[topicMode].length-a[topicMode].length);
 topicChoice=Math.min(topicChoice,Math.max(0,ts.length-1));const t=ts[topicChoice];
 return bar(...[['complaints','Complaints'],['positive','Strengths'],['all','All mentions']].map(([k,l])=>button('tone',l,'',k===topicMode?'active':'',k)),
 button('screen',without?'Excluding flagged':'Include flagged','filter',without?'active':''))+
 split(head('Topics',cap(qty(rows.length,'review')))+note('Complaints use 1–2 stars and strengths use 4–5. Unrated reviews use wording cues. A review may mention several topics.')+
 (ts.length?`<div class="d-gridlist">${columns(['Topic','Reviews','Change'])}${ts.map((v,i)=>`<button class="d-tablebtn ${t===v?'selected':''}" data-d="topic" data-v="${i}"><span><strong>${esc(v.name)}</strong><small>${pct(v[topicMode].length,rows.length)} of selection</small></span><b>${fmt(v[topicMode].length)}</b><span>${v.trend===null||topicMode!=='complaints'?'—':(v.trend>0?'+':'')+v.trend.toFixed(1)+' pp'}</span></button>`).join('')}</div>`:block('No topics in this filter','Try all mentions or include flagged reviews.'))+
 (t?.trend!=null&&topicMode==='complaints'?note('Change in complaint share, in percentage points, before versus from '+dateLabel(t.split)+'. Undated reviews are excluded from trends.'):''),
 t?head(t.name)+note(t.advice)+chart([['Complaints',t.complaints.length],['Strengths',t.positive.length],['All mentions',t.all.length]])+head('Source reviews',button('pdf','Report','notes','text',pool(t[topicMode])))+samples(t[topicMode]):head('Coverage')+link('quality'));
}
function simulate(){
 const rows=db.data;
 if(!simState)simState={filters:new Set(['threshold']),cut:db.threshold,custom:null};
 const opts=[['threshold','At or above the score threshold'],['dup','Duplicate text'],['reward','Incentive language'],['unknown','Explicitly unverified purchases'],['burst','One-star and five-star surges'],['similar','Similar wording groups']];
 if(simState.custom)opts.unshift(['selected','Selected investigation group']);
 return split(head('Rating impact')+note('Choose which reviews to exclude. Reviews matching multiple filters count once.')+'<div id="scenario"></div>',head('Scenario')+
 `<div class="d-form" id="rules">${opts.map(([k,t])=>`<label class="d-check"><input type="checkbox" value="${k}" ${simState.filters.has(k)?'checked':''}>${t}</label>`).join('')}
 <label>Rule threshold <output id="cutLabel">${simState.cut}</output><input id="cut" type="range" min="1" max="100" step="1" value="${simState.cut}"></label></div>`+
 bar(button('resetSim','Reset','refresh'),button('excluded','Inspect excluded','search','primary'))+note('A scenario uses the arithmetic mean of available ratings. It leaves the original run and analyst decisions unchanged.'));
}
let excluded=[];
function scenario(){
 const {filters:f,cut,custom}=simState;
 const extra=new Set(f.has('selected')?custom:[]);
 if(f.has('burst')||f.has('similar'))for(const g of observe().patterns)if((f.has('burst')&&g.star)||(f.has('similar')&&g.similarity))for(const row of g.rows)extra.add(row);
 const keep=[],rows=db.data;
 excluded=[];
 for(const r of rows){
   const skip=extra.has(r)||f.has('threshold')&&r.score>=cut||f.has('dup')&&r.tags.includes(signals[0])||f.has('reward')&&r.tags.includes(signals[1])||f.has('unknown')&&/^(no|false|0|unverified)$/i.test(r.verified);
   (skip?excluded:keep).push(r);
 }
 byId('cutLabel').value=cut;
 const before=average(rows),after=average(keep),delta=Number(after)-Number(before);
 byId('scenario').innerHTML=`<div class="d-pair"><div>All ratings<strong>${labelStar(rows)}</strong></div>${ic('right')}<div>Simulated<strong>${labelStar(keep)}</strong></div></div>`+
 metrics([['Retained',fmt(keep.length)],['Excluded',fmt(excluded.length)],['Change',Number.isFinite(delta)?(delta>0?'+':'')+delta.toFixed(2):'—']])+
 head('Rating distribution')+distribution(keep)+note(qty(keep.filter(r=>!r.rating).length,'unrated review')+' excluded from the average.');
}
function distribution(rows){return chart([5,4,3,2,1].map(i=>[i+' ★',rows.filter(r=>r.rating&&Math.round(r.rating)===i).length]));}
function replay(){
 const dates=I.names(db.data,'date').sort();
 if(!dates.length)return block('Add a timestamp column','Replay needs valid dates. Rows without a date are skipped.',link('bulk'));
 if(!dates.includes(activeDate))activeDate=dates[0];
 const at=dates.indexOf(activeDate),all=db.data.filter(r=>r.date&&r.date<=activeDate),today=all.filter(r=>r.date===activeDate);
 const volumes=I.group(db.data,'date'),stride=Math.ceil(dates.length/100);
 const values=[];
 for(let i=0;i<dates.length;i+=stride)values.push({d:dates[i],n:dates.slice(i,i+stride).reduce((a,b)=>a+volumes.get(b).length,0)});
 const max=Math.max(...values.map(x=>x.n));
 return split(head(dateLabel(activeDate),button('play',interval?'Pause':'Play','history','primary'))+metrics([['To date',fmt(all.length)],['Average',labelStar(all)],['Flagged',fmt(flagCount(all))]])+
 `<div class="d-hist">${values.map(x=>`<button title="${x.d} · ${x.n} reviews" aria-label="Jump to ${x.d}" data-d="date" data-v="${x.d}" style="height:${100*x.n/max}%" class="${x.d<=activeDate?'on':''}"></button>`).join('')}</div>
 <input type="range" aria-label="Review date" id="replayPos" value="${at}" min="0" max="${dates.length-1}"><div class="d-line">${dateLabel(dates[0])}<span>${dateLabel(dates.at(-1))}</span></div>`+note('Volume per '+(stride===1?'review date':stride+' review dates')+'. Flags use the completed run.'),
 head('On this date',cap(fmt(today.length)))+samples(today));
}
function integrity(){
 const items=db.data.map(r=>({r,why:I.integrity(r)})).filter(x=>x.why.length);
 const nav=pager(items.length,6);
 return split(head('Possible mismatches',cap(fmt(items.length)))+note('A customer may be comparing products. Inspect the text and the catalog before drawing conclusions.')+
 (items.length?items.slice(pageno*6,pageno*6+6).map(({r,why})=>`<div class="d-event">${bar(...why.map(t=>cap(t,'honey')))}${note([r.product,r.model,r.variant,r.launch].filter(Boolean).join(' · '))}${quote(r)}</div>`).join('')+nav:block('No mismatches found','Add product or category and optional model, variant and launch_date columns to increase coverage.',link('quality'))),
 head('Checks')+cards([['calendar','Launch date','A review appears before the recorded product launch.'],['layers','Model or variant','A listed model conflicts with the supplied variant or a model code in the review.'],['scan','Product type','Text refers to a different supported product category.']])+(items.length?button('pdf','Report mismatches','notes','primary',pool(items.map(x=>x.r))):''));
}
function quality(){
 const rows=db.data,fields=[['Review text','text'],['Rating','rating'],['Date','date'],['Product','product'],['Reviewer ID','reviewer'],['Seller','seller'],['Verified status','verified'],['Model','model'],['Evaluation label','truth']];
 const data=fields.map(([k,key])=>[k,rows.filter(x=>x[key]).length]);
 const langs=I.group(rows,r=>I.language(r.text));
 const checks=[['Timing',r=>r.date&&r.rating],['Shared reviewers',r=>r.reviewer&&(r.product||r.seller)],['Variant checks',r=>r.variant&&r.model],['Evaluation',r=>/^(1|0|true|false|suspicious|fake|genuine|real)$/i.test(r.truth)]];
 return metrics([['Valid rows',fmt(rows.length)],['Skipped',fmt(src().skipped)],['Core field coverage',pct(data.slice(0,6).reduce((n,a)=>n+a[1],0),6*rows.length),'First six columns below']])+
 split(head('Field coverage')+table(['Field','Filled','Missing','Coverage'],data.map(([name,n])=>[name,fmt(n),fmt(rows.length-n),pct(n,rows.length)])),
 head('Eligible rows')+chart(checks.map(([k,fn])=>[k,rows.filter(fn).length]))+head('Language clues')+chart([...langs].map(([k,v])=>[k,v.length]))+note('Language and script matching uses a limited dictionary. Mixed-language reviews need manual verification.')+btn('template','Download CSV template','export'));
}
function evaluation(){
 const s=I.modelStats(db.data);
 const pretty=n=>n===null?'—':(100*n).toFixed(1)+'%';
 const wrong=db.data.filter(r=>/^(fake|true|1|suspicious)$/i.test(r.truth)?r.score<50:/^(real|false|genuine|0)$/i.test(r.truth)&&r.score>=50);
 return (s.n?metrics(['accuracy','precision','recall','f1'].map(k=>[k==='f1'?'F1 score':k[0].toUpperCase()+k.slice(1),pretty(s[k])])):'')+split(
 head('Screening evaluation',cap(qty(s.n,'labeled row')))+(s.n?table(['Reference','Flagged','Unflagged'],[['Suspicious',s.tp,s.fn],['Genuine',s.fp,s.tn]])+note('Initial threshold of 50 points. Analyst edits are excluded. Undefined ratios are shown as a dash.')+(wrong.length?button('allRows','Inspect disagreements','search','',pool(wrong)):''):block('No usable labels','Add independently verified labels to evaluate your data.',link('bulk'))),
 head('Reference labels')+note('Map the label column during import. Use 1, true, suspicious or fake for positive examples and 0, false, genuine or real for negative examples.')+note('CG and OR describe how the text was written. They are excluded here. See Model performance for the generated-text classifier.')+bar(link('quality'),link('ml')));
}
async function compareRuns(){
 const runs=await bulkController.historyList();
 if(runs.length<2)return block('Choose two saved runs','Analyze at least two CSV files to compare their ratings, review patterns and complaint topics.',link('bulk','Import CSV','primary'));
 const list=runs.map(r=>[r.id,runTitle(r)]);
 return `<form id="compareForm" class="d-picks">${selectBox('baseRun','Earlier run',list,list[1][0])}${selectBox('nextRun','Later run',list,list[0][0])}<button class="d-btn primary">Compare runs</button></form><div id="comparison">${note('Select two files for the same time range or consecutive snapshots. Compare uses the initial screening results.')}</div>`;
}
async function compareNow(){
 const a=byId('baseRun').value,b=byId('nextRun').value,node=byId('comparison');
 if(a===b)return toast('Choose two different runs.');
 const ticket=++revision;node.innerHTML=note('Comparing reviews…');
 const [x,y]=await Promise.all([bulkController.restore(a,false),bulkController.restore(b,false)]);
 if(ticket!==revision||!node.isConnected)return;
 const code=r=>r.sourceId?'id:'+r.sourceId:JSON.stringify([r.normal,r.date,r.product,r.rating]);
 const ids=new Map();
 for(const r of x.rows)ids.set(code(r),(ids.get(code(r))||0)+1);
 const added=y.rows.filter(r=>{const k=code(r),n=ids.get(k);if(n)ids.set(k,n-1);return !n;});
 const flags=added.filter(r=>r.score>=50);
 const stats=[['Reviews',d=>fmt(d.rows.length)],['Flagged',d=>fmt(d.rows.filter(r=>r.score>=50).length)],['Retained share',d=>pct(d.rows.filter(r=>r.score<50).length,d.rows.length)],['Average',d=>labelStar(d.rows)],...signals.map(s=>[s,d=>fmt(d.rows.filter(r=>r.tags.includes(s)).length)])];
 const before=I.topicStats(x.rows),after=I.topicStats(y.rows);
 const topicNames=[...new Set([...after,...before].filter(t=>t.complaints.length).map(t=>t.name))];
 node.innerHTML=metrics([['New rows',fmt(added.length)],['New flags',fmt(flags.length)],['Missing from later run',fmt(x.rows.length-(y.rows.length-added.length))]])+split(
 head('Screening changes')+table(['Metric','Earlier','Later'],stats.map(([label,fn])=>[label,fn(x),fn(y)]))+note('Matched by review ID where available, otherwise normalized text, date, product and rating. Reviewer aliases are specific to each import.'),
 head('Complaint changes')+(topicNames.length?table(['Topic','Earlier','Later'],topicNames.map(n=>[esc(n),before.find(a=>a.name===n)?.complaints.length||0,after.find(a=>a.name===n)?.complaints.length||0])):note('No recognized topics.'))+
 (flags.length?bar(button('newFlags','Export new flags','export'),button('activate','Open later run','right','primary',b)):''));
 compareExport=flags;
}
let compareExport=[];

let rptText='',rptHTML='',summaryURL='',activeSource=null;
function brief(){
 const rows=focusRows||db.data.filter(r=>flagged(r));
 if(!rows.length)return block('No flagged rows selected','You can still prepare a report for the entire active dataset.',button('whole','Use all reviews','notes','primary'));
 const c=db.cases.find(x=>x.id===caseID);
 const id=c?.id||'CR-'+key().slice(0,8).toUpperCase()+'-'+rows[0].row+'-'+rows.length;
 activeReport={rows,id,c};
 const heading=c?.subject||src().name;
 const topics=signals.map(s=>[s,rows.filter(r=>r.tags.includes(s)).length]).filter(x=>x[1]);
 const selected=new Set(rows),remaining=db.data.filter(r=>!selected.has(r));
 const summary=[['Selected',fmt(rows.length)],['Sellers',fmt(I.names(rows,'seller').length)],['All ratings',labelStar(db.data)],['Without selection',labelStar(remaining)]];
 return bar(button('print','Print / PDF','notes','primary'),button('html','Save HTML','export'),button('reportCSV','Evidence CSV','layers'),button('share','Share summary','share'),button('whole','All rows','coins','text'),button('flagReport','Flagged only','flag','text'))+
 split(`<section id="paper"><div class="d-line"><strong class="d-word">Credora</strong>${cap(id)}</div><h2>${esc(heading)}</h2>${note(dateRange(rows))}${metrics(summary)}
 <h3>Investigation summary</h3>${note(qty(flagCount(rows),'review')+' flagged within the selected evidence. '+qty(I.names(rows,'reviewer').length,'reviewer alias')+' represented. Priority reflects screening signals and requires human verification.')}
 ${c?note(c.reason)+note('Status · '+c.status)+c.evidence.map(e=>note(e)).join('')+c.notes.map(e=>note(e)).join(''):''}
 ${topics.length?chart(topics):note('No local wording signals.') }
 ${head('Review excerpts',button('allRows','Inspect all','layers','text',pool(rows)))}${rows.slice(0,6).map((r,i)=>quote(r,rows[i===0?1:0])).join('')}</section>`,
 head('Report options')+note('Print or save a snapshot with the first 30 reviews. The evidence CSV contains every selected row. Verify the excerpts and remove personal information before sharing.')+
 `<label class="d-field">Analyst observations<textarea rows="6" id="opinion" placeholder="What did you check? What still needs verification?">${esc(c?.observations||'')}</textarea></label>
 <label class="d-field">Recommended action<select id="nextStep">${['Verify original review context','Compare with sales or launch activity','Request a second opinion','Monitor the next import','No further action'].map(x=>option(x,c?.next)).join('')}</select></label>
 <label class="d-check"><input type="checkbox" id="mask" checked> Mask email and phone patterns in report text</label>
 <details class="d-proof"><summary>${ic('plus')} Attach a screenshot</summary>
 <p class="d-note">Included in this PDF or HTML export only. Crop or redact private information first. Text masking does not apply to images, links or CSV files.</p>
 <input type="file" id="proofFile" aria-label="Supporting screenshot" accept="image/png,image/jpeg,image/webp"><div id="proofPreview"></div>
 </details>`+
 (c?bar(button('saveNotes','Save observations','check','primary'),btn('case','View case','case','soft',c.id)):button('case','Save as a case','case','primary',pool(rows)))+
 note('Shared summaries contain aggregate counts only. Dates, links, product names, notes and review text are omitted.')+link('cases','Audit cases','text'));
}
let lastAnswer=null;
function assistant(){
  const prompts=['Which reviews were flagged?','Find similar reviews or campaigns','Summarize complaints','What is the adjusted rating?','Check for unusual spikes'];
  return split(head('Ask about your reviews',cap('On device'))+
    note('Answers use the selected dataset and active filters. Open a cited row to check the evidence.')+
    '<form id="askForm" class="d-form"><label>Question<textarea rows="3" name="question" maxlength="2000" required placeholder="Which sellers have the most flagged reviews?">'+esc(lastAnswer?.question||'')+'</textarea></label><div class="d-row"><button class="d-btn primary">'+ic('ai')+'Ask Credora</button>'+link('ai','Open chat')+'</div></form>'+
    '<div id="askResult" aria-live="polite">'+(lastAnswer?.html||'')+'</div>',
    head('Suggested questions')+prompts.map(p=>button('ask',p,'right','text',p)).join('')+
    (db.data.length?bar(link('quality'),link('campaigns')):bar(link('bulk','Import CSV','primary'),link('lookup','Paste reviews'))));
}
function respond(question){
  const q=question.trim();
  if(!q)return;
  const match=answer(q);
  const html=match?head('Answer')+'<p class="d-answer">'+esc(match.text)+'</p>'+group(match.actions):
    !scoped().length?block('No reviews in scope','Import reviews or change your dashboard filters.',link('bulk')):
    block('Try the chat for this question','Ask about flags, wording, dates, complaints, sellers or ratings here.',link('ai','Open chat'));
  lastAnswer={question:q,html};
  byId('askResult').innerHTML=html;
}
function answer(question){
 const text=question.toLowerCase(),rows=scoped();if(!rows.length||/^(check|analyze|review):/i.test(text))return null;
 const context=rows.filter(r=>(r.seller?.length>=3&&text.includes(r.seller.toLowerCase()))||(r.product?.length>=3&&text.includes(r.product.toLowerCase())));
 const selected=context.length?context:rows;
 const report=(body,items,route)=>{
   return {text:body+'\n\n'+src().name+' · '+qty(selected.length,'review')+' in scope'+(items.length?'\nExamples from the current selection':''),
   actions:items.slice(0,4).map(r=>btn('cite','Row '+fmt(r.row),'notes','tiny',key()+':'+r.row)).join('')+go(route,'Explore','soft')};
 };
 if(/campaign|group|network|duplicate|similar|coordinat|linked/.test(text)){
   const patterns=I.inspect(selected,limits.minimum,limits.multiple).patterns;
   const list=patterns.filter(g=>/network|linked/.test(text)?g.entities:/similar|duplicate/.test(text)?g.similarity:true);
   const g=list[0];
   return report(qty(list.length,'pattern')+' found.'+(g?' The first group contains '+qty(g.rows.length,'review')+' · '+g.clues.join(' · ')+'. Check timing and product context before escalating.':' Check the available columns and coverage.'),g?.rows||[],'campaigns');
 }
 if(/complaint|issue|problem|strength|battery|packaging|customers|negative|improve/.test(text)){
   const keep=/excluding|without|remov|after|remain/.test(text)?selected.filter(r=>!flagged(r)):selected;
   const k=text.includes('strength')?'positive':'complaints';
   const topics=I.topicStats(keep).filter(t=>t[k].length).sort((a,b)=>b[k].length-a[k].length);
   const t=topics.find(t=>text.includes(t.name.split(' ')[0].toLowerCase()))||topics[0];
   return report(t?qty(keep.length,'review')+' considered. '+topics.slice(0,4).map(t=>t.name+' · '+t[k].length).join('\n')+'\n'+t.advice:'No matching topics. Try a larger selection.',t?.[k]||[],'insights');
 }
 if(/spike|surge|bomb/.test(text)){
   const a=I.spikes(selected,limits.minimum,limits.multiple);
   return report(qty(a.length,'activity alert')+(a.length?'. Latest · '+a[0].name+' on '+a[0].date+' with '+qty(a[0].rows.length,a[0].star+'-star review'):' based on the available dates.'),a[0]?.rows||[],'monitor');
 }
 if(/seller|merchant/.test(text)&&!/cashback|incentiv|reward|voucher/.test(text)){
   const ranked=byRisk(selected,'seller').sort((a,b)=>b.count-a.count);
   return report(ranked.length?ranked.slice(0,3).map(r=>r.name+' · '+r.count+' flagged out of '+r.n).join('\n'):'Map a seller column to compare sellers.',ranked[0]?.items.filter(r=>flagged(r))||[],'sellers');
 }
 if(/cashback|incentiv|reward|voucher|flag|suspicious|fake/.test(text)){
   const incentive=/cashback|incentiv|reward|voucher/.test(text);
   const result=selected.filter(r=>incentive?r.tags.includes(signals[1]):flagged(r));
   return report(qty(result.length,'review')+' matched '+(incentive?'the incentive check':'the screening threshold')+'. A flag is a prompt to inspect the evidence.',result,'flagged');
 }
 if(/rating|summary|overview|star|average/.test(text)){
   const kept=selected.filter(r=>!flagged(r));
   return report('Average rating · '+labelStar(selected)+'\nAfter excluding flagged rows · '+labelStar(kept)+'\n'+qty(selected.length-kept.length,'flagged review')+'. This is an arithmetic simulation.',selected.filter(r=>flagged(r)),'impact');
 }
 return null;
}
function makeReport(){
 const {rows,id,c}=activeReport,mask=byId('mask').checked;
 const attachment=byId('proofImage')?.getAttribute('src')||'';
 const days=[...I.group(rows,'date')].sort(([a],[b])=>b.localeCompare(a)).slice(0,8).reverse();
 const clean=t=>mask?String(t).replace(/[\w.+-]+@[\w.-]+\.\w+/g,'[email]').replace(/(?:\+?\d[ ()-]*){8,}/g,'[phone]'):String(t);
 const md=t=>esc(clean(t));
 const selected=new Set(rows);
 const body=`<section><header><strong>Credora</strong><span>${esc(id)}</span></header><h1>Review evidence</h1><h2>${md(c?.subject||src().name)}</h2><small>${dateRange(rows)} · Prepared ${bulkDate(Date.now())}</small>
 <h2>Overview</h2><p>${qty(rows.length,'review')} selected from ${fmt(db.data.length)}. ${fmt(flagCount(rows))} selected for inspection by the current screening and decision rules. The full dataset averages ${labelStar(db.data)}. Without this selection the arithmetic average is ${labelStar(db.data.filter(r=>!selected.has(r)))}.</p>
 ${signals.map(s=>[s,rows.filter(r=>r.tags.includes(s)).length]).filter(x=>x[1]).map(([s,n])=>`<p>${esc(s)} · ${fmt(n)}</p>`).join('')}
 ${c?'<h2>Case history</h2><p>'+md([c.status,c.reason,...c.notes,...c.evidence,c.resolution].filter(Boolean).join('\n'))+'</p>':''}
 <h2>Analyst observations</h2><p>${md(byId('opinion').value||'No notes added.')}</p><p>Next step · ${esc(byId('nextStep').value)}</p>
 ${days.length?'<h2>Recent activity</h2><p>'+days.map(([d,r])=>esc(dateLabel(d))+' · '+qty(r.length,'review')+' · '+qty(flagCount(r),'flagged row')).join('<br>')+'</p>':''}
 ${attachment.startsWith('data:image/jpeg;base64,')?'<h2>Supporting screenshot</h2><img alt="Supporting screenshot" style="max-width:100%;max-height:80vh" src="'+esc(attachment)+'">':''}
 <h2>Supporting reviews</h2><p>Showing ${Math.min(30,rows.length)} of ${fmt(rows.length)} selected rows. Inspect the original evidence before taking any action.</p>
 ${rows.slice(0,30).map((r,i)=>`<article><b>Row ${r.row} · ${md(r.sourceId||r.id)} · ${r.rating||'—'} ★ · ${md(r.timestamp||r.date||'Undated')}</b>
 <p>${md([r.reviewer,r.seller,r.product].filter(Boolean).join(' · '))}</p><blockquote>${markQuote(clean(r.text),rows[i?0:1])}</blockquote>
 <small>${md([...r.tags,...I.integrity(r),r.decision,r.note].filter(Boolean).join(' · ')||'No wording signals')}${sourceLink(r)}</small></article>`).join('')}</section>`;
 rptHTML='<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Credora · '+esc(id)+'</title><style>body{font:16px/1.5 Arial;color:#101d19;max-width:860px;margin:auto;padding:32px;overflow-wrap:anywhere}header{display:flex;align-items:center;justify-content:space-between;padding-bottom:20px;border-bottom:3px solid #005538}strong{color:#005538;font-size:28px}p,blockquote{white-space:pre-wrap}article{break-inside:avoid;padding:20px 0;border-top:1px solid #cddbd4}small{color:#51655e}mark{background:#ffedaf}blockquote{margin:12px 0}h2{break-after:avoid}a{color:#005538}</style>'+body+'</html>';
 return rptHTML;
}
function redacted(){
 const {rows}=activeReport;
 const data={count:rows.length,flagged:flagCount(rows),rated:rows.filter(r=>r.rating).length,mean:average(rows),signals:signals.map(s=>rows.filter(r=>r.tags.includes(s)).length)};
 const linkURL=new URL('share.html',base);linkURL.hash=btoa(JSON.stringify(data));summaryURL=linkURL.href;
 show('Share summary',hint('Only the counts and mean rating shown below are included. Anyone with this link can read them. A local link works only on this computer. For others, download a portable summary.')+
 metrics([['Selected',fmt(data.count)],['Flagged',fmt(data.flagged)],['Rated',fmt(data.rated)],['Mean',data.mean]])+chart(signals.map((s,i)=>[s,data.signals[i]]))+
 group(button('copySummary','Copy link','link')+button('saveSummary','Save summary','export','primary')));
 rptText=`<!doctype html><html lang="en"><meta charset="utf-8"><title>Credora summary</title><style>body{max-width:720px;margin:5vh auto;padding:24px;color:#003e2b;font:18px/1.6 Arial}li{border-bottom:1px solid #ccc;padding:10px}</style><h1>Credora · Review summary</h1><p>${data.flagged} flagged out of ${data.count} reviews. Average ${data.mean} ★ across ${data.rated} ratings.</p><ul>${signals.map((s,i)=>'<li>'+s+' · '+data.signals[i]+'</li>').join('')}</ul><p>Patterns can overlap. Screening cannot prove authenticity.</p></html>`;
}
function beginCase(rows){
 const notes=byId('opinion')?.value||'',next=byId('nextStep')?.value||'';
 form('Open investigation',input('Case name','name',rows[0]?.product||src().name,'text','required maxlength="120"')+
 area('Reason','reason',qty(rows.length,'review')+' selected · '+dateRange(rows)+'\n'+signals.filter(s=>rows.some(r=>r.tags.includes(s))).join(' · '))+
 select('Priority','priority',priorities,'Medium'),'Save case',v=>{
   if(!v.name.trim()||!v.reason.trim())return fail('Enter a case name and reason.');
   if(session.role==='Viewer')return fail('This role cannot create a case.');
   mutate('/cases',{subject:v.name,reason:v.reason,priority:v.priority,review:rows[0]?.id||'',
     rowNumbers:rows.map(r=>r.row),observations:notes,next},s=>openReport(rows,s.ref));
 },btn('close','Cancel'));
}

async function api(endpoint,payload,timeout=45000){
 if(onFile)throw Error('Start the Credora server and open http://127.0.0.1:4181 to use this integration.');
 const res=await fetch(router.base+'/api/'+endpoint,{method:payload?'POST':'GET',headers:{'X-Credora-Chat':'1','X-Account':accountId,'X-Workspace':String(session.owner),'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(timeout),redirect:'error'});
 if(!res.headers.get('content-type')?.includes('json'))throw Error('Start the Credora server to use this integration.');
 const data=await res.json();if(!res.ok)throw Error(data.error||data.detail||'Service unavailable.');return data;
}
const inputURL=()=>`<form id="urlForm" class="d-url">${ic('link')}<label><strong>Product URL</strong><input name="url" type="url" placeholder="Paste an Amazon or Flipkart product link" aria-label="Product URL" required value="${esc(selectedURL)}"></label><button class="d-btn primary">Analyze product ${ic('right')}</button></form>`;
function product(){
 const list=[...I.group(db.data,r=>r.product||r.url)];
 return inputURL()+'<div id="urlResult">'+split(head('Products in this run',list.length?button('paste','Paste reviews','plus','text'):cap('0'))+(list.length?selectBox('chooseProduct','Choose a product',[['','Select a product'],...list.map(([n,v])=>[n,n+' · '+fmt(v.length)])],selectedItem)+
 '<div id="productResult">'+(selectedItem?productSummary(selectedItem,list.find(x=>x[0]===selectedItem)?.[1]||[]):'')+'</div>':
 `<div class="d-start small">${art()}<h2>Start with a listing</h2>${note('Match a product link against your own reviews, import an export or use a connected review feed.')}${bar(link('bulk','Import CSV','primary'),button('paste','Paste reviews','notes'))}</div>`),
 head('Review sources')+cards([['link','Match your dataset','Use a product_url, ASIN or Flipkart product ID in your CSV.'],['layers','Browser extension','Capture reviews visible on a listing with the included Credora extension.'],['refresh','Connected provider','Use your own review feed for direct lookups and updated snapshots.']])+bar(button('capture','Extension guide','info','text'),link('integrations','Connections','text')) )+'</div>';
}
function productSummary(name,rows){
 if(!rows.length)return note('No review data for this product.');
 const filtered=rows.filter(r=>providerProduct?r.score<50:!flagged(r)),alerts=I.spikes(rows,limits.minimum,limits.multiple);
 const topics=I.topicStats(filtered).filter(t=>t.complaints.length).slice(0,5);
 const verified=rows.filter(r=>/^(yes|true|1|verified|verified purchase|certified buyer)$/i.test(r.verified)).length;
 const negative=rows.filter(r=>/^(no|false|0|unverified)$/i.test(r.verified)).length;
 const other=[...I.group(db.data,'product')].filter(([p])=>p!==name&&p!==rows[0].product).slice(0,5);
 return `<div class="d-product">${providerProduct?.image?'<img alt="" referrerpolicy="no-referrer" src="'+esc(providerProduct.image)+'">':''}<div><h2>${esc(name)}</h2>${note([providerProduct?.price,I.names(rows,'seller').slice(0,3).join(', '),dateRange(rows)].filter(Boolean).join(' · '))}</div></div>`+
 metrics([['Reviews',fmt(rows.length)],['Flagged',pct(rows.length-filtered.length,rows.length)],['Average',labelStar(rows)],['After screening',labelStar(filtered)]])+
 head('Rating distribution')+distribution(rows)+note('Verified · '+verified+'   /   Unverified · '+negative+'   /   Unknown · '+(rows.length-verified-negative))+
 head('Most reported issues')+(topics.length?chart(topics.map(t=>[t.name,t.complaints.length])):note('No recognized complaints in the retained reviews.'))+
 head('Activity')+note(qty(alerts.length,'spike')+' · '+qty(rows.filter(r=>I.integrity(r).length).length,'possible mismatch'))+
 chart([...I.group(rows,'date')].sort(([a],[b])=>a.localeCompare(b)).slice(-7).map(([d,items])=>[d,items.length]))+
 (other.length?head('Other products in this run')+table(['Product','Reviews','Average'],other.map(([p,v])=>[esc(p),v.length,labelStar(v)])):'')+
 (providerProduct?bar(button('saveProduct','Import for full analysis','upload','primary')):bar(button('allRows','Inspect reviews','search','text',pool(rows)),button('pdf','Prepare report','notes','text',pool(rows))));
}
function showMatch(info,rows){
 activeSource=info;
 byId('urlResult').innerHTML=split(productSummary(providerProduct?.title||rows[0].product||info.id,rows),head('Review source')+note(info.site+' · '+info.id)+note(providerProduct?'Connected review feed. Import these rows to save a copy.':'Matched against '+src().name+'. Only the uploaded rows are included.')+
 bar(providerProduct?'':button('feed','Refresh from provider','refresh'),button('paste','Paste a new batch','plus'))+head('Examples')+(providerProduct?rows.slice(0,3).map(r=>`<article class="d-quote">${cap(r.rating?r.rating+' ★':'Unrated','honey')}<p dir="auto">${esc(r.text)}</p>${sourceLink(r)}</article>`).join(''):samples(rows,3)));
}
function productReport(info,data){
 const detail=[data.brand,data.price,data.rawRating!=null?data.rawRating+' ★':'',
  data.totalReviews!=null?fmt(data.totalReviews)+' ratings':'',
  data.sampledReviews!=null?fmt(data.sampledReviews)+' sampled':''].filter(Boolean).join(' · ');
 const signals=(data.signals||[]).map(s=>[esc(s.name),esc(s.status==='pass'?'Pass':s.status==='warn'?'Watch':s.status==='flag'?'Flagged':'Info'),esc(s.detail||'')]);
 const dist=(data.dist||[]).map(d=>[esc(Number(d.star)+' ★'),esc((Number(d.raw)||0)+'%')]);
 const auth=data.breakdown?[['Authentic',(Number(data.breakdown.authentic)||0)+'%'],['Suspicious',(Number(data.breakdown.suspicious)||0)+'%']]:[];
 return [
  head(data.title||info.id)+note(detail||(info.site+' · '+info.id)),
  metrics([['Trust score',data.trustScore==null?'—':data.trustScore+'/100'],['Grade',data.grade||'—'],
   ['Ratings',data.totalReviews!=null?fmt(data.totalReviews):'—'],['Sampled',data.sampledReviews!=null?fmt(data.sampledReviews):'—']]),
  data.verdictTitle?note(data.verdictTitle+(data.verdictDesc?' — '+data.verdictDesc:'')):'',
  auth.length?head('Authenticity')+table(['Verdict','Share'],auth.map(r=>[esc(r[0]),esc(r[1])])):'',
  dist.length?head('Rating distribution')+table(['Stars','Share'],dist):'',
  signals.length?head('Signals')+table(['Signal','Status','Detail'],signals):'',
  (data.pros&&data.pros.length)?head('Pros')+table(['Pros'],data.pros.map(p=>[esc(p)])):'',
  (data.cons&&data.cons.length)?head('Cons')+table(['Cons'],data.cons.map(p=>[esc(p)])):'',
  (data.samples&&data.samples.length)?head('Sample reviews')+data.samples.map(r=>`<article class="d-quote"><p dir="auto">${esc(r.text)}</p></article>`).join(''):'',
  note('Live analysis · '+(data.source||'Amazon')),
  bar(button('paste','Paste reviews instead','notes','text'))
 ].filter(Boolean).join('');
}
async function lookup(text,force=false){
 const info=I.productKey(text.trim()),area=byId('urlResult');
 if(!info)return toast('Paste the full product URL with an Amazon ASIN or Flipkart product ID.');
 selectedURL=info.url;activeSource=info;providerProduct=null;
 const local=db.data.filter(r=>{
  const source=I.productKey(r.url);
  return source?source.id===info.id&&source.site===info.site:String(r.product).toUpperCase()===info.id;
 });
 if(local.length&&!force)return showMatch(info,local);
 const rev=++revision;
 area.innerHTML=note('Checking available review sources…');
 let report=null,provider=null;
 try{ report=await api('analyze',{url:info.url}); }
 catch(e){ try{ provider=await api('product',{url:info.url}); }catch(e2){} }
 if(rev!==revision||!area.isConnected)return;
 if(report){area.innerHTML=productReport(info,report);return;}
 if(provider&&provider.rows?.length){providerProduct=provider;showMatch(info,provider.rows);return;}
 area.innerHTML=split(head(info.site+' · '+info.id)+note('No live listing or review feed is available for this product.')+pasteForm(info),head('Other ways to continue')+cards([['upload','Import an export','Match a product URL or ASIN column to connect the link to saved reviews.'],['scan','Capture visible reviews','Open the listing in your browser and use the included extension to export a CSV.']])+bar(link('bulk','Import CSV','primary'),button('capture','Extension guide','help'),link('integrations','Connections','text')));
}
function pasteForm(info){
 return `<form id="pasteReviews" class="d-form">${input('Product name or ID','product',info?.id||'','text','maxlength="200" required')}
 <label>Reviews<textarea required name="reviews" rows="8" placeholder="One review per line. Optionally start each line with 1–5 followed by | and the review text."></textarea></label>
 <button class="d-btn primary">Preview rows ${ic('right')}</button></form>`;
}
function prepareRows(rows,name){
 const mapping={text:'text',rating:'rating',product:'product',seller:'seller',timestamp:'timestamp',marketplace:'market',verified_purchase:'verified',product_url:'url',review_id:'sourceId',review_url:'sourceURL',reviewer_id:'reviewer',variant:'variant',model:'model',launch_date:'launch',category:'category'};
 const fields=Object.keys(mapping).filter(k=>k==='text'||rows.some(r=>String(r[mapping[k]]??'').length));
 const lines=rows.map(r=>fields.map(k=>r[mapping[k]]).map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(','));
 const file=new File([[fields.join(','),...lines].join('\r\n')],name.replace(/[^\p{L}\p{N}._-]+/gu,'-').slice(0,100)+'.csv',{type:'text/csv'});
 if(page!=='bulk')navigate('bulk');previewCSV(file);
}
function images(){
 return split(head('Read a screenshot')+note('Windows OCR or Tesseract reads the review on your computer. Check the extracted text before you analyze it.')+
 `<label class="d-upload">${ic('scan')}<strong>Choose a screenshot</strong><small>PNG or JPEG · Up to 5 MB</small><input id="shot" type="file" accept="image/png,image/jpeg"></label>
 <div id="ocrStatus" role="status"></div><label class="d-field">Review text<textarea id="extraction" rows="6" placeholder="You can also paste text from your screenshot."></textarea></label>`+button('useText','Analyze review','right','primary'),
 head('Compare photos')+note('Select two or more customer photos to find similar compositions. Only image fingerprints are compared. Confirm possible matches visually.')+
 `<label class="d-upload">${ic('layers')}<strong>Choose review photos</strong><small>2–40 images · JPEG, WebP or PNG</small><input type="file" accept="image/jpeg,image/png,image/webp" multiple id="photos"></label><div id="photoMatches" role="status"></div>`);
}
async function proof(file){
 const preview=byId('proofPreview'),ticket=++shotTask;
 preview.replaceChildren();
 if(!file)return;
 if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>10000000)return toast('Choose a PNG, JPEG or WebP image below 10 MB.');
 preview.textContent='Preparing image…';
 try{
   const image=await createImageBitmap(file);
   if(!preview.isConnected||ticket!==shotTask){image.close();return;}
   const c=document.createElement('canvas'),scale=Math.min(1,1600/Math.max(image.width,image.height));
   c.width=Math.max(1,Math.round(image.width*scale));c.height=Math.max(1,Math.round(image.height*scale));
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,0,0,c.width,c.height);image.close();
   preview.innerHTML='<img id="proofImage" alt="Attached screenshot">'+button('removeProof','Remove image','close','text');
   byId('proofImage').src=c.toDataURL('image/jpeg',.9);
 }catch{preview.textContent='Could not read this image.';}
}
async function recognize(file){
 const info=byId('ocrStatus'),field=byId('extraction');
 if(!/^(image\/png|image\/jpeg)$/.test(file.type)||file.size>5242880)return toast('Use a PNG or JPEG under 5 MB.');
 info.textContent='Reading text…';
 try{
   const res=await fetch(router.base+'/api/ocr',{method:'POST',headers:{'Content-Type':file.type,'X-Credora-Chat':'1','X-Account':accountId,'X-Workspace':String(session.owner)},body:file,signal:AbortSignal.timeout(35000)});
   if(!res.headers.get('content-type')?.includes('json'))throw Error('Check the local server and screenshot reader in Integrations.');
   const result=await res.json();if(!res.ok)throw Error(result.error);
   field.value=result.text;info.textContent='Check the recognized text for errors.';
 }catch(e){info.textContent=onFile?'Start the included local server for OCR.':e.message;}
}
async function matchPhotos(files){
 const field=byId('photoMatches');if(files.length<2||files.length>40)return toast('Choose 2–40 images.');
 field.textContent='Comparing photos…';captured.forEach(x=>URL.revokeObjectURL(x.preview));captured=[];
 const cn=document.createElement('canvas');cn.width=9;cn.height=8;
 const ctx=cn.getContext('2d',{willReadFrequently:true}),pairs=[];
 try{
  for(const file of files){
    if(file.size>10000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error('Use PNG, WebP or JPEG images below 10 MB.');
    const image=await createImageBitmap(file);if(!field.isConnected){image.close();return;}
    ctx.drawImage(image,0,0,9,8);image.close();
    const data=ctx.getImageData(0,0,9,8).data;
    const light=i=>data[i*4]*.299+data[i*4+1]*.587+data[i*4+2]*.114;
    const hash=Array.from({length:64},(_,i)=>{const j=i+Math.floor(i/8);return +(light(j)>light(j+1));});
    const entry={name:file.name,preview:URL.createObjectURL(file),hash};
    for(const other of captured){
      const d=I.distance(entry.hash,other.hash);
      if(d<=8)pairs.push({a:entry,b:other,d});
    }
    captured.push(entry);
  }
  field.innerHTML=note(qty(pairs.length,'possible match')+' across '+captured.length+' images. Up to 20 closest pairs shown.')+
    pairs.sort((a,b)=>a.d-b.d).slice(0,20).map(p=>`<div class="d-event">${bar(...[p.a,p.b].map(x=>`<figure><img src="${x.preview}" alt=""><figcaption>${esc(x.name)}</figcaption></figure>`))}${note(p.d+' of 64 fingerprint bits differ.')}</div>`).join('');
 }catch(e){field.textContent=e.message;}
}
function playground(){
 return split(head('POST /api/screen')+note('Run local wording and duplicate checks on up to 1,000 reviews. Bulk analysis also applies the trained classifier. The playground does not save requests.')+
 `<form id="tryAPI" class="d-form"><label>Request JSON<textarea class="d-code" id="requestJSON" required rows="11" placeholder='{"reviews":[{"text":"…","rating":5}]}'>{"reviews":[]}</textarea></label><button class="d-btn primary">Run request ${ic('send')}</button></form>
 <pre class="d-code" id="responseJSON" aria-live="polite">The response will appear here.</pre>`,
 head('Request format')+cards([['notes','reviews','An array of objects with a nonempty text field. The rating field is optional and accepts 1 to 5.'],['layers','Additional fields','Use seller, product, reviewer_id, timestamp, verified_purchase and model for context.'],['lock','Local access','Sign in to Credora. Use Content-Type application/json and X-Credora-Chat set to 1.']])+bar(button('schema','Insert example','plus'),link('integrations')));
}
async function integrations(){
 const config=await api('capabilities').catch(()=>({}));
 const status=t=>cap(t?'Configured':'Setup needed',t?'':'neutral');
 return split(head('Data connections')+
 [['Product feed',config.product,'Use CREDORA_FEED_URL to connect a compatible review provider. Product URLs are sent only to that configured feed.'],
 ['Wafer AI',config.ai,'Optional GLM-5.3-Flash for chat and translation. Set WAFER_API_KEY on the server.'],
 ['Screenshot reading',config.ocr,config.ocrEngine?'Local text recognition with '+config.ocrEngine+'.':'Install a Windows OCR language or configure Tesseract.'],
 ['Webhook',config.webhook,'Set CREDORA_WEBHOOK_URL to deliver selected summaries.'],
 ['Telegram',config.telegram,'Configure TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID.'],
 ['Email',config.email,'Set RESEND_API_KEY, CREDORA_EMAIL_FROM and CREDORA_EMAIL_TO.']].map(([t,b,s])=>'<div class="d-event">'+head(t,status(b))+note(s)+'</div>').join(''),
 head('Local workspace')+note(config.local?'Connected to the local server. Status indicates configuration, not a live provider test.':'Start the Credora server for optional integrations. File analysis works without a provider.')+
 cards([['lock','Your data','Server keys stay out of JavaScript sent to the browser. Reports and uploaded reviews are stored on this device.'],['bell','Delivery','External summaries require an explicit send action. Import a fresh CSV to check new activity.']])+bar(link('lookup'),link('apiLab'),button('capture','Extension guide','help','text')));
}

async function act(name,v){
 const list=pools[Number(v)];
 switch(name){
   case 'stopFeed':resetFeed();byId('feedState').innerHTML=note('Checks stopped.');byId('liveForm').querySelector('button').disabled=false;break;
   case 'importSnapshot':if(liveSnapshot)prepareRows(liveSnapshot.rows,liveSnapshot.info.id);break;
   case 'ask':byId('askForm').elements.question.value=v;respond(v);break;
   case 'pickRun':navigate('datasets');break;
   case 'activate':{
     const index=datasets.findIndex(d=>String(d.id)===v);
     if(index>=0)await activate(index);
     else toast('Reload the workspace to open this dataset.');
     break;
   }
   case 'results':await bulkController.openRun(v,'fromDatasets');break;
   case 'page':pageno=+v;refresh();main.scrollTop=0;break;
   case 'pick':picked=+v;refresh();if(innerWidth<901)main.querySelector('.d-split aside').scrollIntoView({block:'start'});break;
   case 'allRows':rowDialog(list);break;
   case 'listPage':{const [key,n]=v.split(':');rowDialog(pools[key],+n);break;}
   case 'reviewer':entity('reviewer',v);break;
   case 'pdf':openReport(list);break;
   case 'case':beginCase(list);break;
   case 'tone':topicMode=v;topicChoice=0;refresh();break;
   case 'topic':topicChoice=+v;refresh();if(innerWidth<901)main.querySelector('.d-split aside').scrollIntoView({block:'start'});break;
   case 'screen':without=!without;refresh();break;
   case 'simulateGroup':simState={cut:50,custom:list,filters:new Set(['selected'])};navigate('impact');break;
   case 'resetSim':simState=null;refresh();break;
   case 'excluded':if(excluded.length)rowDialog(excluded);else toast('No reviews were excluded.');break;
   case 'date':activeDate=v;clearInterval(interval);interval=null;paint(replay());break;
   case 'play':{
     if(interval){clearInterval(interval);interval=null;paint(replay());break;}
     const dates=I.names(db.data,'date').sort();if(activeDate===dates.at(-1))activeDate=dates[0];
     interval=setInterval(()=>{
       const i=dates.indexOf(activeDate);
       if(i>=dates.length-2){clearInterval(interval);interval=null;}
       activeDate=dates[Math.min(i+1,dates.length-1)];pools=[];paint(replay());
     },1000);
     paint(replay());break;
   }
   case 'newFlags':csv('Credora-new-flags',compareExport.map(r=>({row:r.row,id:r.sourceId,text:r.text,rating:r.rating,date:r.date,signals:r.tags.join(' | ')})));break;
   case 'whole':openReport(db.data);break;
   case 'flagReport':openReport(null);break;
   case 'removeProof':byId('proofFile').value='';proof(null);break;
   case 'saveNotes':{
     const report=activeReport;
     await mutate('/cases/'+report.c.id,{action:'report',observations:byId('opinion').value,next:byId('nextStep').value},()=>{
       report.c=db.cases.find(c=>c.id===report.id);toast('Observations saved.');
     },'PATCH');
     break;
   }
   case 'print':{
     const doc=makeReport(),win=window.open('','_blank');
     if(!win)return toast('Allow the print window or save an HTML copy.');
     win.document.open();win.document.write(doc);win.document.close();win.focus();await Promise.all([...win.document.images].map(img=>img.decode().catch(()=>{})));if(!win.closed)win.print();break;
   }
   case 'html':download('Credora-'+activeReport.id+'.html',makeReport(),'text/html;charset=utf-8');break;
   case 'reportCSV':csv('Credora-'+activeReport.id,activeReport.rows.map(r=>({row:r.row,review_id:r.sourceId||r.id,url:r.sourceURL,timestamp:r.timestamp||r.date,reviewer:r.reviewer,product:r.product,seller:r.seller,rating:r.rating,text:r.text,score:r.score,signals:r.tags.join(' | '),decision:r.decision,notes:r.note})));break;
   case 'share':redacted();break;
   case 'saveSummary':download('Credora-summary.html',rptText,'text/html;charset=utf-8');break;
   case 'copySummary':await copyMessage(summaryURL);break;
   case 'paste':{
     byId('urlResult').innerHTML=split(head('Paste reviews')+pasteForm(activeSource),
       head('Formatting')+cards([['notes','One review per line','Separate reviews with a line break. Blank lines are skipped.'],['star','Optional star rating','Start a line with a rating from 1 to 5 followed by a vertical bar ( | ).'],['check','Preview before saving','Confirm your columns and check skipped rows before starting a new run.']])+bar(link('bulk','Import a CSV','text'),button('cancelPaste','Back','close','text')));
     byId('pasteReviews').elements.product.focus();break;
   }
   case 'cancelPaste':activeSource=null;providerProduct=null;refresh();break;
   case 'feed':await lookup(activeSource.url,true);break;
   case 'saveProduct':prepareRows(providerProduct.rows,activeSource.id);break;
   case 'capture':show('Credora browser extension',hint('Open Manage extensions in a Chromium browser. Enable developer mode and choose Load unpacked. Select the extension folder in Desktop / Credora.')+hint('Open an Amazon or Flipkart listing and click the Credora extension. Review the visible sample, download its CSV and import it here.')+go('bulk','Import CSV','lime'));break;
   case 'useText':draftText=byId('extraction').value.trim();if(draftText)navigate('analyzer');else toast('Enter review text first.');break;
   case 'schema':byId('requestJSON').value=JSON.stringify({reviews:[{text:'I was offered a gift card for a five-star review.',rating:5}]},null,2);break;
   case 'sendAlert':{
     const event=observe().alerts[+v],config=await api('capabilities');
     const methods=['email','webhook','telegram'].filter(k=>config[k]);
     if(!methods.length){show('Set up notifications',hint('Configure a delivery channel on the local server before sending alerts.')+go('integrations'));break;}
     const text='Credora · '+event.label+' · '+event.date+' · '+event.rows.length+' reviews · '+event.name.slice(0,150);
     form('Send alert',hint('Send this summary to the recipient configured on your local server?')+hint(text)+select('Channel','method',methods,methods[0]),'Send',async x=>{
       const submit=body.querySelector('form button');submit.disabled=true;
       try{await api('alert',{method:x.method,text});close();toast('Alert accepted by provider.');}catch(e){fail(e.message);submit.disabled=false;}
     },btn('close','Cancel'));break;
   }
 }
}
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-d]');
 if(el&&!busy){try{await act(el.dataset.d,el.dataset.v);}catch(err){toast(err.message);}}
});
document.addEventListener('submit',async e=>{
 if(!['askForm','liveForm','urlForm','monitorForm','compareForm','pasteReviews','tryAPI'].includes(e.target.id))return;
 e.preventDefault();
 const vals=Object.fromEntries(new FormData(e.target)),b=e.target.querySelector('button');
 if(b.disabled)return;b.disabled=true;
 try{
   switch(e.target.id){
    case 'askForm':respond(vals.question);break;
    case 'liveForm':await checkFeed(vals);break;
    case 'urlForm':await lookup(vals.url);break;
    case 'monitorForm':limits={minimum:+vals.minimum,multiple:+vals.multiple};try{localStorage.setItem(settingsKey(),JSON.stringify(limits));}catch{}scan=null;pageno=0;refresh();toast('Thresholds applied.');break;
    case 'compareForm':await compareNow();break;
    case 'pasteReviews':{
      const inputs=vals.reviews.split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>{
        const m=line.match(/^([1-5])\s*\|\s*(.*)$/);
        return {text:m?m[2]:line,rating:m?+m[1]:null,product:vals.product,market:activeSource?.site,url:activeSource?.url};
      });
      if(!inputs.length||inputs.every(r=>!r.text.trim()))throw Error('Enter at least one review.');
      if(!vals.product.trim())throw Error('Enter a product name or ID.');
      prepareRows(inputs,vals.product);break;
    }
    case 'tryAPI':{
      const el=byId('responseJSON');
      try{el.textContent=JSON.stringify(await api('screen',JSON.parse(byId('requestJSON').value)),null,2);}
      catch(err){el.textContent=err.message;}break;
    }
   }
 }catch(err){toast(err.message);}finally{b.disabled=false;}
});
document.addEventListener('change',e=>{
 const t=e.target;
 switch(t.id){
 case 'groupType':kind=t.value;pageno=picked=0;refresh();break;
 case 'chooseProduct':selectedItem=t.value;providerProduct=null;byId('productResult').innerHTML=selectedItem?productSummary(selectedItem,db.data.filter(r=>(r.product||r.url)===selectedItem)):'';break;
 case 'proofFile':proof(t.files[0]);break;
 case 'shot':if(t.files.length)recognize(t.files[0]);break;
 case 'photos':if(t.files.length)matchPhotos([...t.files]);break;
 }
 if(t.closest('#rules')&&t.type==='checkbox'){
    if(t.checked)simState.filters.add(t.value);else simState.filters.delete(t.value);scenario();
 }
});
document.addEventListener('input',e=>{
 const t=e.target;
 if(t.id==='cut'){simState.cut=+t.value;scenario();}
 if(t.id==='replayPos'){
   clearInterval(interval);interval=null;activeDate=I.names(db.data,'date').sort()[+t.value];
   const newContent=document.createElement('div');pools=[];newContent.innerHTML=replay();
   const current=byId('desk');
   for(const tag of ['.d-line','.d-metrics','.d-hist','aside']){
     const src=newContent.querySelector(tag),dest=current.querySelector(tag);if(src&&dest)dest.replaceWith(src);
   }
 }
});
Object.assign(actions,{
 deskReport:id=>openReport([findRow(id)]),
 cite:v=>{const [id,num]=v.split(':');if(id!==key())return toast('Reopen the original dataset to view this citation.');const r=db.data.find(item=>item.row===+num);if(r)review(r.id);},
 deskCase:id=>{const c=db.cases.find(x=>x.id===id),ids=new Set(c.rowNumbers||[]);const rows=db.data.filter(r=>ids.has(r.row)||r.id===c.review);openReport(rows.length?rows:db.data.filter(r=>flagged(r)),id);},
 deskTranslate:id=>{
   const r=findRow(id);
   show('Translate review',hint('Send the text of this review to the configured Wafer service for English translation?')+'<blockquote>'+esc(r.text)+'</blockquote>'+group(btn('translateNow','Translate','comment','lime',id)+btn('review','Back','right','',id)));
 },
 translateNow:async id=>{
   const r=findRow(id);show('English translation',hint('Translating…'));
   try{const response=await api('translate',{text:r.text});if(modal.open)show('English translation','<blockquote>'+esc(r.text)+'</blockquote><p>'+esc(response.text)+'</p>'+btn('review','Back to review','right','',id));}catch(e){if(modal.open)show('English translation',hint(e.message)+btn('review','Back to review','right','',id));}
 }
});
window.addEventListener('pagehide',()=>{resetFeed();clearInterval(interval);});
return {handles,draw,leaving,remember,reviewExtras,caseTools,afterRender,answer,sendDraft};
})();
