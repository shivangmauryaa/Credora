'use strict';
// Review file preview and mapping stay local until Run analysis is selected.
function parseBulkCSV(input) {
  const text=input.replace(/^\uFEFF/,'');
  const result=[];
  let value='', row=[], inQuotes=false, afterQuote=false;
  function endField(){
    row.push(value.trim());
    if(row.length>150)throw Error('More than 150 columns. Export just the review fields and try again.');
    value=''; afterQuote=false;
  }
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inQuotes){
      if(c!=='"')value+=c;
      else if(text[i+1]==='"'){value+='"';i++;}
      else{inQuotes=false;afterQuote=true;}
    }else if(c===',')endField();
    else if(c==='\n'||c==='\r'){
      const hasValue=row.length||value||afterQuote;
      endField();
      if(!result.length&&!hasValue)throw Error('The first row must include column names.');
      if(hasValue)result.push(row);
      if(result.length>60001)throw Error('Import up to 60,000 reviews per dataset.');
      row=[];
      if(c==='\r'&&text[i+1]==='\n')i++;
    }else if(afterQuote){
      throw Error('Unexpected text after a closing quote near CSV row '+(result.length+1)+'.');
    }else if(c==='"'&&!value){inQuotes=true;}
    else value+=c;
  }
  if(inQuotes)throw Error('Unclosed quotation mark in the CSV.');
  if(row.length||value||afterQuote){endField();result.push(row);}
  if(result.length<2)throw Error('Include a header and at least one row of review data.');
  return result;
}

const bulkFields={
  text:['Review text','text','text_','review_text','review','content','body','review_body','feedback','comment','comments','description','review_content','reviewtext'],
  rating:['Rating','rating','ratings','stars','star_rating','score','overall','review_rating','review_score'],
  seller:['Seller','seller_name','seller','seller_id','merchant','vendor','store'],
  product:['Product','product','product_name','product_id','item','sku','asin'],
  category:['Category','category','product_category'],
  reviewer:['Reviewer ID','reviewer_id','user_id','reviewer','reviewerid','customer_id'],
  date:['Date','timestamp','review_date','date','created_at','time','posted_at'],
  market:['Marketplace','marketplace','market','source','platform'],
  sourceId:['Review ID','review_id','reviewid','source_id'],
  sourceURL:['Review URL','review_url','review_link'],
  url:['Product URL','product_url','listing_url'],
  model:['Listed model','model','listed_model','sku_model'],
  variant:['Reviewed variant','variant','reviewed_variant','reviewed_model'],
  launch:['Launch date','launch_date','release_date'],
  truth:['Evaluation label','label','truth','expected','ground_truth'],
  verified:['Verified purchase','verified_purchase','verified','is_verified']
};
function bulkHeader(name){return name.trim().toLowerCase().replace(/[\s.-]+/g,'_');}
function bulkMatch(headers){
  const keys=headers.map(bulkHeader), out=keys.map(()=>'');
  for(const [key,aliases] of Object.entries(bulkFields)){
    const i=aliases.slice(1).map(a=>keys.indexOf(a)).find(i=>i>=0&&!out[i]);
    if(i!==undefined)out[i]=key;
  }
  return out;
}
function bulkIndices(mapping){
  const map=Object.create(null);
  mapping.forEach((field,i)=>{if(field)map[field]=i;});
  return map;
}
function bulkInvalid(r,index,width){
  if(r.length>width)return 'Extra values beyond the header';
  if(!r[index.text]?.trim())return 'Missing review text';
  if(r[index.text].length>16000&&[...r[index.text]].length>16000)return 'Review exceeds 16,000 characters';
  if(Object.entries(index).some(([k,i])=>k!=='text'&&r[i]?.length>512&&[...r[i]].length>512))return 'Field exceeds 512 characters';
  const rating=r[index.rating];
  if(rating&&(!/^\d+(?:\.\d+)?$/.test(rating)||Number(rating)<1||Number(rating)>5))return 'Rating outside 1–5';
  return '';
}
// Each flagged review has one leading signal in the chart. Results retain every matching signal.
const bulkPriority=[1,0,3,2,6,4,5];
function bulkPrimary(r){
  for(const i of bulkPriority)if(r.tags.includes(signals[i]))return signals[i];
  return '';
}
function bulkPercent(flagged,total){
  if(!total)return '—';
  if(flagged>0&&flagged*1000<total)return '<0.1%';
  if(flagged<total&&(total-flagged)*1000<total)return '>99.9%';
  return pct(flagged,total);
}
function bulkMatchPhrase(row,signal){
  const phrases=[
    null,
    /(?:a )?(?:gift card|cash ?back|refund|free (?:sample|product)|discount|rebate)(?:\s+(?:in exchange )?for (?:an? )?(?:positive |five[- ]star |5[- ]star )?(?:review|rating))?|paid to review|for a review|in exchange for|कैशबैक/i,
    /\b(amazing|perfect|best|excellent|great|love)\b[\s\S]*?\b\1\b/i,
    row.rating>3?/\b(worst|awful|refund|terrible|poor|broken|hate|bad|disappointed|unhappy|failed|stopped|defective)\b/i:/\b(excellent|amazing|love|great|perfect|happy|good|clear|best|wonderful|recommend|pleased)\b/i,
    /must buy|buy (now|this)|everyone should|highly recommended|best (product|purchase) ever|five stars only/i,
    /[!?]{3,}/
  ];
  if(signal===signals[0])return row.text;
  return row.text.match(phrases[signals.indexOf(signal)]||/(?!)/)?.[0]||'';
}
function bulkValidateMap(mapping){
  const matched=mapping.filter(Boolean);
  if(!matched.includes('text'))return 'Choose a column for Review text.';
  if(new Set(matched).size!==matched.length)return 'Match each Credora field once. Set any extra columns to Skip.';
  return '';
}
function bulkDay(ms){
  const d=new Date(ms);
  return Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000;
}
function bulkDate(ms){return new Date(ms).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});}
function bulkFilter(list,query,period,order){
  const needle=query.trim().toLowerCase(),today=bulkDay(Date.now());
  return list.filter(x=>x.name.toLowerCase().includes(needle)&&(!period||today-bulkDay(x.time)<Number(period)))
    .sort((a,b)=>order*(a.time-b.time));
}

function importPanel(){return '<section id="bulkRoot" aria-label="Bulk analysis"></section>';}
function setupImport(){bulkController.mount();}
const bulkController=(()=>{
  const extra={
    sheet:'<path d="M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h8m-6-6v9m4-9v9"/>',
    diagonal:'<path d="M5 19 19 5M5 5h14v14"/>',
    arrow:'<path d="M3 12h18m-7-7 7 7-7 7"/>',
    back:'<path d="M21 12H3m7-7-7 7 7 7"/>',
    sortDown:'<path d="M12 3v18m-6-6 6 6 6-6"/>',
    sortUp:'<path d="M12 21V3m-6 6 6-6 6 6"/>',
    tick:'<circle cx="12" cy="12" r="9.5"/><path d="m7.7 12.2 2.7 2.7 5.9-6"/>',
    caution:'<path d="M10.3 4a2 2 0 0 1 3.4 0L22 18.5q1 2.1-1.6 2.1H3.6q-2.6 0-1.6-2.1ZM12 9v4.5m0 3.5v.1"/>',
    db:'<ellipse cx="12" cy="5.5" rx="8" ry="3.2"/><path d="M4 5.5v13c0 4.3 16 4.3 16 0v-13M4 12c0 4.3 16 4.3 16 0"/>',
    up:'<path d="m6 15 6-6 6 6"/>',left:'<path d="m14.5 5-7 7 7 7"/>',
    pause:'<path d="M8 4v16M16 4v16"/>', resume:'<path d="M6 3v18l14-9z"/>',
    fileFolder:'<path d="M2 19V5a1 1 0 0 1 1-1h6l2 2h10a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1ZM2 10h20"/>'
  };
  const svg=(name,cl='')=>`<svg class="icon b-i-${name} ${cl}" aria-hidden="true" viewBox="0 0 24 24">${extra[name]||'<use href="#i-'+name+'"/>'}</svg>`;
  const art=`<svg viewBox="0 0 138 122" class="b-paper" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <g transform="rotate(-9 54 60)" stroke="var(--ba-text)" stroke-width="2">
      <path d="M15 10q0-4 4-4h58l17 18v81q0 4-4 4H19q-4 0-4-4Z" fill="var(--panel)"/>
      <path d="M77 6v18h17"/><path stroke-opacity=".21" d="M26 28h39m-39 12h56M26 52h56M26 64h56M26 76h56M26 88h56"/>
    </g>
    <g stroke="var(--ba-text)" stroke-width="2">
      <path d="M53 17q0-4 4-4h54l19 19v78q0 4-4 4H57q-4 0-4-4Z" fill="var(--panel)"/>
      <path d="M111 13v19h19"/>
      <g stroke-width="1.45" stroke="var(--ba-bar)"><path d="M68 57h49v46H68Zm0 11h49m-49 12h49M68 91h49M84 57v46m17-46v46"/></g>
    </g>
    <rect x="44" y="33" rx="4" width="55" height="27" fill="#00623e"/>
    <text text-anchor="middle" x="71.5" y="52" fill="#fff" font-size="16" font-weight="700" font-family="Inter,Arial,sans-serif">CSV</text></svg>`;
  const action=(key,label,cl='b-button',data='',attrs='')=>`<button type="button" class="${cl}" data-bulk="${key}" data-value="${esc(data)}" ${attrs}>${label}</button>`;
  const iconBtn=(key,label,name,cl='b-icon',disabled=false)=>action(key,svg(name),cl,'',`aria-label="${esc(label)}" title="${esc(label)}" ${disabled?'disabled':''}`);
  const choice=(value,label,current)=>`<option value="${esc(value)}" ${String(current)===String(value)?'selected':''}>${esc(label)}</option>`;
  const fileInput='<input hidden type="file" id="bulkFile" accept=".csv,text/csv" aria-label="Choose review CSV">';
  const get=sel=>$('#bulkRoot '+sel);
  const root=()=>$('#bulkRoot');
  const statusText=str=>{const el=get('.b-ann');if(el)el.textContent=str;};
  const narrow=matchMedia('(max-width:980px)');
  const runList=new Map();
  const state={view:'home',id:null,hide:false,search:'',period:'',order:-1,page:0,pending:null,historyReady:false,historyError:false,
    job:null,reading:false,error:'',ticket:0,report:null,revPage:0,revText:'',signal:'',flaggedOnly:true,selected:null};
  const count=(n,item)=>fmt(n)+' '+item+(n===1?'':'s');
  const activeView=()=>page==='bulk'&&root();
  let owner=null, historyVersion=0;
  const pathToHome=()=>{state.view='home';state.error='';state.report=null;state.pending=null;state.reading=false;state.ticket++;};
  const resetFilters=()=>{state.search='';state.period='';state.order=-1;state.page=0;};
  function paint(html,scroll=false){
    if(!activeView())return;
    root().innerHTML=html+'<span class="b-ann" role="status" aria-live="polite"></span>';
    if(scroll)$('#page').scrollTop=0;
  }
  function mount(){
    if(owner!==session.owner){
      owner=session.owner;
      pathToHome();resetFilters();runList.clear();
      state.id=null;state.hide=false;state.historyReady=false;state.historyError=false;
    }
    if(state.report && state.report.rows!==db.data)pathToHome();
    if(!mayImport()&&state.pending)pathToHome();
    const app=root();
    app.addEventListener('click',click);
    app.addEventListener('change',change);
    app.addEventListener('input',e=>{
      const input=e.target;
      if(input.id==='bulkSearch'){
        state.search=input.value;state.page=0;state.hide=false;paintHistory();
      }else if(input.id==='bulkQuery'){
        state.revText=input.value;state.revPage=0;state.selected=null;paintResults();
      }
    });
    app.addEventListener('dragover',e=>{
      if(!e.dataTransfer?.types.includes('Files'))return;
      e.preventDefault();get('.b-upl')?.classList.add('over');
    });
    app.addEventListener('dragleave',e=>{if(!app.contains(e.relatedTarget))get('.b-upl')?.classList.remove('over');});
    app.addEventListener('drop',e=>{
      e.preventDefault();get('.b-upl')?.classList.remove('over');
      if(state.job||state.view==='results')return;
      const files=e.dataTransfer?.files;
      if(files?.length===1)preview(files[0]);else toast('Drop one CSV at a time.');
    });
    if(state.job)progressPage();
    else if(state.pending)mappingPage();
    else if(state.view==='results'&&state.report)resultsPage();
    else {state.view='home';homePage();}
    loadHistory();
  }
  async function loadHistory(){
    const version=++historyVersion;
    const wasError=state.historyError;
    try{
      const list=await api('/bulk-runs');
      if(version!==historyVersion||owner!==session.owner)return;
      runList.clear();
      for(const x of list){
        const id=String(x.id);
        runList.set(id,{...x,id,time:Date.parse(x.created)});
      }
      state.historyError=false;
    }catch{
      if(version!==historyVersion||owner!==session.owner)return;
      state.historyError=true;
    }
    state.historyReady=true;
    if(activeView()&&state.view==='home'&&!state.reading){
      if(state.historyError!==wasError)homePage();
      else paintHistory();
    }
  }
  function historyHeader(){
    return `<div class="b-top"><h1>Bulk analysis</h1>
      <div class="b-cluster b-entryTools">
       ${datasets.length>2?'<button type="button" class="b-link" data-go="compareRuns">Compare runs</button><i class="b-div"></i>':''}
       <button type="button" class="b-link" data-act="template">${svg('export')}CSV template</button><i class="b-div"></i>
       ${action('datasets',svg('db')+'Datasets'+svg('diagonal'))}
      </div></div>`;
  }
  function homePage(scroll=false){
    state.view='home';
    paint(`${historyHeader()}${fileInput}
      ${mayImport()?`
      <div class="b-upl" id="bulkDrop">
        ${art}
        <div class="b-uplInfo"><h2>${state.reading?'Reading your file…':'Drop a CSV file here'}</h2>
        <p>UTF-8 with a header row. Only review text is required.</p></div>
        ${action('file',svg('fileFolder')+'Choose file','b-button b-main')}
      </div>
      `:'<div class="b-msg">You can inspect saved runs. An owner, admin or analyst can upload a CSV.</div>'}
      ${state.error?`<div class="b-msg error" role="alert">${svg('caution')}<span>${esc(state.error)}</span>${iconBtn('dismiss','Dismiss','close')}</div>`:''}
      ${state.historyError?`<div class="b-msg issue">${svg('info')}<span>Could not refresh recent runs.</span>${action('reload','Retry','b-link')}</div>`:''}
      <div class="b-layout"><div class="b-list">
       <div class="b-line"><h2>Recent runs</h2>
        <div class="b-controls">
          <label class="b-search">${svg('search')}<input type="search" id="bulkSearch" value="${esc(state.search)}" placeholder="Search files" aria-label="Search files"></label>
          <label class="b-select dates">${svg('calendar')}<select aria-label="Filter by run date" id="bulkPeriod">
            ${[['','All dates'],['1','Today'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']].map(([v,t])=>choice(v,t,state.period)).join('')}
          </select>${svg('down')}</label>
        </div>
       </div>
       <div class="b-table" id="runsList"></div>
      </div><aside aria-label="Run details" class="b-aside"></aside></div>`,scroll);
    paintHistory();
  }
  function paginator(length,start,size,kind){
    const max=Math.ceil(length/size),index=Math.floor(start/size);
    const links=[];
    if(max>1){
      links.push(iconBtn('prev','Previous page','left','b-icon',index===0));
      let from=Math.max(0,Math.min(index-1,max-3));
      for(let i=from;i<Math.min(max,from+3);i++){
        links.push(action('page',String(i+1),'b-num',i,`aria-label="Page ${i+1}" ${i===index?'aria-current="page"':''}`));
      }
      links.push(iconBtn('next','Next page','right','b-icon',index===max-1));
    }
    return `<div class="b-footer"><span>${fmt(start+1)}–${fmt(Math.min(length,start+size))} of ${count(length,kind)}</span><div class="b-nav">${links.join('')}</div></div>`;
  }
  function fileHelp(){
    return `<div class="b-line"><h2>CSV format</h2></div>
      <p class="b-sub">Use one row per review. You can match your column names after upload.</p>
      <div class="b-schema">
        <div><code>text</code><b>Required</b></div>
        <div><code>rating</code><span>1 to 5</span></div>
        <div><code>seller</code><span>Name or ID</span></div>
        <div><code>timestamp</code><span>YYYY-MM-DD</span></div>
      </div>
      <details><summary>Other supported columns</summary><p class="b-sub">Product, category, marketplace, reviewer ID and verified purchase. Labels are excluded from screening.</p></details>
      <div class="b-notice">${svg('lock')}<span>Up to 32 MB and 60,000 rows. Runs are saved in your local workspace.</span></div>`;
  }
  function paintHistory(){
    if(!get('#runsList'))return;
    const list=bulkFilter([...runList.values()],state.search,state.period,state.order);
    const size=8;
    state.page=Math.max(0,Math.min(state.page,Math.ceil(list.length/size)-1));
    const start=state.page*size,items=list.slice(start,start+size);
    let selected=items.find(x=>x.id===state.id)||items[0];
    if(selected)state.id=selected.id;
    const unrelated=!list.length&&(state.search||state.period);
    const blank=`<div class="b-empty">${svg(unrelated?'search':'history')}
       <h3>${unrelated?'No matching files':state.historyReady?'No runs yet':'Loading history…'}</h3>
       <p>${unrelated?'Try another file name or date range.':'After your first analysis, select a run here to inspect flagged reviews and export results.'}</p>
       ${unrelated?action('clear','Clear filters','b-link'):action('rules',svg('info')+'How reviews are checked','b-link')}
      </div>`;
    get('#runsList').innerHTML=`<div class="b-tr b-th"><span>File name</span><span>Analyzed</span><span>Flagged</span><span>Skipped</span>
        <span>${action('sort','Run date'+svg(state.order<0?'sortDown':'sortUp'),'b-sort','','aria-label="Sort by date, '+(state.order<0?'oldest':'newest')+' first"')}</span></div>
      ${!list.length?blank:items.map(x=>action('pick',`<span>${svg('sheet')}<strong title="${esc(x.name)}">${esc(x.name)}</strong></span><span data-key="Analyzed">${fmt(x.total)}</span><span data-key="Flagged">${svg('flag','warn')}${fmt(x.flagged)}</span><span data-key="Skipped">${fmt(x.skipped)}</span><span title="${esc(new Date(x.time).toLocaleString())}">${bulkDate(x.time)}</span>`,'b-tr '+(!state.hide&&x===selected?'active':''),x.id,`aria-pressed="${!state.hide&&x===selected}" aria-label="${esc(x.name)}, ${x.total} analyzed, ${x.flagged} flagged, ${x.skipped} skipped, ${bulkDate(x.time)}"`)).join('')}
      ${list.length?paginator(list.length,start,size,'run'):''}`;
    const aside=get('.b-aside');
    aside.hidden=!!selected&&state.hide;
    get('.b-layout').classList.toggle('single',aside.hidden);
    aside.innerHTML=selected?inspector(selected):fileHelp();
    statusText(count(list.length,'run'));
  }
  function inspector(item){
    const parts=item.counts.map((n,i)=>({name:signals[i],n})).filter(s=>s.n>0).sort((a,b)=>b.n-a.n);
    return `<div class="b-line"><h2>Run details</h2>${iconBtn('hide','Close run details','close')}</div>
      <div class="b-file">${svg('sheet')}<div><h3>${esc(item.name)}</h3>
      <div class="b-status">${svg('tick')}Completed <time>${bulkDate(item.time)}</time></div></div></div>
      <div class="b-meterHead"><div class="b-label">Flagged reviews</div>
       <div class="b-metric"><strong>${fmt(item.flagged)}</strong><span>of ${fmt(item.total)}</span><b class="${item.flagged?'':'zero'}">${esc(bulkPercent(item.flagged,item.total))}</b></div>
      </div>
      <div class="b-signals"><div class="b-label" title="Each flagged review is counted once under its primary signal.">Primary signals</div>
      ${parts.length?parts.map(s=>action('signal',`<span>${esc(s.name)}</span><i><u style="width:${(s.n/parts[0].n*100).toFixed(2)}%"></u></i><b>${fmt(s.n)}</b>`,'b-bar',s.name)).join(''):'<p class="b-sub">No reviews reached the flagging threshold.</p>'}
      </div>
      <div class="b-line b-rActions">${action('view','View results'+svg('arrow'),'b-button b-main')+iconBtn('download','Export run as CSV','export','b-button')}</div>`;
  }
  function change(e){
    const t=e.target;
    if(t.id==='bulkFile'&&t.files[0]){const file=t.files[0];t.value='';preview(file);}
    else if(t.id==='bulkPeriod'){state.period=t.value;state.page=0;state.hide=false;paintHistory();}
    else if(t.hasAttribute('data-match')){
      state.pending.mapping[Number(t.dataset.match)]=t.value;validateMapping();
    }else if(t.id==='bulkSignal'){
      state.signal=t.value;state.revPage=0;state.selected=null;paintResults();
    }
  }
  async function preview(file){
    if(!file)return;
    if(!mayImport())return toast('This role cannot import reviews.');
    if(busy||state.job){toast('Finish or cancel the current run before adding another file.');return;}
    if(state.view==='results')pathToHome();
    const ticket=++state.ticket;
    state.reading=true;state.error='';
    if(state.view==='home')homePage();
    try{
      if(!/\.csv$/i.test(file.name)&&file.type!=='text/csv')throw Error('Choose a CSV file. Export spreadsheets as CSV first.');
      if(file.size>32*1024*1024)throw Error('CSV files may be up to 32 MB.');
      const bytes=await file.arrayBuffer();
      if(ticket!==state.ticket)return;
      if(!activeView()){state.reading=false;return;}
      let csvText;
      try{csvText=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
      catch{throw Error('Save the file as UTF-8 CSV, then try again.');}
      if(csvText.includes('\0'))throw Error('Choose a UTF-8 text CSV.');
      const rows=parseBulkCSV(csvText),headers=rows.shift();
      if(rows.length>60000)throw Error('Import up to 60,000 reviews per dataset.');
      if(!headers.some(Boolean))throw Error('The first row must include column names.');
      if(headers.length===1&&/[;\t]/.test(headers[0]))throw Error('Use a comma as the separator when exporting your CSV.');
      state.pending={file,name:file.name,headers,rows,mapping:bulkMatch(headers),issues:[]};
      state.reading=false;mappingPage(true);
    }catch(err){
      if(ticket!==state.ticket)return;
      if(!activeView()){state.reading=false;return;}
      state.reading=false;state.error=err.message||'Could not read this CSV.';
      if(state.pending)mappingPage();else homePage();
    }
  }
  function mappingPage(scroll=false){
    state.view='map';
    const {headers,name,rows,mapping}=state.pending;
    paint(`${historyHeader()}${fileInput}
      <div class="b-meta">${svg('sheet')}<strong class="b-fileName">${esc(name)}</strong><span>·</span>${count(rows.length,'row')}<span>·</span>${count(headers.length,'column')}${action('file','Replace file','b-link')}</div>
      ${state.error?`<div role="alert" class="b-msg error">${esc(state.error)}</div>`:''}
      <div class="b-line b-mapHead"><div><h2>Match columns</h2><p class="b-sub">Check the matches before saving this run and any skipped row previews to your workspace.</p></div>
      <span class="b-status" id="matchScore"></span></div>
      <div class="b-fields">
        <div class="b-maprow"><span>CSV column</span><span>Credora field</span><span>Sample value</span></div>
        ${headers.map((h,i)=>{
          const fieldName=esc(h||'Column '+(i+1)), label=bulkFields.truth.slice(1).includes(bulkHeader(h)), sample=rows[0][i]||'—';
          return `<div class="b-maprow">
            <code title="${fieldName}">${fieldName}</code>
            <label class="b-select"><select aria-label="Match ${fieldName}" data-match="${i}">
              ${choice('','Skip',mapping[i])}
              ${Object.entries(bulkFields).filter(([k])=>!label||k==='truth').map(([k,v])=>choice(k,v[0],mapping[i])).join('')}</select>${svg('down')}</label>
            <span title="${esc(sample.slice(0,420))}">${esc(sample.slice(0,160))}</span>
          </div>`;
        }).join('')}
      </div>
      <div id="validation" aria-live="polite"></div>
      <div class="b-line b-base">${action('back',svg('back')+'Back','b-link')}
        <div class="b-hgroup"><span class="b-sub" id="reviewCount"></span>${action('start','Run analysis'+svg('arrow'),'b-button b-main','','id="runImport"')}</div>
      </div>`,scroll);
    validateMapping();
  }
  function validateMapping(){
    const f=state.pending;
    const problem=bulkValidateMap(f.mapping);
    const indices=bulkIndices(f.mapping);
    const issues=[];
    if(!problem)f.rows.forEach((r,i)=>{
      const reason=bulkInvalid(r,indices,f.headers.length);
      if(reason)issues.push({row:i+1,reason,rating:(r[indices.rating]||'').slice(0,80),text:(r[indices.text]||'').slice(0,140)});
    });
    f.issues=issues;
    const n=f.mapping.filter(Boolean).length,valid=problem?0:f.rows.length-issues.length;
    const invalid=problem||!valid;
    get('#matchScore').innerHTML=(problem?'':svg('tick'))+n+' of '+f.mapping.length+' matched';
    get('#runImport').disabled=!!invalid;
    get('#reviewCount').textContent=problem?'':fmt(valid)+' valid '+(valid===1?'review':'reviews');
    get('#validation').innerHTML=problem?`<div class="b-msg error">${svg('caution')}${problem}</div>`:
      issues.length?`<div class="b-msg issue">${svg('caution')}<span>${valid?count(issues.length,'row')+' will be skipped.':'No valid reviews.'} Inspect the affected rows before continuing.</span>${action('issues','View rows','b-plain')}</div>`:
      `<div class="b-msg">${svg('tick')}All rows are ready for analysis.</div>`;
  }
  function skippedInfo(issues,offset=0){
    const shown=issues.slice(offset,offset+10);
    show('Skipped rows',hint('Row numbers start at 1 after the header. The original file is unchanged.')+
      table(['Row','Issue','Rating','Review'],shown.map(x=>[x.row,esc(x.reason),esc(x.rating||'—'),'<span class="clip">'+esc(x.text||'—')+'</span>']))+
      group((offset?btn('bulkSkipPage','Previous','','',offset-10):'')+(offset+10<issues.length?btn('bulkSkipPage','Next','right','',offset+10):'')+btn('bulkSkipExport','Download skipped CSV','export','lime')),true);
  }
  const getIssues=()=>state.pending?.issues||state.report?.issues||[];
  actions.bulkSkipPage=offset=>skippedInfo(getIssues(),Number(offset));
  actions.bulkSkipExport=()=>csv('Credora-skipped',getIssues());

  function progressPage(){
    const job=state.job;
    state.view='busy';
    paint(`<section class="b-progress b-panelEnter">
      <div class="b-file">${svg('sheet')}<div><h3>${esc(state.pending.name)}</h3><small>Local analysis · ${count(state.pending.rows.length,'row')}</small></div></div>
      <div class="b-line"><h2 id="stage">Reading reviews</h2><span id="percent"></span></div>
      <progress max="100" value="0" aria-label="Analysis progress"></progress><div class="b-sub" id="processed" role="status"></div>
      <div class="b-line b-buttons">${action('cancel','Cancel','b-link')+action('pause',svg('pause')+'Pause','b-button')}</div>
    </section>`,true);
    if(job)refreshJob(job);
  }
  function refreshJob(job){
    if(!get('#processed'))return;
    get('#stage').textContent=job.paused?'Analysis paused':job.stage;
    get('#percent').textContent=job.percent+'% overall';
    get('progress').value=job.percent;
    get('#processed').textContent=job.label;
    const paused=get('[data-bulk=pause]');
    paused.innerHTML=job.paused?svg('resume')+'Resume':svg('pause')+'Pause';
    paused.disabled=get('[data-bulk=cancel]').disabled=job.committing||job.changing;
  }
  // Pause/cancel are acknowledged by the same server task that scores the file.
  async function progress(job,command='status'){
    if(job!==state.job||job.committing||job.changing)return;
    const change=command!=='status';
    if(change){job.changing=true;refreshJob(job);}
    const seq=++job.request;
    try{
      const data=await api('/bulk-progress/'+job.run+'?command='+command,'POST');
      if(state.job!==job||seq!==job.request||job.committing||data.stage==='idle')return;
      job.paused=data.paused;
      job.committing=data.saving||data.cancelled;
      job.stage=data.cancelled?'Canceling analysis':data.stage;
      const total=data.total||state.pending.rows.length;
      const step=data.total?2:1;
      job.percent=data.saving?95:Math.floor(step===1?15*data.done/total:15+80*data.done/total);
      job.label=data.saving?count(total,'review')+' checked':
        'Step '+step+' of 2 · '+fmt(data.done)+' of '+count(total,step===1?'row':'review');
    }catch(error){
      if(change&&job===state.job)toast(error.message);
    }finally{
      if(change)job.changing=false;
      if(job===state.job)refreshJob(job);
    }
  }
  async function track(job){
    while(job===state.job&&!job.committing){
      await new Promise(resolve=>setTimeout(resolve,300));
      await progress(job);
    }
  }
  function start(){
    const pending=state.pending;
    if(!pending||state.job||state.reading||get('#runImport')?.disabled||!mayImport())return;
    saving(async()=>{
      // HTTP on a LAN address supports getRandomValues, but can lack randomUUID.
      const run=crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte=>byte.toString(16).padStart(2,'0')).join('');
      const job=state.job={run,request:0,stage:'Reading reviews',label:'Uploading to your local workspace',percent:0};
      state.error='';progressPage();
      let saved=false;
      try{
        const params=new URLSearchParams({name:pending.name,run,mapping:JSON.stringify(bulkIndices(pending.mapping))});
        const upload=api('/datasets?'+params,'POST',pending.file);
        track(job);
        const data=await upload;
        saved=true;
        Object.assign(job,{committing:true,stage:'Opening results',label:count(data.imported,'review')+' saved',percent:100});
        refreshJob(job);
        await hydrate(await api('/workspace'));
        await loadHistory();
        const id=String(data.id),meta=runList.get(id);
        if(!meta)throw Error('Refresh recent runs to open the analysis.');
        const ds=await loadReport(meta);
        state.job=null;state.pending=null;resetFilters();
        displayReport(meta,ds);
      }catch(e){
        state.job=null;
        if(saved){
          pathToHome();
          state.error='Your run was saved. '+e.message;
          homePage(true);loadHistory();
        }else if(e.message.includes('Analysis canceled')){
          state.error='';mappingPage(true);toast(e.message);
        }else{
          state.error=e.message||'Analysis failed. Please try again.';
          mappingPage(true);
        }
      }
    });
  }
  async function loadReport(meta,downloadOnly=false){
    if(!meta)throw Error('Select a saved run first.');
    if(!downloadOnly&&String(currentSet().id)!==meta.id){
      await preference({active:Number(meta.id)});
      await hydrate(await api('/workspace'));
      if(String(currentSet().id)!==meta.id)throw Error('The active dataset changed. Reopen this run.');
    }
    const path='/datasets/'+meta.id;
    const rows=String(currentSet().id)===meta.id?db.data:(await api(path+'/reviews')).rows;
    // The import service assigns IDs before skipping invalid rows.
    for(const row of rows){row.row??=Number(row.id.slice(2));row.normal??=norm(row.text);}
    const issues=meta.hasIssues&&!downloadOnly?await api(path+'/skipped'):[];
    return {rows,issues};
  }
  function records(rows,threshold){
    return rows.map(({row,id,text,rating,seller,product,category,reviewer,market,date,verified,score,ruleScore,generatedScore,tags,tone,decision,note,sourceId,sourceURL,url,model,variant,launch,timestamp,truth})=>({
      row,id,text,rating,seller,product,category,reviewer_id:reviewer,marketplace:market,date,verified_purchase:verified,
      review_id:sourceId,review_url:sourceURL,product_url:url,model,variant,launch_date:launch,timestamp,label:truth,
      tone,screening:score>=threshold?'Flagged':'Unflagged',score,rule_score:ruleScore,generated_score:generatedScore,signals:tags.join(' | '),decision:decision||'',note:note||''
    }));
  }
  function exportRun(meta,rows,suffix=''){
    csv(meta.name.replace(/\.csv$/i,'')+'-analysis'+suffix,records(rows,meta.threshold));
  }
  function openRun(id,mode='',signal=''){
    return saving(async()=>{
      const external=mode==='fromDatasets';
      if(!external&&!runList.has(String(id)))await loadHistory();
      const meta=external?(await historyList()).find(run=>run.id===String(id)):runList.get(String(id));
      const downloadOnly=mode==='download';
      const ds=await loadReport(meta,downloadOnly);
      if(external){
        pathToHome();
        navigate('bulk');
      }
      if(downloadOnly)exportRun(meta,ds.rows);
      else if(activeView())displayReport(meta,ds,signal);
    });
  }
  function displayReport(meta,ds,signal=''){
    state.view='results';state.report={...meta,rows:ds.rows,issues:ds.issues};
    state.selected=null;state.id=meta.id;state.hide=false;
    state.revPage=0;state.signal=signal;state.flaggedOnly=meta.flagged>0;state.revText='';
    resultsPage(true);
  }
  function resultMatches(){
    const r=state.report,needle=state.revText.trim().toLowerCase();
    return r.rows.filter(x=>(!state.flaggedOnly||x.score>=r.threshold)&&
      (!state.signal||bulkPrimary(x)===state.signal)&&
      (!needle||[x.text,x.seller,x.product,String(x.row),x.id].some(v=>v.toLowerCase().includes(needle))));
  }
  function resultsPage(scroll=false){
    const r=state.report;
    paint(`${action('back',svg('back')+'Bulk analysis','b-link b-back')}
     <div class="b-top">
       <div class="b-hgroup b-resultHead"><h1>${esc(r.name)}</h1><span class="b-status">${svg('tick')}Complete</span></div>
       <div class="b-hgroup">${(mayImport()?action('new',svg('plus')+'New analysis'):'')+action('export',svg('export')+'Export CSV','b-button b-main')}</div>
     </div>
     <div class="b-meta"><span>${count(r.total,'review')} analyzed</span><span>·</span><strong>${fmt(r.flagged)} flagged</strong><span>·</span>${r.issues.length?action('issues',count(r.skipped,'row')+' skipped','b-plain'):count(r.skipped,'row')+' skipped'}</div>
     ${r.skipped&&!r.hasIssues?'<p class="b-sub">This earlier import has a skipped count only. Row details were not recorded.</p>':''}
     <div class="b-actions">${go('campaigns','Find campaigns')+go('impact','Rating impact')+go('insights','Customer insights')+go('assistant','Ask Credora')+go('brief','Evidence report')+go('compareRuns','Compare runs')}</div>
     <div class="b-tabs">
        ${action('flags','Flagged&nbsp; '+fmt(r.flagged),'b-tab','',`aria-pressed="${state.flaggedOnly}"`)}
        ${action('all','All reviews&nbsp; '+fmt(r.total),'b-tab','',`aria-pressed="${!state.flaggedOnly}"`)}
     </div>
     <div class="b-layout b-report"><div class="b-list">
       <div class="b-controls">
        <label class="b-search">${svg('search')}<input type="search" id="bulkQuery" aria-label="Search reviews" placeholder="Search reviews" value="${esc(state.revText)}"></label>
        <label class="b-select"><select aria-label="Filter by primary signal" title="Filter by primary signal" id="bulkSignal">${choice('','All signals',state.signal)}${signals.map(s=>choice(s,s,state.signal)).join('')}</select>${svg('down')}</label>
       </div>
       <div class="b-table" id="reviewList"></div>
      </div><aside class="b-aside" aria-label="Review details"></aside>
     </div>`,scroll);
    paintResults();
  }
  function paintResults(){
    const report=state.report, list=resultMatches();
    const size=8;
    state.revPage=Math.max(0,Math.min(state.revPage,Math.ceil(list.length/size)-1));
    const start=state.revPage*size,items=list.slice(start,start+size);
    const item=items.find(x=>x.row===state.selected)||items[0];
    state.selected=item?.row||null;
    const none=state.flaggedOnly&&!report.flagged;
    get('#reviewList').innerHTML=`<div class="b-tr b-th"><span>Row</span><span>Review</span><span>Rating</span><span>Primary signal</span></div>
     ${!items.length?`<div class="b-empty">${svg(none?'tick':'search')}<h3>${none?'No flagged reviews':'No reviews matched'}</h3>
      <p>${none?'None of the reviews reached the screening threshold.':'Change the search or the signal filter.'}</p>
      ${none?action('all','View all reviews','b-link'):action('clearResults','Clear filters','b-link')}</div>`:items.map(r=>{
        const primary=state.signal||bulkPrimary(r);
        return action('row',`<span>${fmt(r.row)}</span><span><strong>${esc(r.text.slice(0,180))}</strong></span>
         <span>${r.rating?svg('star','gold')+r.rating:'—'}</span>
         <span>${primary?(r.score>=report.threshold?svg('flag','warn'):'')+esc(primary)+(r.tags.length>1?'<small class="b-count">+'+(r.tags.length-1)+'</small>':''):'—'}</span>`,
         'b-tr '+(item===r?'active':''),r.row,`aria-pressed="${item===r}"`);
      }).join('')+paginator(list.length,start,size,'review')}`;
    const aside=get('.b-aside');
    aside.hidden=!item;
    get('.b-layout').classList.toggle('single',!item);
    aside.innerHTML=item?reviewPanel(item,list):'';
    statusText(count(list.length,'review'));
  }
  function reviewPanel(row,list){
    const i=list.indexOf(row),signal=state.signal||bulkPrimary(row);
    const detail=bulkMatchPhrase(row,signal);
    const marker=detail?row.text.indexOf(detail):-1;
    const marked=marker<0?esc(row.text):esc(row.text.slice(0,marker))+'<mark>'+esc(detail)+'</mark>'+esc(row.text.slice(marker+detail.length));
    const seller=[row.seller,row.product,row.date?dateLabel(row.date):''].filter(Boolean).map(esc).join(' · ');
    const other=row.tags.includes(signals[0])&&state.report.rows.find(r=>r.normal&&r.normal===row.normal&&r.row!==row.row);
    const messages=[
      'The wording matches another row after ignoring spacing, punctuation and case.',
      'The wording mentions a possible reward. Check whether it was conditional on leaving a review.',
      'The review repeats the same term of praise.',
      'The '+row.rating+'-star rating and the '+row.tone.toLowerCase()+' wording point in different directions.',
      'This phrase may be promotional. Check the surrounding context.',
      'Several exclamation or question marks appear together.',
      'The local model gave this wording a generated-text score of '+row.generatedScore+'/100. Check the review in context.'
    ];
    const flags=[signal,...row.tags.filter(t=>t!==signal)].filter(Boolean);
    return `<div class="b-line"><h2>Row ${fmt(row.row)}</h2><div class="b-cluster">
      ${iconBtn('rowPrev','Previous review','up','b-icon',i<=0)+iconBtn('rowNext','Next review','down','b-icon',i===list.length-1)}
     </div></div>
     ${seller?`<p class="b-sub">${seller}</p>`:''}
     <div class="b-stars">${row.rating?[1,2,3,4,5].map(n=>svg('star',n<=Math.round(row.rating)?'gold':'')).join('')+'<small>'+row.rating+' / 5</small>':'<small>Unrated</small>'}</div>
     <div class="b-quote" dir="auto">“${marked}”</div>
     ${flags.map(s=>`<div class="b-finding"><h3>${svg(row.score>=state.report.threshold?'flag':'info',row.score>=state.report.threshold?'warn':'')}${esc(s)}</h3>
        <p class="b-sub">${esc(messages[signals.indexOf(s)])}</p>
        ${s===signals[0]&&other?action('duplicate','View matching row '+fmt(other.row),'b-link',other.row):''}</div>`).join('')||
      '<div class="b-finding"><h3>'+svg('tick')+'No signals found</h3><p class="b-sub">No wording rule or model flag matched this review.</p></div>'}
     ${row.decision?`<p class="b-sub">Decision · ${esc(row.decision)}</p>`:''}
     ${action('openReview','Open review '+svg('diagonal'),'b-button b-reviewLink')}
     <div class="b-info">Local checks highlight patterns for inspection. They cannot establish authenticity.</div>
     ${action('upList',svg('up')+'Back to reviews','b-link b-mob')}`;
  }
  function jumpTo(id){
    state.signal='';state.revText='';state.flaggedOnly=false;
    const index=state.report.rows.findIndex(r=>r.row===id);
    if(index<0)return;
    state.selected=id;state.revPage=Math.floor(index/8);resultsPage();
    if(narrow.matches)get('.b-aside').scrollIntoView({block:'start'});
  }
  function exportMenu(){
    const r=state.report,items=resultMatches();
    show('Export CSV',hint('Exports include source row numbers, review text, ratings, matched signals, rule scores and model scores.')+
      line('File',r.name)+group(btn('bulkAllCSV','All '+count(r.total,'review'),'export','lime')+
        (items.length&&items.length!==r.total?btn('bulkViewCSV','Current selection ('+fmt(items.length)+')','filter'):'')+
        (r.issues.length?btn('bulkSkipExport','Skipped rows ('+fmt(r.skipped)+')','export'):''))
      +hint('Reviewer IDs are replaced with local aliases. Review text may still contain personal information.'));
  }
  actions.bulkAllCSV=()=>{exportRun(state.report,state.report.rows);close();};
  actions.bulkViewCSV=()=>{exportRun(state.report,resultMatches(),'-selection');close();};
  function rules(){
    show('How reviews are checked',hint('Credora checks wording, repeated reviews and rating mismatches, then runs its local text classifier. Labels in your CSV are excluded.')+
      signals.slice(0,6).map((s,i)=>line(s,[70,80,50,55,25,15][i]+' points')).join('')+
      line(signals[6],'Model score from 0 to 100')+
      hint('The higher of the rule total and the model score sets the screening score, up to 100. A score of 50 or higher flags a review for inspection. Each flag is counted once under its primary signal.')+
      hint('Recent runs show the original screening results. Later decisions and threshold changes appear in the dashboard.'));
  }
  function click(e){
    const b=e.target.closest('[data-bulk]');
    if(!b||busy&&!['pause','cancel'].includes(b.dataset.bulk))return;
    const key=b.dataset.bulk,value=b.dataset.value;
    switch(key){
      case 'dismiss':state.error='';homePage();break;
      case 'file':get('#bulkFile').click();break;
      case 'datasets':navigate('datasets');break;
      case 'reload':loadHistory();break;
      case 'rules':rules();break;
      case 'hide':state.hide=true;paintHistory();break;
      case 'pick':state.id=value;state.hide=false;paintHistory();if(narrow.matches)get('.b-aside').scrollIntoView({block:'start'});else get('.b-tr.active')?.focus({preventScroll:true});break;
      case 'clear':resetFilters();homePage();break;
      case 'sort':state.order*=-1;state.page=0;paintHistory();break;
      case 'next':case 'prev':case 'page':{
        const home=state.view==='home',prop=home?'page':'revPage';
        state[prop]=key==='page'?Number(value):state[prop]+(key==='next'?1:-1);
        if(home)paintHistory();else{state.selected=null;paintResults();}
        if(narrow.matches)get('.b-list').scrollIntoView({block:'start'});
        break;
      }
      case 'back':case 'new':pathToHome();homePage(true);if(key==='new')get('#bulkFile').click();break;
      case 'issues':skippedInfo(getIssues());break;
      case 'start':start();break;
      case 'cancel':if(state.job)progress(state.job,'cancel');break;
      case 'pause':if(state.job)progress(state.job,state.job.paused?'resume':'pause');break;
      case 'download':case 'view':openRun(state.id,key);break;
      case 'signal':openRun(state.id,'',value);break;
      case 'openReview':{
        const entry=state.report.rows.find(r=>r.row===state.selected);
        if(entry)review(entry.id);
        break;
      }
      case 'export':exportMenu();break;
      case 'clearResults':case 'flags':case 'all':
        if(key!=='clearResults')state.flaggedOnly=key==='flags';
        state.revPage=0;state.revText='';state.signal='';state.selected=null;resultsPage();break;
      case 'row':
        state.selected=Number(value);paintResults();
        if(narrow.matches)get('.b-aside').scrollIntoView({block:'start'});
        else get('.b-tr.active')?.focus({preventScroll:true});
        break;
      case 'duplicate':jumpTo(Number(value));break;
      case 'upList':get('.b-list').scrollIntoView({block:'start'});break;
      case 'rowPrev':case 'rowNext':{
        const items=resultMatches(),idx=items.findIndex(r=>r.row===state.selected)+(key==='rowNext'?1:-1);
        if(items[idx]){state.selected=items[idx].row;state.revPage=Math.floor(idx/8);paintResults();get('[data-bulk='+key+']')?.focus({preventScroll:true});}
        break;
      }
    }
  }
  async function historyList(){
    const records=await api('/bulk-runs');
    return records.map(r=>({...r,id:String(r.id),time:Date.parse(r.created)}));
  }
  async function restore(id){
    const rows=String(currentSet().id)===id?db.data:(await api('/datasets/'+id+'/reviews')).rows;
    for(const r of rows){r.normal??=norm(r.text);r.row??=Number(r.id.slice(2));}
    return {rows};
  }
  return {mount,preview,historyList,restore,openRun};
})();
function previewCSV(file){return bulkController.preview(file);}
