'use strict';
const $=(s,root=document)=>root.querySelector(s);
const $$=(s,root=document)=>[...root.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=n=>n?`<svg class="icon" aria-hidden="true"><use href="#i-${n}"/></svg>`:'';
const btn=(action,title,mark='',style='',value='')=>`<button type="button" class="btn ${style}" data-act="${action}" data-val="${esc(value)}" title="${esc(title)}">${ic(mark)}<span>${esc(title)}</span></button>`;
const go=(id,title=pages[id][0],style='')=>`<a class="btn ${style}" href="${esc(router.href(id))}" data-go="${id}" title="${esc(title)}">${ic(pages[id][1])}<span>${esc(title)}</span></a>`;
const tag=(text,tone='')=>`<span class="tag ${tone}">${esc(text)}</span>`;
const line=(key,value)=>`<div class="line"><span>${esc(key)}</span><strong>${esc(value)}</strong></div>`;
const box=(title,body,extra='',cls='')=>`<section class="panel ${cls}"><div class="panel-title"><h2>${esc(title)}</h2>${extra}</div>${body}</section>`;
const empty=(text='No matching entries.',actions='')=>`<div class="empty">${ic('folder')}<strong>${esc(text)}</strong>${actions}</div>`;
const hint=text=>`<p class="hint">${esc(text)}</p>`;
const group=body=>`<div class="actions">${body}</div>`;
const score=t=>t===null?'—':t+'/100';
const initials=name=>`<i class="initial tint${name.length%5}">${esc(name.split(' ').slice(0,2).map(a=>a[0]).join('').toUpperCase())}</i>`;
const option=(v,sel,title=v)=>`<option value="${esc(v)}" ${v===sel?'selected':''}>${esc(title)}</option>`;
const select=(title,name,choices,val='',blank='')=>`<label>${esc(title)}<select name="${name}">${blank?option('',val,blank):''}${choices.map(v=>option(v,val)).join('')}</select></label>`;
const input=(title,name,value='',type='text',attributes='')=>`<label>${esc(title)}<input name="${name}" type="${type}" value="${esc(value)}" ${attributes}></label>`;
const area=(title,name,val='')=>`<label>${esc(title)}<textarea name="${name}" required rows="4" maxlength="12000">${esc(val)}</textarea></label>`;
const table=(titles,rows)=>`<div class="table-wrap"><table><thead><tr>${titles.map(h=>'<th>'+h+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`;
const modal=$('#modal'),body=$('#modalBody');
let timer,detailsContext=[],exportContext=null,formAction=null,modalReview=null;
function toast(s){
  clearTimeout(timer);$('#toast').textContent=s;$('#toast').hidden=false;
  timer=setTimeout(()=>$('#toast').hidden=true,3200);
}
function close(){modal.close();}
function show(title,html,wide=false){
  $('#modalTitle').textContent=title;modal.classList.toggle('wide',wide);
  body.innerHTML=html;formAction=null;checkPermissions(body);
  if(document.body.classList.contains('nav-open'))foldSidebar();
  if(!modal.open)modal.showModal();
  syncAndroidNav();
  modal.scrollTop=0;
  ($('[autofocus]',modal)||$('[data-act="close"]',modal)).focus({preventScroll:true});
}
function form(title,fields,submit,callback,extra='',wide=false){
  show(title,`<form id="edit" class="stack">${fields}<p class="error" id="error" hidden></p><div class="actions"><button class="btn lime">${esc(submit)}</button>${extra}</div></form>`,wide);
  formAction=callback;
}
function fail(msg){$('#error').textContent=msg;$('#error').hidden=false;}
function done(msg){close();render();toast(msg);}
// One fixed rail. Expanding it never changes the main column's width.
const sidebar=$('#sidebar'),nav=$('#sections'),railButton=$('.mobile-nav');
// Keep the existing routes, keyboard navigation and account controls on Android.
function createAndroidNav(){
  // Port 8001 is the phone view, even in browsers that report a desktop user agent.
  const phoneView=location.port==='8001'||navigator.userAgentData?.platform==='Android'||/Android/i.test(navigator.userAgent);
  if(!$('.profile').dataset.account||!phoneView)return null;
  const bar=document.createElement('nav');
  bar.id='androidNav';
  bar.setAttribute('aria-label','Main navigation');
  const items=[['dashboard','Dashboard','grid'],['ai','AI','ai'],['analyzer','Analyze','scan'],['cases','Cases','case']];
  bar.innerHTML=items.map(([id,label,icon])=>
    `<a data-go="${id}" href="${esc(router.href(id))}"><span>${ic(icon)}</span>${label}</a>`
  ).join('')+`<button type="button" data-act="profile" aria-haspopup="dialog"><span>${ic('person')}</span>Profile</button>`;
  document.body.classList.add('android');
  $('#workspace').append(bar);
  return bar;
}
const androidNav=createAndroidNav();
// Native dialogs make everything outside them inert. Keep the same, fixed
// navigation inside the two bottom sheets while they are open.
function syncAndroidNav(){
  if(!androidNav)return;
  const sheet=modal.open?body.querySelector('.phone-account,.phone-options'):null;
  const host=sheet?modal:$('#workspace');
  if(androidNav.parentElement!==host)host.append(androidNav);
  $('button',androidNav).setAttribute('aria-expanded',String(!!sheet?.matches('.phone-account')));
}
if(androidNav)modal.addEventListener('close',syncAndroidNav);
const sections=[
  'dashboard','ai',null,'analyzer','bulk','datasets','lookup','link',
  ['Review patterns','network','campaigns','similar','network','overlap','monitor','replay'],
  ['Analysis tools','sliders','assistant','compareRuns','impact','studio','quality'],
  ['Entities','stack','sellers','products','reviewers'],
  ['Trust & safety','shield','audits','flagged','risk','watchlist'],
  ['Investigations','case','cases','brief','evidence','timeline'],null,
  ['Insights','chart','insights','integrity','analytics','sentiment','ml','evaluation'],'reports',
  'spacer','notifications',['Administration','people','team','roles','integrations','apiLab','logs'],'settings','help'
];
let keyboardNav=false;
function expandSidebar(touch=false){
  if(touch){
    document.body.classList.add('nav-open');
    if(androidNav)androidNav.inert=true;
    $('#page').inert=true;$('.topbar').inert=true;
  }
  sidebar.classList.add('expanded');
  railButton.setAttribute('aria-expanded','true');
}
function foldSidebar(focusMain=false){
  const hadFocus=sidebar.contains(document.activeElement);
  sidebar.classList.remove('expanded');
  document.body.classList.remove('nav-open');
  if(androidNav)androidNav.inert=document.body.classList.contains('history-open');
  $('#page').inert=false;$('.topbar').inert=false;
  railButton.setAttribute('aria-expanded','false');
  if(hadFocus&&focusMain)$('#page').focus({preventScroll:true});
}
sidebar.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!matchMedia('(max-width:700px)').matches)expandSidebar();});
sidebar.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!sidebar.classList.contains('expanded')&&!matchMedia('(max-width:700px)').matches)expandSidebar();});
sidebar.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!document.body.classList.contains('nav-open'))foldSidebar();});
document.addEventListener('pointerdown',e=>{keyboardNav=false;if(!sidebar.contains(e.target)&&!e.target.closest('.mobile-nav')&&e.target.id!=='dimmer')foldSidebar();},true);
document.addEventListener('keydown',e=>{if(e.key==='Tab')keyboardNav=true;},true);
sidebar.addEventListener('focusin',()=>{if(keyboardNav)expandSidebar(matchMedia('(max-width:700px)').matches);});
sidebar.addEventListener('focusout',e=>{if(keyboardNav&&e.relatedTarget&&!sidebar.contains(e.relatedTarget))foldSidebar();});
sidebar.addEventListener('click',e=>{
  if(e.pointerType==='touch'&&!sidebar.classList.contains('expanded')){
    e.preventDefault();e.stopPropagation();expandSidebar(true);
  }
},true);
function navLink(id,child=false){
  if(id==='link')
    return `<a class="nav-item ${child?'child':''}" href="/link" target="_blank" rel="noopener" aria-label="Amazon link">${ic('store')}<span class="rail-text">Amazon link</span></a>`;
  const meta=id==='help'?['Help & shortcuts','help']:pages[id];
  const [name,icon]=meta||[id.charAt(0).toUpperCase()+id.slice(1),'grid'];
  const elem=id==='help'?'button':'a';
  const attr=id==='help'?'data-act="help"':'data-go="'+id+'" href="'+esc(router.href(id))+'"';
  return `<${elem} class="nav-item ${page===id?'on':''} ${child?'child':''}" ${attr} aria-label="${esc(name)}" ${page===id?'aria-current="page"':''}>${ic(icon)}<span class="rail-text">${esc(name)}</span></${elem}>`;
}
function navigation(){
  if(androidNav)for(const link of $$('a',androidNav)){
    if(link.dataset.go===page)link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const tabs=$('#tabs');
  if(!tabs.childElementCount)tabs.innerHTML=['dashboard','ai','analyzer','sellers','cases','reports'].map(id=>
    `<a data-go="${id}" href="${esc(router.href(id))}">${ic(pages[id][1])}<span>${pages[id][0]}</span></a>`).join('');
  const current=[...tabs.querySelectorAll('a')].find(a=>a.dataset.go===page);
  for(const link of tabs.querySelectorAll('a')){
    if(link===current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }

  if(!nav.childElementCount){
    nav.innerHTML=sections.map((entry,i)=>{
      if(!entry)return '<div class="divider"></div>';
      if(entry==='spacer')return '<div class="spacer"></div><div class="divider"></div>';
      if(typeof entry==='string')return navLink(entry);
      const [name,icon,...ids]=entry;
      return `<div class="family"><button class="nav-item parent" data-group="${i}" aria-expanded="false" aria-controls="sub-${i}" aria-label="${name}">${ic(icon)}<span class="rail-text">${name}</span>${ic('down')}</button><div class="children" id="sub-${i}" hidden>${ids.map(id=>navLink(id,true)).join('')}</div></div>`;
    }).join('');
    nav.addEventListener('click',e=>{
      const el=e.target.closest('.parent');
      if(!el)return;
      expandSidebar();
      const expanded=el.getAttribute('aria-expanded')==='true';
      for(const p of $$('.parent',nav)){
        const visible=p===el&&!expanded;
        p.setAttribute('aria-expanded',String(visible));p.nextElementSibling.hidden=!visible;
      }
      if(!expanded&&el.nextElementSibling.getBoundingClientRect().bottom>nav.getBoundingClientRect().bottom)
        nav.scrollTop+=Math.min(el.nextElementSibling.getBoundingClientRect().bottom-nav.getBoundingClientRect().bottom+8,el.getBoundingClientRect().top-nav.getBoundingClientRect().top);
    });
  }
  for(const el of $$('[data-go]',nav)){
    let current=el.dataset.go===page;
    el.classList.toggle('on',current);
    if(current)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
  }
  for(const p of $$('.parent',nav)){
    const active=sections[+p.dataset.group].includes(page);
    p.classList.toggle('active',active);
    if(p.dataset.forPage!==page){
      p.dataset.forPage=page;p.setAttribute('aria-expanded',String(active));p.nextElementSibling.hidden=!active;
    }
  }
  $('.bell').classList.toggle('new',!db.read&&db.cases.some(c=>c.priority==='High'&&!isClosed(c)));
  $('.bell').classList.toggle('on',page==='notifications');
}
function navigate(id,scope=null,replace=false){
  if(!Object.hasOwn(routes,id))return;
  if((!accountId&&id!=='analyzer')||(id==='analyzer'&&!replace&&location.protocol!=='file:'&&classicAnalyzer())){
    location.assign(router.href(id));return;
  }
  Desk.leaving(page,id);
  router.write(id,scope,replace);
  close();
  if(document.body.classList.contains('nav-open')||keyboardNav)foldSidebar(true);
  if(!replace&&id==='analyzer'&&$('#reviewPane')&&location.hash){
    // Selecting the active tab returns to the editor. Back reopens the report.
    location.hash='';
    return;
  }
  page=id;entityScope=scope;q='';pageNo=0;statusFilter='';selected.clear();
  if(id==='notifications'&&!db.read&&db.log.length)markRead();
  render();$('#page').scrollTo(0,0);
  if(keyboardNav)$('#page').focus({preventScroll:true});
}
$('#dimmer').onclick=()=>foldSidebar();
function fullState(){
  const b=$('.topbar [data-act="fullscreen"]'),full=!!document.fullscreenElement||document.documentElement.classList.contains('focus-view');
  b.title=full?'Exit full screen':'Enter full screen';b.setAttribute('aria-label',b.title);b.innerHTML=ic(full?'unfull':'full');
}
document.addEventListener('fullscreenchange',fullState);
function focusView(active){
  document.documentElement.classList.toggle('focus-view',active);
  fullState();
  if(active)toast('Compact view enabled. Use your browser’s full-screen control to hide browser bars.');
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!modal.open&&!sidebar.classList.contains('expanded')&&document.documentElement.classList.contains('focus-view'))focusView(false);
});
if(/Mac|iPhone|iPad/.test(navigator.platform))$('.global-search').title='Search workspace (⌘ K)';
matchMedia('(max-width:700px)').addEventListener('change',()=>foldSidebar());


const exportBtn=()=>btn('export','Export dashboard','export').replace('<span>Export dashboard</span>', '<span>Export<span class="long-label"> dashboard</span></span>');
const runBtn=()=>btn('audit','Run audit','shield','lime');
const filtersActive=()=>Object.entries(db.filters).some(([k,v])=>v!==emptyFilters()[k]);
function toolbar(){
  const f=db.filters;
  return `<div class="filters">
    ${btn('period',f.period==='Custom range'?(f.start||'Start')+' – '+(f.end||'End'):f.period,'calendar',f.period!=='All dates'?'marked':'')}
    ${['category','market','seller'].map((key,i)=>btn('filter',f[key]||['Category','Marketplace','Seller'][i],['layers','store','users'][i],f[key]?'marked':'',key)).join('')}
    ${filtersActive()?btn('reset','Clear','close','tiny'):''}
    <span class="push"></span>${btn('widgets','Widgets','sliders')}${exportBtn()}</div>`;
}
function headings(title,subtitle,actions=''){
  return `<div class="page-head"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${group(actions)}</div>`;
}
function meter(value,cls=''){return `<div class="meter ${cls}"><i style="width:${Math.max(0,Math.min(100,value||0))}%"></i></div>`;}
function distribution(labels,total){
  return labels.map(([name,n],i)=>`<div class="dist"><span>${esc(name)}</span>${meter(100*n/(total||1),i%2?'soft':'')}<b>${fmt(n)}</b></div>`).join('');
}
function activity(rows){
  const dates=[...buckets(rows,'date')].sort(([a],[b])=>a.localeCompare(b));
  if(!dates.length)return noActivity('No dated reviews in this selection');
  const step=Math.ceil(dates.length/(matchMedia('(max-width:760px)').matches?4:8)),segments=[];
  for(let i=0;i<dates.length;i+=step){
    const chunk=dates.slice(i,i+step),all=chunk.flatMap(c=>c[1]),risk=all.filter(r=>flagged(r)).length;
    segments.push({title:chunk[0][0],end:chunk.at(-1)[0],n:all.length,risk});
  }
  const max=Math.max(...segments.map(x=>chartMode==='flag'?x.risk:x.n),1);
  const top=Math.ceil(max/5)*5;
  return `<div class="graph"><div class="legend">
    ${[['all','Both'],['pass','Unflagged'],['flag','Flagged']].map(([key,title])=>`<button data-act="chart" data-val="${key}" class="${chartMode===key?'chosen':''}"><i class="${key}"></i>${title}</button>`).join('')}</div>
    <div class="plot"><div class="gridlines">${[5,4,3,2,1,0].map(v=>'<span>'+fmt(top/5*v)+'</span>').join('')}</div>
    <div class="bars">${segments.map(x=>`<button data-act="interval" data-val="${x.title}|${x.end}" title="${dateLabel(x.title)} – ${dateLabel(x.end)} · ${x.n} reviews · ${x.risk} flagged">
      <i class="pass" style="height:${chartMode==='flag'?0:95*(x.n-x.risk)/top}%"></i>
      <i class="flag" style="height:${chartMode==='pass'?0:95*x.risk/top}%"></i>
      <span>${dateLabel(x.title).slice(0,-5)}</span></button>`).join('')}</div></div></div>`;
}
const metricNames=['Reviews analyzed','Trust score','Flagged reviews','Open cases'];
const metricPages=['evidence','risk','flagged','cases'];
const metricHints=[
  'The number of reviews in the current dataset and filter selection. Single review checks are separate.',
  'The percentage of selected reviews retained after screening and analyst decisions.',
  'Reviews that cross the current risk threshold or have been flagged by an analyst. Each needs human review.',
  'All unresolved investigations in the current workspace, across all dates and filters.'
];
function noActivity(title='No review activity yet'){
  return `<div class="blank-plot"><div class="guides" aria-hidden="true">${'<i></i>'.repeat(5)}</div>
    <div class="plot-message"><span>${ic('chart')}</span><strong>${title}</strong>${!db.data.length?'<small>Import dated reviews to see trends over time.</small>':''}</div></div>`;
}

function listBlock(){
  return `<div class="list-tools"><label class="search">${ic('search')}<input id="searchList" value="${esc(q)}" type="search" placeholder="Search" aria-label="Search this list"></label>
  ${btn('listfilter',statusFilter||'Filter','filter',statusFilter?'marked':'')}${btn('listExport','Export','export','tiny')}</div><div id="list"></div>`;
}
function visibleReviews(){
  let list=scoped();
  if(entityScope)list=list.filter(r=>r[entityScope.field]===entityScope.value);
  if(page==='dashboard'||page==='flagged')list=list.filter(r=>flagged(r));
  if(statusFilter)list=list.filter(r=>statusFilter==='Unreviewed'?!r.decision:statusFilter==='Reviewed'?r.decision:statusFilter==='Flagged'?flagged(r):r.tags.includes(statusFilter));
  if(q)list=list.filter(r=>[r.id,r.text,r.seller,r.product,r.category,r.reviewer,r.market,...r.tags].join(' ').toLowerCase().includes(q.toLowerCase()));
  return list;
}
function pager(n,size){
  const lo=pageNo*size+1,hi=Math.min(n,lo+size-1);
  return `<div class="pager"><span>${fmt(lo)}–${fmt(hi)} of ${fmt(n)}</span><div>${selected.size?btn('selected',fmt(selected.size)+' selected','export','tiny bare'):''}
    <button aria-label="Previous page" data-act="prev" ${pageNo?'':'disabled'}>${ic('right')}</button><button aria-label="Next page" data-act="next" ${hi>=n?'disabled':''}>${ic('right')}</button></div></div>`;
}
function paintList(){
  const list=$('#list');if(!list)return;
  const entities={sellers:'seller',products:'product',reviewers:'reviewer',watchlist:'seller'};
  if(entities[page])return entityList(list,entities[page]);
  const all=visibleReviews(),size=page==='dashboard'?5:12;
  if(!all.length){list.innerHTML=empty(page==='dashboard'&&!q&&!statusFilter?'No flagged reviews in this selection.':'No matching reviews.',q||statusFilter||filtersActive()?btn('reset','Clear filters'):'');return;}
  if(pageNo*size>=all.length)pageNo=0;
  const rows=all.slice(pageNo*size,(pageNo+1)*size);
  const data=rows.map(r=>[
    `<input type="checkbox" aria-label="Select ${r.id}" data-pick="${r.id}" ${selected.has(r.id)?'checked':''}>`,
    `<button class="ref" data-act="review" data-val="${r.id}">${r.id}</button>`,
    `<button class="clip" data-act="review" data-val="${r.id}">${esc(r.seller||r.category||r.product||r.text)}</button>`,
    `<span class="clip">${esc(r.tags[0]||'No signal')}</span>`,
    tag(r.decision?'Reviewed':r.score>=70?'High':flagged(r)?'Check':'Low',r.decision?'good':r.score>=70?'bad':flagged(r)?'warm':'good'),
    `<button class="round" aria-label="Inspect ${r.id}" data-act="review" data-val="${r.id}">${ic('dots')}</button>`
  ]);
  list.innerHTML=table([`<input type="checkbox" id="selectPage" aria-label="Select page" ${rows.every(r=>selected.has(r.id))?'checked':''}>`,'Review ID',rows.some(r=>r.seller)?'Seller':'Category','Top signal','Priority',''],data)+pager(all.length,size);
}
function entityList(el,field){
  let items=byRisk(scoped(),field);
  if(page==='watchlist')items=items.filter(s=>db.watch.has(s.name));
  if(statusFilter)items=items.filter(s=>statusFilter==='High concern'?s.trust<75:statusFilter==='On watchlist'?db.watch.has(s.name):s.trust>=75);
  if(q)items=items.filter(s=>s.name.toLowerCase().includes(q.toLowerCase()));
  if(!items.length){el.innerHTML=empty(page==='watchlist'?'No sellers on this watchlist.':'No matching records. Check your filters or import a CSV with '+field+' data.',page==='watchlist'?go('sellers'):btn('reset','Clear filters'));return;}
  const size=10;
  if(pageNo*size>=items.length)pageNo=0;
  const output=items.slice(pageNo*size,(pageNo+1)*size).map(s=>[
    `<button class="name" data-act="${field}" data-val="${esc(s.name)}">${initials(s.name)}${esc(s.name)}</button>`,
    fmt(s.n),fmt(s.count),tag(score(s.trust),s.trust<75?'warm':'good'),s.original,s.adjusted,
    btn(field,'Open','','tiny soft',s.name)
  ]);
  el.innerHTML=table([field==='reviewer'?'Reviewer ID':field==='product'?'Product':'Seller','Reviews','Flagged','Trust','Rating','Adjusted',''],output)+pager(items.length,size);
}
function filters(key){
  const titles={category:'Category',seller:'Seller',market:'Marketplace'};
  const f=db.filters;
  if(key==='period'){
    form('Date range',select('Period','period',['All dates','7 days','30 days','90 days','Custom range'],f.period)+hint('Rolling periods end on the most recent date in the dataset. Enter dates below for a custom period.')+
      input('From','start',f.start,'date')+input('To','end',f.end,'date'),'Apply dates',v=>{
      if(v.period==='Custom range'&&!v.start&&!v.end)return fail('Enter a start or end date.');
      if(v.start&&v.end&&v.start>v.end)return fail('The end date must follow the start date.');
      Object.assign(f,v);if(v.period!=='Custom range')f.start=f.end='';
      pageNo=0;selected.clear();done('Dates updated');
    });
    for(const item of $$('input[type=date]',body))item.oninput=()=>{$('select',body).value='Custom range';};
  }else{
    const opts=unique(db.data.map(r=>r[key])).sort();
    form(titles[key]+' filter',select(titles[key],key,opts,f[key],'All')+(opts.length?'':hint('This field is missing from the dataset.')),'Apply filter',v=>{f[key]=v[key];pageNo=0;selected.clear();done('Filter updated');});
  }
}

function kpis(items){
  return '<div class="kpis">'+items.map(([label,value])=>`<div><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`).join('')+'</div>';
}
function statsCard(rows){
  const s=stats(rows);
  return kpis([['Reviews',fmt(s.n)],['Flagged',fmt(s.count)],['Trust score',score(s.trust)],['Rating change',s.original+' → '+s.adjusted]]);
}
function entity(field,value){
  const rows=scoped().filter(r=>r[field]===value);
  const s=stats(rows),c=db.cases.find(c=>c.subject===value&&!isClosed(c));
  const kinds=field==='seller'?'Seller':field==='product'?'Product':'Reviewer';
  detailsContext={field,value};
  const logs=db.log.filter(e=>e.subject===value);
  let activity='';
  if(field==='reviewer'){
    const rated=rows.filter(r=>r.rating);
    const days=[...buckets(rows.filter(r=>r.date),'date')].sort((a,b)=>b[1].length-a[1].length||b[0].localeCompare(a[0]));
    activity=line('Active dates',days.length?fmt(days.length):'Undated')+
      line('Peak activity',days.length?dateLabel(days[0][0])+' · '+fmt(days[0][1].length):'Unavailable')+
      line('1 or 5 stars',rated.length?pct(rated.filter(r=>r.rating===1||r.rating===5).length,rated.length):'Unrated')+
      line('Sellers',unique(rows.map(r=>r.seller)).length||'Unavailable')+
      line('Repeated wording',fmt(rows.filter(r=>r.tags.includes(signals[0])).length));
  }
  const profile=statsCard(rows)+`<div class="summary">${line(kinds,value)}
    ${line('Marketplaces',unique(rows.map(r=>r.market)).join(', ')||'Unavailable')}
    ${line('Products',unique(rows.map(r=>r.product)).length||'Unavailable')}
    ${line('Analyst',c?.owner||'Unassigned')}${line('Active case',c?c.id+' · '+c.status:'None')}
    ${line('Risk signals',unique(rows.flatMap(r=>r.tags)).join(', ')||'No signals')}${line('Reviews retained',fmt(s.retained))}${activity}</div>`;
  const tools=btn('auditEntity','Start new audit','ai','lime')+btn('entityReviews','Reviews','notes')+btn('entityCase',c?'Open case':'Create case','case')+btn('entityReport','Generate '+kinds.toLowerCase()+' report','export');
  const actions=btn('assign','Assign investigator','users')+btn('note','Add internal notes','comment')+btn('requestEvidence','Request additional evidence','folder')+btn('escalate','Escalate investigation','flag')+btn('resolve','Resolve investigation','check');
  const watch=field==='seller'?btn('watch',db.watch.has(value)?'Remove from watchlist':'Add to watchlist','book')+btn('compare','Compare sellers','swap'):'';
  show(kinds+' profile',profile+group(tools)+group(watch+actions)+
    (db.notes.get(field+':'+value)||[]).map(n=>hint('Note · '+n)).join('')+
    (logs.length?hint('Latest activity · '+logs[0].action):'')+
    hint('Trust is the share of reviews retained under the current rules. A flag calls for human review and does not establish misconduct.'),true);
}
function review(id){
  const r=findRow(id);modalReview=r;
  if(!r)return;
  const matches=db.data.filter(x=>x.id!==id&&x.normal===r.normal&&r.normal);
  show('Review '+r.id,`
    <div class="spread wrap">${tag(r.decision|| (flagged(r)?'Needs review':'Unflagged'),flagged(r)?'warm':'good')}${tag('Risk '+r.score+'/100')}</div>
    <blockquote>${esc(r.text)}</blockquote>
    ${group(r.tags.map(x=>tag(x,'warm')).join(''))}
    ${line('Seller',r.seller||'Unavailable')}${line('Product',r.product||r.category||'Unavailable')}
    ${Desk.reviewExtras(r)}${line('Reviewer',r.reviewer||'Unavailable')}${line('Rating',r.rating?r.rating+' / 5':'Unrated')}
    ${line('Generated-text estimate',r.generatedScore==null?'Unavailable':r.generatedScore+'/100')}${line('Rule score',r.ruleScore+'/100')}
    ${line('Sentiment',r.tone)}${line('Posted',dateLabel(r.date))}
    ${matches.length?btn('review','Compare '+fmt(matches.length)+' exact matches','copy','soft',matches[0].id):''}
    ${hint('Risk uses the higher of the model estimate and the rule score. Check the review in context.')}
    ${r.note?hint('Analyst note · '+r.note):''}
    ${group(btn('moderate','Moderate review','check','lime')+btn('caseForReview','Create case','case')+btn('saveEvidence','Save evidence','folder')+(r.seller?btn('seller','Seller profile','store','',r.seller):''))}`,true);
  if(matches.length){
    const match=$('[data-act="review"]',body);
    match.dataset.act='matches';match.textContent='Compare matches ('+fmt(matches.length)+')';
  }
}
function reviewLinks(rows){
  return rows.slice(0,12).map(r=>`<button class="record" data-act="review" data-val="${r.id}"><strong>${r.id}</strong><span class="grow clip">${esc(r.text)}</span>${ic('right')}</button>`).join('')||empty('No matching evidence.');
}
function caseForm(subject='',reason='',reviewId='',handler=null){
  form('Create investigation',input('Seller, product or review','subject',subject,'text','required maxlength="120"')+area('Reason','reason',reason)+
    select('Assign case','owner',['Unassigned',...team.map(t=>t[0])])+select('Priority','priority',priorities,'Medium')+input('Due date','due','','date'),
    'Create case',v=>mutate('/cases',{...v,due:v.due||null,review:reviewId},state=>{
      render();const c=db.cases.find(item=>item.id===state.ref);
      if(handler)handler(c);else caseDetail(c.id);
    }));
}
let activeCase;
function caseDetail(id){
  const c=db.cases.find(x=>x.id===id);if(!c)return;
  activeCase=c;
  const related=db.cases.filter(x=>x!==c&&!isClosed(x)&&x.subject===c.subject);
  const tools=[['updateCase','Assign case','users'],['priority','Change priority','sliders'],['evidenceCase','Add evidence','folder'],['caseNote','Add notes','notes'],['caseEscalate','Escalate case','flag'],['approval','Request secondary approval','shield'],['merge','Merge related cases','layers'],['falsePositive','Mark as false positive','check'],['caseExport','Generate investigation report','export']];
  show(c.id+' · '+c.subject,`<div class="spread">${tag(c.status)}${tag(c.priority,c.priority==='High'?'bad':'warm')}</div>
    <p>${esc(c.reason)}</p>${Desk.caseTools(c)}${line('Assigned to',c.owner)}${line('Due date',c.due||'Not set')}
    ${c.review?btn('review','View review '+c.review,'search','',c.review):''}
    ${c.resolution?hint('Outcome · '+c.resolution):''}
    ${group(btn(isClosed(c)?'reopen':'resolveCase',isClosed(c)?'Reopen case':'Resolve case','check','lime')+
      btn('updateCase','Edit case','settings')+tools.filter(x=>x[0]!=='merge'||related.length).map(x=>btn(...x)).join(''))}
    ${c.evidence.map(t=>line('Evidence',t)).join('')}${c.notes.map(t=>line('Note',t)).join('')}
    ${hint('Case updates are saved to the selected workspace.')}`,true);
}
function editCase(c,mode){
  if(mode==='resolve'){
    form('Resolve '+c.id,select('Outcome','outcome',stages.slice(-4))+area('Resolution notes','notes'),'Resolve case',
      v=>auditCaseChange(c,'resolve',{status:v.outcome,text:v.notes}));
  }else if(mode==='note'||mode==='evidence'){
    const evidence=mode==='evidence',title=evidence?'Add evidence':'Add notes';
    form(title,area(evidence?'Evidence text or reference':'Investigation note','text'),title,
      v=>auditCaseChange(c,mode,v));
  }else{
    form('Update '+c.id,select('Assigned investigator','owner',['Unassigned',...team.map(t=>t[0])],c.owner)+
      select('Priority','priority',priorities,c.priority)+select('Case status','status',stages,c.status)+input('Due date','due',c.due,'date'),
      'Save changes',v=>auditCaseChange(c,'edit',{...v,due:v.due||null}));
  }
}
function caseBoard(){
  const lanes=['New','Assigned','Investigating','Awaiting evidence','Resolved'];
  const lane=c=>isClosed(c)?4:c.status==='Open'?0:c.status==='Assigned'?1:c.status==='Awaiting evidence'?3:2;
  return `<div class="board">${lanes.map((label,i)=>{
    const cases=db.cases.filter(c=>lane(c)===i);
    return `<section><h3>${label} ${tag(cases.length)}</h3>${cases.map(c=>`
      <button class="caseCard" data-act="case" data-val="${c.id}">
      <div class="spread"><small>${c.id}</small>${tag(c.priority,c.priority==='High'?'bad':'')}</div>
      <strong>${esc(c.subject)}</strong><span>${esc(c.reason)}</span>
      ${c.status==='Escalated'?tag('Escalated','warm'):''}
      <div class="name">${initials(c.owner)}${esc(c.owner)}</div></button>`).join('')}${btn('newcase','New case','plus','bare tiny')}</section>`;
  }).join('')}</div>`;
}
function analysis(rows){
  const freq=signals.map(name=>[name,rows.filter(r=>r.tags.includes(name)).length]).sort((a,b)=>b[1]-a[1]);
  return statsCard(rows)+`<div class="pair">${box('Risk signals',distribution(freq,Math.max(1,...freq.map(f=>f[1]))),btn('simulate','Trust simulator','sliders','tiny'))}
    ${box('Ratings',distribution([5,4,3,2,1].map(v=>[v+' stars',rows.filter(r=>r.rating===v).length]),rows.length))}
    ${box('Review activity',activity(rows),'','activity')}${box('Flagged by category',distribution([...buckets(rows.filter(r=>flagged(r)),'category')].map(([k,a])=>[k,a.length]).sort((a,b)=>b[1]-a[1]).slice(0,8),stats(rows).count))}</div>`;
}
function analyzeBox(){
  return box('Single review',`<form id="analyze" class="stack">${area('Review text','text')}<div class="pair">${select('Rating (optional)','rating',['5','4','3','2','1'],'','Select a rating')}${input('Category (optional)','category','','text','maxlength="60"')}</div>
    <div class="actions"><button class="btn lime">${ic('ai')}Analyze review</button></div>${hint('The model and wording checks run on the local server. Your recent checks stay private to your account.')}</form>`)+
    box('Screening result','<div id="result">'+empty('Enter a review to see the evidence.')+'</div>');
}
let lastAnalysis;
function auditDialog(subject='',field='seller'){
  const rows=scoped(),names=unique(rows.map(r=>r[field]));
  if(!rows.length)return show('Quick audit',empty('Select reviews before starting an audit.',go('datasets')));
  form('Quick audit',hint('The server saves the selected scope, risk indicators and adjusted ratings as an audit.')+
    select(field==='seller'?'Seller':field==='product'?'Product':'Reviewer','subject',names,subject,'Entire selection')+
    line('Dataset',datasets[dataset].name)+line('Reviews in current filters',fmt(rows.length))+
    line('Flag threshold',db.threshold+' / 100'),'Run audit',v=>
      mutate('/audits',{subject:v.subject,field,filters:filtersForApi()},state=>{render();openJob(state.ref);}));
}
let jobContext;
function openJob(id){
  const job=db.jobs.find(j=>j.id===id);jobContext=job;
  show(job.id+' · '+job.subject,tag('Audit saved','good')+kpis([['Reviewed',fmt(job.n)],['Flagged',fmt(job.count)],['Trust',score(job.trust)],['Rating',job.original+' → '+job.adjusted]])+
    distribution(job.signals.filter(x=>x[1]),job.n)+hint(job.fields.length?'Missing fields · '+job.fields.join(', '):'Seller, reviewer, date, category, rating and purchase fields are present.')+
    hint(job.aiSummary?'Wafer AI · '+job.aiSummary:'These signals need human review. No enforcement action has been taken.')+reviewLinks(job.examples.map(findRow))+
    group(btn('auditCase','Create case','case','lime')+btn('jobReport','Generate report','export')),true);
}
function network(rows){
  const grouped=[...buckets(rows,'reviewer')].map(([user,items])=>({user,sellers:unique(items.map(r=>r.seller)),items})).filter(n=>n.sellers.length>1).sort((a,b)=>b.sellers.length-a.sellers.length);
  if(!grouped.length)return empty('Cross-seller links require reviewer and seller identifiers.');
  return box('Shared reviewers',hint('Connections below show co-occurrence in the selected reviews. Shared reviewers alone do not prove coordination.')+
    grouped.slice(0,15).map(n=>`<div class="network">${btn('reviewer',n.user,'users','soft',n.user)}<span>→</span>${group(n.sellers.map(s=>btn('seller',s,'store','tiny',s)).join(''))}</div>`).join(''));
}
function sentiment(rows){
  const tones=['Positive','Neutral','Mixed','Negative'];
  const panel=(title,items)=>box(title,distribution(tones.map(t=>[t,items.filter(r=>r.tone===t).length]),items.length)+line('Reviews',fmt(items.length)));
  return '<div class="pair">'+panel('All reviews',rows)+panel('After filtering',rows.filter(r=>!flagged(r)))+'</div>'+box('Negative feedback',reviewLinks(rows.filter(r=>r.tone==='Negative')),tag('Keyword rules'));
}
const emptyPages={
  flagged:'Flagged reviews will appear here after screening.',
  reviewers:'Import reviews with reviewer IDs to see reviewer profiles.',
  products:'Import reviews with product names or IDs to see product details.',
  sellers:'Import reviews with seller names or IDs to compare sellers.',
  watchlist:'Open a seller profile to add it to your watchlist.',
  evidence:'Review records and saved notes will appear here.',
  sentiment:'Import review text to see the sentiment breakdown.',
  analytics:'Import a dataset to see review trends and ratings.',
  risk:'Import a dataset to see which risk signals appear in your reviews.',
  overlap:'Import seller and reviewer IDs to see shared reviewers.',
  audits:'Import reviews to run your first audit.',
  reports:'Import reviews to create a dataset report.'
};
function blankPage(message,cta=''){
  return `<section class="panel empty-page"><span>${ic(pages[page][1])}</span><h2>${message}</h2>${cta?group(cta):''}</section>`;
}
function classicAnalyzer(){
  return new URLSearchParams(location.search).get('classic')==='1'||location.protocol==='file:';
}
function renderAnalyzer(){
  // Keep the same editor, draft and history filters when the workspace rerenders.
  if($('#reviewPane'))return;
  const pane=document.createElement('iframe');
  pane.id='reviewPane';
  pane.title='Review analyzer';
  pane.src=routes.analyzer+'?panel=1';
  pane.addEventListener('load',()=>Desk.sendDraft(pane));
  $('#page').replaceChildren(pane);
}
function render(){
  document.body.classList.toggle('desk-view',Desk.handles(page));
  document.body.classList.toggle('chat-mode',page==='ai');
  const analyzer=page==='analyzer'&&!classicAnalyzer();
  document.body.classList.toggle('review-mode',analyzer);
  if(page!=='ai'){hideDrawer();manualScreen=false;document.body.classList.remove('chat-full');}
  navigation();
  if(Desk.draw(page))return;
  if(page==='ai'){renderChat();checkPermissions($('#page'));return;}
  if(analyzer){
    document.title='Credora · Review analyzer';
    return renderAnalyzer();
  }
  const rows=scoped(),main=$('#page'),title=pages[page][0];
  document.title='Credora · '+title;
  let content='',tools='',sub='',useFilters=false;
  if(emptyPages[page]&&!db.data.length){
    const cta=page==='watchlist'?go('sellers','Browse sellers'):page==='reports'&&db.cases.length?go('cases','Case reports'):go('bulk','Import CSV','lime');
    if(page==='evidence'&&db.docs.length)content=box('Saved evidence',db.docs.map(d=>line(d.ref,d.text)).join(''));
    else content=blankPage(emptyPages[page],cta);
  }else if(['flagged','reviewers','products','sellers','watchlist','evidence'].includes(page)){
    useFilters=true;
    tools=page==='sellers'?btn('compare','Compare sellers','swap')+runBtn():runBtn();
    if(page==='watchlist')tools=go('sellers','Browse sellers');
    if(page==='evidence'&&db.docs.length)content+=box('Saved evidence',db.docs.map(d=>line(d.ref,d.text)).join(''));
    if(entityScope)content+=group(tag(entityScope.field==='rating'?entityScope.value+' ★':entityScope.value)+btn('unscope','All reviews','close','tiny'));
    content+=box(page==='evidence'?'Review evidence':title,listBlock());
  }else switch(page){
    case 'dashboard':content=dashboard(rows);break;

    case 'analyzer':
      content='<div class="pair">'+analyzeBox()+'</div>'+analysisHistory();
      tools='<a class="btn" href="/link" target="_blank" rel="noopener">'+ic('link')+'<span>Check Amazon link ↗</span></a>'+go('bulk','Import CSV');
      break;
    case 'bulk':content=importPanel();break;
    case 'datasets':{
      tools=go('compareRuns','Compare runs')+(mayImport()?go('bulk','Import CSV','lime'):'');
      const imports=datasets.slice(1).map((d,j)=>{
        const i=j+1;
        return `<div class="record">${ic('coins')}<div class="grow"><strong>${esc(d.name)}</strong><small>${fmt(d.size)} reviews · ${esc(new Date(d.created).toLocaleDateString())} · ${d.skipped} skipped</small></div>${dataset===i?tag('Active','good'):btn('useData','Open','','soft',i)}${mayManage()?btn('dropData','Remove','close','tiny',i):''}</div>`;
      }).join('');
      content=imports?box('Imported datasets',imports):blankPage('No datasets imported yet',btn('template','Download blank CSV template','export'));
      if(imports&&dataset!==0)content+=box('Without a dataset',hint('Return to the original workspace to access its chats and cases.')+btn('useData','Open workspace','case','',0));
      break;
    }
    case 'sentiment':content=sentiment(rows);useFilters=true;break;
    case 'analytics':case 'risk':content=analysis(rows);tools=runBtn();useFilters=true;break;
    case 'overlap':content=network(rows);useFilters=true;tools=go('network','Fraud network');break;
    case 'cases':tools=btn('newcase','New case','plus','lime');content=db.cases.length?caseBoard():blankPage('No investigations yet');break;
    case 'audits':tools=runBtn();useFilters=true;content=box('Audit history',db.jobs.length?db.jobs.map(j=>`<button class="record" data-act="job" data-val="${j.id}">${ic('shield')}<span class="grow">${esc(j.subject)}<small>${j.id} · ${esc(j.when)}</small></span>${tag(fmt(j.count)+' flagged')}</button>`).join(''):empty('No audits yet.'));break;
    case 'timeline':case 'logs':
      content=db.log.length?box('Workspace history',db.log.map(e=>`<div class="record">${ic('history')}<div class="grow">${esc(e.action)}<small>${esc(e.subject)} · ${esc(e.actor)} · ${esc(new Date(e.when).toLocaleString())}</small></div>${tag(e.type)}</div>`).join('')):blankPage('No changes recorded');
      if(db.log.length)tools=btn('logsCSV','Export log','export');break;
    case 'notifications':
      content=!db.cases.length&&!db.log.length?blankPage('No notifications yet'):box('High-priority cases',db.cases.filter(c=>!isClosed(c)&&c.priority==='High').map(c=>btn('case',c.id+' · '+c.subject,'alert','prompt',c.id)).join('')||hint('No outstanding high-priority cases.'))+
        box('Recent updates',db.log.slice(0,5).map(e=>line(e.action,e.subject)).join('')||hint('No new updates.'));break;
    case 'reports':
      useFilters=true;content=box('Reports & exports',statsCard(rows)+hint('Choose a report scope and format. Use Print / PDF to save a PDF from your browser.')+
        group(btn('export','Executive summary','export','lime')+btn('listExport','Dataset audit','coins')+go('products','Product trust')+go('sellers','Seller audit')+go('reviewers','Reviewer investigation')+go('cases','Case reports')+go('ml','Model performance')+go('audits','Audit history')));break;
    case 'ml':content=modelPanel();tools=go('evaluation','Evaluate this dataset');break;
    case 'team':
      tools=session.role==='Owner'?btn('member','Add team member','plus','lime'):'';
      content=box('Workspace members',team.map(([n,role],i)=>'<div class="record">'+initials(n)+'<span class="grow">'+esc(n)+'</span>'+tag(role)+
        (session.role==='Owner'&&role!=='Owner'?btn('member','Edit','settings','tiny',i):'')+'</div>').join(''));break;
    case 'roles':
      content=box('Assigned roles',table(['Member','Role'],team.map(([name,role])=>[esc(name),esc(role)])))+roleInfo();break;
    case 'integrations':
      content=box('Review data',hint('CSV files are analyzed on the local server. Reports can be exported as CSV, JSON or PDF.')+group(go('bulk','Import CSV','lime')+go('reports')))+
        box('Amazon data',hint('Live listing information and published grades depend on source availability.')+
          '<a class="btn" href="/link" target="_blank" rel="noopener">Check a product ↗</a>');break;
    case 'settings':
      content=box('Appearance',group(btn('theme','Toggle theme','moon')+btn('widgets','Customize dashboard','sliders')+btn('fullscreen','Full screen','full')))+
      box('Workspace data',group(btn('switchData','Manage datasets','coins')+(rows.length?btn('simulate','Trust score simulator','trend'):'')+btn('template','Download blank CSV template','export'))+hint('Datasets, reviews and investigations are saved on the local server. Filters apply to the current tab.'));break;
  }
  if(useFilters)sub=datasets[dataset].name+' · '+fmt(rows.length)+' reviews in selection';
  main.innerHTML=(page==='dashboard'||page==='bulk'?'':headings(title,sub,tools))+(useFilters?toolbar():'')+content;
  paintList();
  const search=$('#searchList');
  if(search)search.oninput=()=>{q=search.value;pageNo=0;selected.clear();paintList();};
  if(page==='analyzer'){
    $('#analyze').onsubmit=e=>{e.preventDefault();screenReview(Object.fromEntries(new FormData(e.currentTarget)));};
    const index=new URLSearchParams(location.search).get('check');
    if(index!==null&&/^\d+$/.test(index)&&session.analyses[index]){
      previousCheck(index);history.replaceState(history.state,'',location.pathname+'?classic=1');
    }
  }

  if(page==='bulk')setupImport();
  Desk.afterRender();
  checkPermissions(main);
}

function simulator(){
  const rows=scoped();
  if(!rows.length)return show('Trust score simulator',empty('Select reviews to compare thresholds.',go('datasets')));
  form('Trust score simulator',hint('Flag reviews at or above this risk threshold. Analyst decisions take precedence.')+
    '<label>Threshold <output id="threshold"></output><input name="value" type="range" min="5" max="100" step="5" value="'+db.threshold+'"></label><div id="simulation"></div>','Apply threshold',v=>
      mutate('/settings',{threshold:+v.value},()=>done('Screening threshold updated'),'PATCH'));
  const slider=$('[type=range]',body);
  slider.oninput=()=>{
    const s=stats(rows,+slider.value);$('#threshold').textContent=slider.value+'/100';
    $('#simulation').innerHTML=line('Reviews retained',fmt(s.retained))+line('Original rating',s.original)+line('Adjusted rating',s.adjusted)+line('Trust score',score(s.trust));
  };slider.oninput();
}
function settingsWidgets(){
  form('Customize dashboard',widgets.map((w,i)=>`<label class="check"><input type="checkbox" name="widget${i}" ${db.hidden.has(i)?'':'checked'}>${dashboardWidgetName(i,w)}</label>`).join(''),'Show dashboard',v=>{
    if(!Object.keys(v).length)return fail('Select at least one widget.');
    const hidden=widgets.map((_,i)=>i).filter(i=>!v['widget'+i]);
    return saving(async()=>{await preference({hidden});db.hidden=new Set(hidden);navigate('dashboard');});
  });
}
function compare(){
  const names=unique(db.data.map(r=>r.seller));
  if(names.length<2)return show('Compare sellers',hint('Add a dataset with at least two sellers.'));
  form('Compare sellers',select('First seller','first',names,names[0])+select('Second seller','second',names,names[1]),'Compare',v=>{
    if(v.first===v.second)return fail('Select two different sellers.');
    show('Seller comparison',hint('All records in the active dataset.')+table(['Seller','Reviews','Trust','Flagged','Adjusted'],[v.first,v.second].map(name=>{
      const s=stats(db.data.filter(r=>r.seller===name));return [esc(name),fmt(s.n),score(s.trust),fmt(s.count),s.adjusted];
    })),true);
  });
}
function quickSearch(){
  show('Search Credora','<input id="finder" type="search" placeholder="Find pages, sellers, cases or reviews" aria-label="Search Credora" autofocus><div id="results"></div>');
  const find=$('#finder');
  find.oninput=()=>{
    const term=find.value.trim().toLowerCase(),match=t=>t.toLowerCase().includes(term);
    let found=Object.entries(pages).filter(([id,[label]])=>match(label)||match(routes[id].slice(1).replaceAll('-',' '))||match(routes[id])||(id==='ai'&&match('Credora AI'))).map(([id])=>go(id,pages[id][0],'prompt')).join('');
    if(term){
      found+=unique(scoped().map(r=>r.seller)).filter(match).slice(0,5).map(n=>btn('seller',n,'store','prompt',n)).join('');
      found+=db.cases.filter(c=>match(c.id+c.subject)).map(c=>btn('case',c.id+' · '+c.subject,'case','prompt',c.id)).join('');
      const reviews=scoped().filter(r=>match(r.id)||match(r.text)).slice(0,5);
      if(reviews.length)found+=reviewLinks(reviews);
    }
    $('#results').innerHTML=found||empty('No results.');
  };find.oninput();
}
function withCase(cb){
  const name=detailsContext.value,c=db.cases.find(k=>!isClosed(k)&&k.subject===name);
  if(c)cb(c);else caseForm(name,'Review seller or product signals','',cb);
}
function listFilter(){
  const entity=['sellers','reviewers','products','watchlist'].includes(page);
  const choices=entity?['High concern','Trust 75+','On watchlist']:['Unreviewed','Reviewed','Flagged',...signals];
  form('Filter results',select(entity?'Trust':'Status or signal','choice',choices,statusFilter,'All'),'Apply filter',v=>{statusFilter=v.choice;pageNo=0;selected.clear();done('Filter applied');},btn('reset','Clear filters'));
}
const actions={
  profile:()=>{
    if(androidNav&&modal.open&&body.querySelector('.phone-account'))return close();
    if(accountId)profilePanel();
    else location.assign('/sign-in');
  },
  go:id=>navigate(id),close,
  collapse:()=>{
    if(sidebar.classList.contains('expanded'))foldSidebar(true);
    else {expandSidebar(true);$('.close-nav').focus({preventScroll:true});}
  },
  fullscreen:async()=>{
    if(document.documentElement.classList.contains('focus-view'))return focusView(false);
    if(!document.fullscreenEnabled)return focusView(true);
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch(e){focusView(true);}
  },
  theme:()=>saving(async()=>{
    const dark=!document.documentElement.classList.contains('night');
    if(accountId)await preference({dark});
    applyTheme(dark);
  }),
  help:()=>show('Help & shortcuts',
    line('Search workspace','Ctrl + K or ⌘ K')+line('Close menus and dialogs','Escape')+
    hint('Hover over the sidebar to see page names. On a touchscreen, tap the menu or the navigation rail. Expand a section to see its pages.')+
    hint('Import a CSV to populate the dashboard. The review analyzer checks individual reviews separately. Data is stored on the local server. Check model performance for validation results.')+
    group(go('bulk','Import CSV','lime')+go('analyzer','Analyze review')+go('ai','Chat')+go('settings'))),
  signalHelp:()=>show('Risk signals',hint('A review can trigger more than one signal. Each bar shows the share of selected reviews matching that rule.')+
    signals.map((s,i)=>line(s,['Matching text across multiple reviews','Mentions of a reward for a review','Repeated words of praise','Rating and wording disagree','Sales or promotional phrases','Repeated exclamation or question marks','The classifier gives generated text a score of 50 or higher'][i])).join('')+go('risk','Risk intelligence','lime')),
  metricInfo:i=>show(metricNames[i],hint(metricHints[i])+go(metricPages[i],'Open '+pages[metricPages[i]][0].toLowerCase(),'lime')),

  search:quickSearch,widgets:settingsWidgets,filter:filters,period:()=>filters('period'),listfilter:listFilter,
  reset:()=>{db.filters=emptyFilters();q='';statusFilter='';pageNo=0;entityScope=null;selected.clear();done('All filters cleared');},
  interval:v=>{const [from,to]=v.split('|');Object.assign(db.filters,{period:'Custom range',start:from,end:to});pageNo=0;render();},
  chart:v=>{chartMode=v;render();},
  prev:()=>{pageNo=Math.max(0,pageNo-1);paintList();},next:()=>{pageNo++;paintList();},
  simulate:simulator,review,compare,unscope:()=>navigate('evidence'),
  seller:name=>entity('seller',name),reviewer:name=>entity('reviewer',name),product:name=>entity('product',name),
  entityReviews:()=>navigate('evidence',detailsContext),
  watch:()=>mutate('/entities',{action:db.watch.has(detailsContext.value)?'unwatch':'watch',name:detailsContext.value},()=>done('Watchlist updated')),
  note:()=>form('Add internal notes',area('Note','note'),'Save note',v=>mutate('/entities',
    {action:'note',field:detailsContext.field,name:detailsContext.value,note:v.note},()=>done('Note saved'))),
  entityCase:()=>withCase(c=>caseDetail(c.id)),assign:()=>withCase(c=>editCase(c,'assign')),
  requestEvidence:()=>withCase(c=>auditCaseChange(c,'edit',{owner:c.owner,status:'Awaiting evidence',priority:c.priority,due:c.due||null})),
  escalate:()=>withCase(c=>auditCaseChange(c,'escalate')),resolve:()=>withCase(c=>editCase(c,'resolve')),
  moderate:()=>form('Moderate review',select('Action','decision',decisions,modalReview.decision)+
    '<label>Explanation<textarea name="note" rows="3" maxlength="2000">'+esc(modalReview.note)+'</textarea></label>','Save decision',v=>
      mutate('/reviews/'+modalReview.id,v,()=>done('Review decision recorded'),'PUT')),
  matches:()=>show('Matching review text',hint('Normalized exact matches from this dataset.')+reviewLinks(db.data.filter(r=>r.normal===modalReview.normal)),true),
  saveEvidence:()=>mutate('/evidence/'+modalReview.id,{},()=>done('Saved to Evidence Library')),
  caseForReview:()=>caseForm(modalReview.seller||modalReview.id,modalReview.tags.join(', '),modalReview.id),
  newcase:()=>caseForm(),case:caseDetail,updateCase:()=>editCase(activeCase),priority:()=>editCase(activeCase),
  evidenceCase:()=>editCase(activeCase,'evidence'),caseNote:()=>editCase(activeCase,'note'),
  caseEscalate:()=>auditCaseChange(activeCase,'escalate'),approval:()=>auditCaseChange(activeCase,'approve'),
  reopen:()=>auditCaseChange(activeCase,'reopen'),falsePositive:()=>auditCaseChange(activeCase,'clear'),
  resolveCase:()=>editCase(activeCase,'resolve'),
  merge:()=>form('Merge related cases',select('Merge into '+activeCase.id,'related',db.cases.filter(c=>c!==activeCase&&!isClosed(c)&&c.subject===activeCase.subject).map(c=>c.id)),'Merge cases',v=>auditCaseChange(activeCase,'merge',v)),
  analysisCase:()=>caseForm(lastAnalysis.category,lastAnalysis.tags.join(' · ')+' — '+lastAnalysis.text),
  audit:()=>auditDialog(),auditEntity:()=>auditDialog(detailsContext.value,detailsContext.field),job:openJob,
  auditCase:()=>caseForm(jobContext.subject,jobContext.id+' · '+jobContext.count+' flagged reviews',jobContext.examples[0]),
  switchData:()=>navigate('datasets')
};
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-go],[data-act]');
  if(!target||e.defaultPrevented)return;
  if(busy&&target.dataset.act!=='close'){e.preventDefault();return toast('Please wait for the current operation to finish.');}
  if(target.matches('a[href]')){
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0)return;
    e.preventDefault();
  }
  if(!sidebar.contains(target)&&!target.matches('.mobile-nav'))foldSidebar();
  if(target.dataset.go)return navigate(target.dataset.go);
  const fn=actions[target.dataset.act];if(fn)fn(target.dataset.val??'');
});
document.addEventListener('change',e=>{
  const t=e.target;
  if(t.id!=='selectPage'&&!t.dataset.pick)return;
  const ids=t.id==='selectPage'?$$('[data-pick]').map(x=>x.dataset.pick):[t.dataset.pick];
  ids.forEach(id=>t.checked?selected.add(id):selected.delete(id));paintList();
});
body.addEventListener('submit',e=>{e.preventDefault();if(formAction)formAction(Object.fromEntries(new FormData(e.target)));});
modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!modal.open&&sidebar.classList.contains('expanded')){
    const mobile=document.body.classList.contains('nav-open');foldSidebar(true);
    if(mobile)railButton.focus({preventScroll:true});
  }
  if(e.key==='Tab'&&document.body.classList.contains('nav-open')&&!modal.open){
    const links=$$('a[href],button',sidebar).filter(el=>el.getClientRects().length);
    if(e.shiftKey&&document.activeElement===links[0]){e.preventDefault();links.at(-1).focus();}
    else if(!e.shiftKey&&document.activeElement===links.at(-1)){e.preventDefault();links[0].focus();}
  }
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();quickSearch();}
});
