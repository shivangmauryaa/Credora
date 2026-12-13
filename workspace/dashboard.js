'use strict';

const viewPage=(id,text='View all')=>`<button class="view-page" data-go="${id}">${text}${ic('right')}</button>`;
const pairWidgets=(a,b)=>a&&b?`<div class="widget-row">${a}${b}</div>`:a||b;

function workspaceOverview(){
  const entries=[
    ['datasets','Saved datasets',datasets.length-1],
    ['cases','Open cases',db.cases.filter(c=>!isClosed(c)).length],
    ['team','Team members',team.length]
  ];
  return box('Workspace',entries.map(([id,label,count])=>`
    <a class="workspace-row" data-go="${id}" href="${esc(router.href(id))}">
      ${ic(pages[id][1])}<span class="grow">${label}</span><b>${fmt(count)}</b>${ic('right')}
    </a>`).join(''),'','overview-card');
}

function recentActivity(){
  const items=db.log.slice(0,4).map(e=>({
    when:Date.parse(e.when),name:e.action,detail:e.subject,icon:'history',target:'data-go="timeline"'
  }));
  if(!db.data.length){
    datasets.forEach((d,i)=>{
      if(i)items.push({when:Date.parse(d.created),name:d.name,detail:fmt(d.size)+' reviews imported',
        icon:'coins',target:`data-act="useData" data-val="${i}"`});
    });
  }
  session.analyses.slice(0,4).forEach((a,i)=>items.push({
    when:a.created?Date.parse(a.created):Date.now(),name:'Review analyzed',detail:a.category||'Single review',
    icon:'scan',target:`data-act="openCheck" data-val="${i}"`
  }));
  const {current,past}=chats();
  [current,...past].forEach((t,i)=>{
    if(t.messages.length&&t.updated)items.push({
      when:t.updated,name:'Credora chat',detail:t.messages[0].text,icon:'ai',target:`data-act="openThread" data-val="${i}"`
    });
  });
  const list=items.sort((a,b)=>b.when-a.when).slice(0,4).map(item=>`
    <button class="activity-row" ${item.target}>
      ${ic(item.icon)}<span class="grow clip">${esc(item.name)}<small class="clip">${esc(item.detail?.slice(0,120))}</small></span>
      <small>${new Date(item.when).toLocaleDateString(undefined,{day:'numeric',month:'short'})}</small>${ic('right')}
    </button>`).join('');
  return box('Recent activity',list||`<div class="activity-empty">${ic('history')}
    <strong>No activity yet</strong><small>Your review checks, conversations and case updates will appear here.</small></div>`,
    db.log.length?viewPage('timeline','Timeline'):'','overview-card');
}

function welcome(){
  const first=$('.profile').dataset.name.trim().split(/\s+/)[0];
  const today=new Date().toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  const links=[
    ['analyzer','Analyze a review','Check for suspicious wording.'],
    mayImport()?['bulk','Import a CSV','Screen a batch of product reviews.']:['datasets','Open a dataset','Explore reviews in your workspace.'],
    ['ai','Ask Credora','Get help interpreting review signals.']
  ];
  return `<div class="page-head dash-head greeting">
      <h1>Welcome, ${esc(first)}</h1><span>${ic('calendar')}${today}</span>
    </div>
    <section class="start product-start">
      <div class="start-text">
        <h2>Check an Amazon product</h2>
        <p>See customer ratings and the credibility score.</p>
        <form class="link-entry" action="/link" method="get">
          ${ic('link')}<input aria-label="Amazon product link" name="url" type="text" inputmode="url" placeholder="Paste an Amazon link" required maxlength="4096" autocomplete="off" spellcheck="false">
          <button class="btn lime" type="submit">Check link ${ic('send')}</button>
        </form>
      </div>
      ${$('#welcomeArt').innerHTML}
    </section>
    <section class="launch-grid" aria-label="Quick actions">
      ${links.map(([id,label,description],i)=>`<a data-go="${id}" href="${esc(router.href(id))}" class="panel launch color-${[0,1,3][i]}">
        <span class="stat-head"><i>${ic(pages[id][1])}</i>${ic('send')}</span>
        <h2>${label}</h2><p>${description}</p></a>`).join('')}
    </section>
    ${pairWidgets(recentActivity(),workspaceOverview())}`;
}

function metrics(rows){
  const s=stats(rows),open=db.cases.filter(c=>!isClosed(c));
  const values=[fmt(s.n),s.trust===null?'—':s.trust+'<em>/100</em>',fmt(s.count),fmt(open.length)];
  const notes=[
    s.n===db.data.length?'All reviews in dataset':`of ${fmt(db.data.length)} in dataset`,
    fmt(s.retained)+' reviews retained',
    pct(s.count,s.n)+' of reviews',
    open.length?fmt(open.filter(c=>c.priority==='High').length)+' high priority':'No active investigations'
  ];
  return '<div class="metrics">'+metricNames.map((label,i)=>{
    const rate=i===1?s.retained/s.n:i===2?s.count/s.n:null;
    const ring=rate==null?'':`<span class="metric-ring" aria-hidden="true" style="--rate:${100*rate}%"></span>`;
    return `<section class="panel stat color-${i}">
      <button class="stat-link" data-go="${metricPages[i]}">
        <span class="stat-head"><i>${ic(['messages','shield','flag','case'][i])}</i>${label}</span>
        <strong>${values[i]}</strong><small>${notes[i]}</small>${ring}
      </button>
      <button class="info" data-act="metricInfo" data-val="${i}" title="${metricHints[i]}" aria-label="About ${label.toLowerCase()}">${ic('info')}</button>
    </section>`;
  }).join('')+'</div>';
}

function riskSignals(rows){
  const counts=signals.map((name,i)=>({name,i,n:rows.filter(r=>r.tags.includes(name)).length}));
  return '<div class="signal-list">'+counts.sort((a,b)=>b.n-a.n).map(({name,i,n})=>`
    <button class="signal signal-${i}" data-act="signalReviews" data-val="${i}" title="${pct(n,rows.length)} of selected reviews" ${n?'':'disabled'}>
      <span>${name}</span>${meter(100*n/rows.length)}<b>${fmt(n)}</b>
    </button>`).join('')+'</div>';
}

function ratingPlot(rows){
  const groups=buckets(rows,'rating');
  const bars=[1,2,3,4,5].map(stars=>{
    const group=groups.get(stars)||[],n=group.length,risk=group.filter(r=>flagged(r)).length;
    return {stars,n,risk};
  });
  const max=Math.max(...bars.map(b=>b.n),1);
  const rated=bars.reduce((total,b)=>total+b.n,0);
  return `<div class="rating-plot">
    <div class="keys"><span>Unflagged</span><span>Flagged</span></div>
    <div class="rating-columns">
      ${bars.map(({stars,n,risk})=>{
        const description=`${stars} stars · ${fmt(n-risk)} unflagged · ${fmt(risk)} flagged`;
        return `<button data-act="ratingReviews" data-val="${stars}" ${n?'':'disabled'} aria-label="${description}" title="${description}">
          <span class="rating-stack" style="height:${100*n/max}%">
            <b>${fmt(n)}</b>${risk?`<i class="flag" style="height:${100*risk/n}%"></i>`:''}<i class="pass" style="height:${100*(n-risk)/(n||1)}%"></i>
          </span>
          <span class="star-caption">${stars}${ic('star')}</span>
        </button>`;
      }).join('')}
    </div>
    ${rated<rows.length?hint(fmt(rows.length-rated)+' reviews have no rating.') : ''}
  </div>`;
}

function dashboardWidgetName(index,label){
  if(index===1&&!db.data.some(r=>r.date))return db.data.some(r=>r.rating)?'Reviews by rating':'Review breakdown';
  if(index===4&&!db.data.some(r=>r.seller))return db.data.some(r=>r.category)?'Priority categories':'Recent activity';
  return label;
}

function reviewPlot(rows){
  if(rows.some(r=>r.date))return box('Review activity',activity(rows),viewPage('analytics','Analytics'),'activity');
  if(rows.some(r=>r.rating))return box('Reviews by rating',ratingPlot(rows),viewPage('analytics','Analytics'),'activity');
  const count=rows.filter(r=>flagged(r)).length;
  return box('Review breakdown',distribution([['Unflagged',rows.length-count],['Flagged',count]],rows.length),
    viewPage('analytics','Analytics'),'activity');
}

function priorityPanel(rows){
  const sellers=rows.some(r=>r.seller);
  const groups=byRisk(rows,sellers?'seller':'category').slice(0,5);
  if(!groups.length)return recentActivity();
  return box(sellers?'Priority sellers':'Priority categories',groups.map(s=>{
    const label=sellers?s.name:s.name.replace(/_/g,' ');
    return `<button class="seller-row" data-act="${sellers?'seller':'categoryReviews'}" data-val="${esc(s.name)}">
      ${initials(label)}<span class="grow">${esc(label)}<small>${fmt(s.count)} flagged · ${fmt(s.n)} reviews</small></span>
      ${tag(score(s.trust),s.trust<75?'warm':'good')}</button>`;
  }).join(''),sellers?viewPage('sellers'):'<small>Trust score</small>','ranking');
}

function dashboardFilters(){
  const f=db.filters;
  const period=f.period==='Custom range'?(f.start||'Start')+' – '+(f.end||'End'):f.period;
  return [
    db.data.some(r=>r.date)||f.period!=='All dates'?btn('period',period,'calendar',f.period==='All dates'?'':'marked'):'',
    ...['category','market','seller'].map((key,i)=>{
      if(!f[key]&&!db.data.some(r=>r[key]))return '';
      return btn('filter',f[key]||['Category','Marketplace','Seller'][i],['layers','store','users'][i],f[key]?'marked':'',key);
    })
  ].join('');
}

function dashboard(rows){
  if(!db.data.length)return welcome();
  const filters=dashboardFilters();
  const header=androidNav?`<div class="page-head dash-head"><h1>Dashboard</h1>${runBtn()}</div>
    <div class="phone-dataset">
      ${btn('switchData',currentSet().name,'coins','dataset-choice')}
      ${btn('dashboardTools',filtersActive()?'Filtered':filters?'Filters':'Options','sliders',filtersActive()?'marked':'')}
    </div>`:`<div class="page-head dash-head">
      <div class="dashboard-heading"><h1>Dashboard</h1>${btn('switchData',currentSet().name,'coins','dataset-choice')}</div>
      ${group(btn('widgets','Customize','sliders')+btn('export','Export','export')+runBtn())}
    </div>
    <div class="dashboard-tools">
      ${filters?`<div class="dash-filters">${filters}${filtersActive()?btn('reset','Clear','close','bare tiny'):''}</div>`:''}
      <div class="dash-links">
        <a href="/link">${ic('link')}Amazon link</a>
        ${go('analyzer','Analyze review','bare')}
        ${mayImport()?go('bulk','Import CSV','bare'):''}
      </div>
    </div>`;
  if(!rows.length)return header+box('No reviews match your filters',group(btn('reset','Clear filters','refresh','lime')));
  const visible=i=>!db.hidden.has(i);
  const plot=visible(1)?reviewPlot(rows):'';
  const risk=visible(2)?box('Risk signals',riskSignals(rows),
    '<button class="info" data-act="signalHelp" aria-label="How risk signals work">'+ic('info')+'</button>','signals'):'';
  const queue=visible(3)?box('Investigation queue',listBlock(),viewPage('flagged'),'queue'):'';
  return header+(visible(0)?metrics(rows):'')+pairWidgets(plot,risk)+pairWidgets(queue,visible(4)?priorityPanel(rows):'');
}

Object.assign(actions,{
  dashboardTools:()=>{
    const filters=dashboardFilters();
    show('Dashboard options',`<div class="phone-options">
      ${filters?'<h3>Filter reviews</h3>'+filters+(filtersActive()?btn('reset','Clear filters','close','bare'):''):''}
      <h3>Dashboard</h3>${btn('widgets','Customize','sliders')}${btn('export','Export dashboard','export')}
    </div>`);
  },
  openCheck:i=>location.assign(router.href('analyzer')+'?classic=1&check='+encodeURIComponent(i)),
  openThread:i=>{navigate('ai');selectChat(i);},
  ratingReviews:v=>navigate('evidence',{field:'rating',value:Number(v)}),
  categoryReviews:v=>navigate('evidence',{field:'category',value:v}),
  signalReviews:i=>{navigate('evidence');statusFilter=signals[i];render();}
});
