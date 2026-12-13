'use strict';
// Only the selected dataset's rows live in the browser. Every write is authorized
// and committed by FastAPI before the interface reports success.
let session=null,busy=false;
const accountId=$('.profile').dataset.account;
const mayManage=()=>['Owner','Admin'].includes(session.role);
const mayImport=()=>mayManage()||session.role==='Analyst';
const currentSet=()=>datasets[dataset];
const pathFor=path=>'/datasets/'+currentSet().id+path;
const filtersForApi=()=>({...db.filters,start:db.filters.start||null,end:db.filters.end||null});

async function api(path,method='GET',data,options={}){
  const headers={'X-Account':accountId};
  const owner=options.owner??session?.owner;
  if(owner)headers['X-Workspace']=String(owner);
  if(options.version!=null)headers['If-Match']=String(options.version);
  let payload;
  if(data instanceof File){
    payload=data;headers['Content-Type']='text/csv';
  }else if(data!==undefined){
    payload=JSON.stringify(data);headers['Content-Type']='application/json';
  }
  const response=await fetch('/api'+path,{method,headers,body:payload,cache:'no-store'});
  if(response.status===401){location.replace('/sign-in');throw Error('Please sign in again.');}
  if(!response.ok){
    const result=await response.json().catch(()=>({}));
    throw Error(result.detail||'Could not complete this request. Please retry.');
  }
  return response.json();
}
function issue(error){
  if(modal.open){
    let node=$('#error',body)||$('#workspaceError',body);
    if(!node){
      node=document.createElement('p');node.className='error';node.id='workspaceError';body.prepend(node);
    }
    node.hidden=false;node.textContent=error.message;
  }else toast(error.message);
}
async function saving(fn){
  if(busy)return;
  busy=true;
  try {return await fn();} catch(error){issue(error);} finally {busy=false;}
}
function restoreMeta(state){
  for(const key of ['threshold','cases','docs','jobs','version','log','read'])db[key]=state[key];
  currentSet().version=state.version;
  db.watch=new Set(state.watch);
  db.notes=new Map();
  for(const n of state.notes){
    const key=n.field+':'+n.name;
    if(!db.notes.has(key))db.notes.set(key,[]);
    db.notes.get(key).push(n.note);
  }
  if(state.decision)Object.assign(findRow(state.decision.id),state.decision);
}
async function mutate(path,data,after,method='POST'){
  return saving(async()=>{
    const state=await api(pathFor(path),method,data,{version:db.version});
    restoreMeta(state);
    after(state);
  });
}
const preference=values=>api('/preferences','PATCH',values);
function markRead(){
  const workspace=db;
  api(pathFor('/notifications/read?through='+db.log[0].id),'POST').then(()=>{
    if(db!==workspace)return;
    db.read=true;navigation();
  }).catch(issue);
}
function checkPermissions(root){
  if(!session)return;
  if(session.role==='Viewer'){
    const edits=new Set(['audit','newcase','moderate','saveEvidence','note','watch','caseForReview',
      'analysisCase','auditCase','assign','requestEvidence','escalate','resolve','auditEntity','entityCase',
      'updateCase','priority','evidenceCase','caseNote','caseEscalate','approval','merge','falsePositive',
      'reopen','resolveCase']);
    for(const el of $$('button[data-act]',root)){
      if(!edits.has(el.dataset.act))continue;
      el.disabled=true;el.title='Viewer access is read-only';
    }
  }
  if(!mayManage()&&$('[name=value][type=range]',root)){
    const apply=$('#edit button.lime',root);
    if(apply){apply.disabled=true;apply.title='Only owners and admins can change the threshold';}
  }
}
function applyTheme(dark){
  document.documentElement.classList.toggle('night',dark);
  $('[data-act=theme]', $('.topbar')).innerHTML=ic(dark?'sun':'moon');
  $('meta[name=theme-color]').content=dark?'#101a16':'#f6f8f7';
}
function setTeam(members){
  team.splice(0,team.length,...members.map(m=>[m.name,m.role,m.id]));
}
function addExchange(thread,item){
  thread.id=item.thread;thread.updated=Date.parse(item.created)||0;
  const remote=item.remote??(item.aiStatus==='ok');
  thread.messages.push({mine:true,text:item.question,fileName:item.filename,remote},
    {text:item.answer,label:item.label,remote,exchangeId:item.exchangeId,limited:item.limited});
}
async function hydrate(next){
  const index=next.datasets.findIndex(d=>d.id===next.active);
  const info=next.datasets[index];
  const result=info.size?await api('/datasets/'+info.id+'/reviews','GET',undefined,{owner:next.owner}):{rows:[],version:info.version};
  if(result.version!==next.state.version)throw Error('Data changed while loading. Reload to get the latest version.');
  for(const row of result.rows){
    row.normal=norm(row.text);
    row.row??=Number(row.id.slice(2));
    row.timestamp??=row.date;
  }
  session=next;
  datasets.splice(0,datasets.length,...next.datasets);
  dataset=index;db=workspace(result.rows);setTeam(next.team);
  restoreMeta(next.state);
  db.hidden=new Set(next.prefs.hidden||[]);
  chartMode='all';selected.clear();upload=null;lastAnalysis=null;
  modalReview=null;detailsContext=[];activeCase=null;jobContext=null;exportContext=null;
  applyTheme(!!next.prefs.dark);
  chatMode=next.prefs.general?'general':'reviews';shortAnswers=!!next.prefs.short;
  document.body.classList.toggle('focus-chat',!!next.prefs.focus);
  document.body.classList.toggle('still-chat',!!next.prefs.still);
  historyFilter.value='';
  const threads=new Map();
  for(const item of next.chats.slice().reverse()){
    const t=threads.get(item.thread)||blankThread();
    addExchange(t,item);
    threads.delete(item.thread);threads.set(item.thread,t);
  }
  const [current=blankThread(),...past]=[...threads.values()].reverse();
  chatSessions.set(db,{current,past});
  const label=next.spaces.find(w=>w.id===next.owner);
  $('.profile').title=next.account===next.owner?$('.profile').dataset.name:label.name+' · '+next.role;
  const shared=next.owner!==next.account;
  const brand=$('.topbar .home-brand span');
  brand.textContent=shared?'Shared':'Credora';
  brand.title=shared?label.name+' · '+next.role:'Credora';
  document.body.dataset.role=next.role;
  Desk.remember();
}
function switchWorkspace(owner){
  return saving(async()=>{
    const next=await api('/workspace','GET',undefined,{owner});
    await api('/preferences','PATCH',{active:next.active},{owner});
    await hydrate(next);navigate('dashboard');
  });
}
function activate(i,target='dashboard'){
  return saving(async()=>{
    await preference({active:datasets[Number(i)].id});
    await hydrate(await api('/workspace'));navigate(target);
  });
}
function profilePanel(){
  const {name,email,role}=$('.profile').dataset;
  const list=session.spaces.length>1?'<h3>Switch workspace</h3>'+session.spaces.map(w=>
    btn('space',w.id===session.account?'My workspace':w.name+' · '+w.role,w.id===session.owner?'check':'people','soft',w.id)).join(''):'';
  const identity=androidNav?`<div class="phone-account">${initials(name)}<div><strong>${esc(name)}</strong><small>${esc(email)}</small></div></div>`:line('Email',email);
  show(androidNav?'Profile':name,identity+line('Account role',role)+line('Workspace access',session.role)+
    group(list)+group(go('settings')+'<button type="submit" form="logout" class="btn lime">Sign out</button>'));
}
function roleInfo(){
  return box('Workspace permissions',line('Owner','Manages members and all data')+
    line('Admin','Manages datasets and screening thresholds')+line('Analyst','Imports and investigates reviews')+
    line('Auditor','Reviews evidence, moderates and audits')+line('Viewer','Reads workspace data and runs private checks'));
}
function editMember(v){
  const person=v===''?null:team[+v];
  form(person?'Edit access for '+person[0]:'Add team member',
    (person?'':input('Registered email','email','','email','required maxlength="254"'))+
    select('Role','role',['Admin','Analyst','Auditor','Viewer'],person?.[1]||'Viewer')+
    hint('Access applies to all datasets and investigations in this workspace. The member can switch workspaces from their profile. No email is sent.'),
    person?'Save role':'Grant access',values=>saving(async()=>{
      setTeam(await api(person?'/members/'+person[2]:'/members',person?'PATCH':'POST',values));
      db.log=await api('/events');done('Access updated');
    }),person?btn('removeMember','Remove access','close','soft',v):'');
}
function modelPanel(){
  const m=session.model, matrix=m.matrix;
  return kpis([['Accuracy',m.accuracy],['Precision',m.precision],['Recall',m.recall],['F1 score',m.f1]]
    .map(([label,value])=>[label,(100*value).toFixed(2)+'%']))+
    box('Review text classifier',line('Model',m.model)+line('Training corpus',fmt(m.reviews)+' reviews')+
      line('Original',fmt(m.original))+line('Computer-generated',fmt(m.generated))+
      line('Evaluation',m.validation)+line('Trained',new Date(m.trainedAt).toLocaleString())+
      hint('The model estimates whether English text resembles generated reviews in the training dataset. The scores cannot prove fraud.'))+
    box('Held-out predictions',table(['Actual label','Predicted original','Predicted generated'],
      [['Original',...matrix[0].map(fmt)],['Generated',...matrix[1].map(fmt)]])+hint('Generated is the positive class. Metrics exclude wording rules and analyst decisions.'));
}
function analysisHistory(){
  const items=session.analyses;
  return items.length?box('Recent private checks',items.map((r,i)=>'<button class="record" data-act="previousCheck" data-val="'+i+'">'+
    '<span class="grow clip">'+esc(r.text)+'</span>'+tag(r.score+'/100',r.score>=r.threshold?'warm':'good')+'</button>').join('')):'';
}
function displayResult(a){
  lastAnalysis=a;
  $('#result').innerHTML='<div class="giant">'+a.score+'<small> / 100</small></div>'+
    tag(a.score>=a.threshold?'Needs investigation':'Below threshold',a.score>=a.threshold?'warm':'good')+
    line('Generated-text estimate',a.generatedScore==null?'Insufficient vocabulary':a.generatedScore+'/100')+
    line('Rule score',a.ruleScore+'/100')+line('Duplicate matches',a.matches)+line('Sentiment',a.tone)+
    line('Rating',a.rating?a.rating+'/5':'Unrated')+line('Category',a.category||'—')+
    hint(a.tags.join(' · ')||'No matching signals.')+hint(a.aiSummary?'Wafer AI · '+a.aiSummary:'Risk uses the higher score. Review the evidence before deciding.')+
    group(btn('analysisCase','Create case','case','lime')+btn('analysisExport','Export result','export'));
  checkPermissions($('#result'));
}
function previousCheck(index){
  const a=session.analyses[index],form=$('#analyze');
  form.elements.text.value=a.text;form.elements.rating.value=a.rating||'';form.elements.category.value=a.category;
  displayResult(a);
}
async function screenReview(value){
  const el=$('#analyze button');
  if(!value.text.trim())return toast('Enter review text first.');
  el.disabled=true;
  try{
    await saving(async()=>{
      const a=await api(pathFor('/analyze'),'POST',{...value,rating:value.rating?Number(value.rating):null});
      session.analyses.unshift(a);session.analyses.length=Math.min(25,session.analyses.length);
      if(page==='analyzer'){render();previousCheck(0);}
    });
  }finally{el.disabled=false;}
}
function auditCaseChange(c,action,values={}){
  return mutate('/cases/'+c.id,{action,...values},()=>{render();caseDetail(c.id);},'PATCH');
}
function downloadSummary(){
  return saving(async()=>{
    const result=await api(pathFor('/report'),'POST',{filters:filtersForApi()});
    if(result.version!==db.version)throw Error('Data changed. Reload before generating this report.');
    report('Executive summary',scoped(),{'Date range':db.filters.period,'Category':db.filters.category||'All',
      'Marketplace':db.filters.market||'All','Seller':db.filters.seller||'All','Generated':result.generated,
      ...(result.summary.aiSummary?{'Wafer AI':result.summary.aiSummary}:{})});
    exportContext.server=result;
  });
}
Object.assign(actions,{
  space:switchWorkspace,member:editMember,previousCheck,
  removeMember:i=>form('Remove access',hint('Remove '+team[i][0]+' from this workspace?'),'Remove',()=>saving(async()=>{
    setTeam(await api('/members/'+team[i][2],'DELETE'));
    db.log=await api('/events');done('Access removed');
  }))
});
async function startWorkspace(){
  if(!accountId){
    const button=$('.profile');
    button.setAttribute('aria-label','Sign in');
    button.title='Sign in';
    button.innerHTML=ic('users');
    router.start();
    return;
  }
  $('#workspace').inert=true;
  if(/^\/chat(?:\/index\.html|\/)?$/.test(location.pathname)){
    document.body.classList.add('chat-mode');
    $('.flow').innerHTML=greenWaves();
    $('#page').innerHTML='<section class="chat-boot" role="status"><div class="emblem-stage" aria-hidden="true">'+
      chatEmblem()+'<i></i><i></i><i></i></div><div class="reply-wait"><i></i><i></i><i></i><span>Loading chat…</span></div></section>';
  }else $('#page').innerHTML=hint('Loading your workspace…');
  try{
    await hydrate(await api('/workspace'));
    router.start();
  }catch(error){
    $('#page').innerHTML=box('Unable to load this workspace',hint(error.message)+
      '<a class="btn" href="">Retry</a> <button type="submit" form="logout" class="btn">Sign out</button>');
    console.error(error);
  }finally{$('#workspace').inert=false;}
}
startWorkspace();
