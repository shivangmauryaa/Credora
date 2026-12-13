'use strict';
// Drafts are held per dataset. Completed replies are restored by the workspace API.
const chatSessions=new WeakMap();
const generalPrompts=[['mail','Draft a follow-up email'],['book','Explain trust scores'],['calendar','Create a daily plan']];
const reviewPrompts=[['store','Find priority sellers'],['flag','Show flagged reviews'],['chart','Compare ratings']];
const firstPrompts=[['scan','Check a review'],['upload','Import a CSV'],['shield','Explain trust scores']];
let chatMode='reviews',shortAnswers=false,attachmentTicket=0;
function blankThread(){return {messages:[],draft:'',file:null,scroll:null};}
function chats(){
  if(!chatSessions.has(db))chatSessions.set(db,{current:blankThread(),past:[]});
  return chatSessions.get(db);
}
function active(){return chats().current;}
function hasChat(t){return !!(t.messages.length||t.draft.trim()||t.file);}
function chatIcon(name,action,icon,style=''){
  return `<button class="${style}" type="button" aria-label="${name}" title="${name}" data-act="${action}">${ic(icon)}</button>`;
}
let chatModel='GLM-5.3-Flash';
const chatErrors={
  changed:'The conversation changed. Reload before retrying.',
  save:'The reply could not be saved. Please retry.',
  key:'Wafer rejected the configured key. Update the server secret and try again.',
  denied:'Access was denied. Check the account and model permissions.',
  login:'Your sign-in expired. Sign back in to use Wafer.',
  credits:'Wafer needs more credits for this request.',
  busy:'Request limit reached. Wait a minute and try again.',
  timeout:'The reply took too long. Try again or shorten the question.',
  setup:'Wafer is not configured on this server.',
  model:'This model could not be confirmed for your account.',
  service:'Could not reach Wafer. Check your connection or try again.',
  invalid:'This request could not be sent. Try a shorter message.',
  size:'This request is too large. Shorten it or remove the attachment.',
  interrupted:'The connection ended before the answer finished.',
  empty:'No answer was returned. Retry or rephrase your question.'
};
let modelState='idle',modelReason='',chatOnly=false,manualScreen=false;
const chatAPIPath='/api/chat';
const summaryChoice=new WeakMap();
const summaryOn=()=>summaryChoice.has(db)?summaryChoice.get(db):db.data.length>0;
function engine(){return chatOnly||modelState==='local'?'local':'wafer';}
async function checkAssistant(refresh=false){
  if(modelState==='checking')return;
  modelState='checking';modelReason='';showModel();
  try{
    const reply=await fetch(chatAPIPath+'/status'+(refresh?'?refresh=true':''),{cache:'no-store',
      headers:{'X-Account':accountId},signal:AbortSignal.timeout(12000)});
    if(reply.status===401){location.replace('/sign-in');return;}
    if(!reply.ok)throw Error('service');
    const state=await reply.json();
    if(state.model)chatModel=state.model;
    modelState=['local','ready'].includes(state.state)?state.state:'unverified';
    modelReason=state.reason||state.error||'';
  }catch{modelState='unverified';modelReason='service';}
  finally{showModel();}
}
function showModel(){
  if(page!=='ai'||!$('#modelPick'))return;
  const local=engine()==='local',checking=!local&&modelState==='checking';
  const state=local?'local':modelState;
  const title=checking?'Connecting…':local?'On device':chatModel;
  const el=$('#modelPick');
  el.dataset.state=state;
  el.innerHTML=`<i aria-hidden="true"></i><span>${esc(title)}</span>${ic('down')}`;
  el.title=state==='unverified'?chatErrors[modelReason]||'Connection unverified':'Choose assistant';
  el.setAttribute('aria-label','Choose assistant, '+title);
  const info=$('.chat-notice');
  const text=local?'On-device replies · History saved locally':checking?'Checking model availability…':state==='unverified'?'Wafer connection unverified · Check status':active().file?'Review text stays local · Wafer receives screening results':summaryOn()?'Messages and summary totals go to Wafer':'Messages go to Wafer · CSV rows stay local';
  info.innerHTML=`<button data-act="chatInfo">${ic(state==='unverified'?'alert':'info')}<span>${text}</span></button>`;
  updateComposer();
}
function chooseAssistant(){
  const local=engine()==='local';
  const status=modelState==='local'?'No Wafer key configured':modelState==='ready'?'Ready to stream through Wafer':modelState==='checking'?'Checking availability…':chatErrors[modelReason]||'Connection unverified';
  show('Choose assistant',`<div class="model-options">
    <button class="record" data-act="chooseWafer" ${modelState==='local'?'disabled':''}>${ic('ai')}<span class="grow"><strong>${esc(chatModel)}</strong><small>${esc(status)}</small></span>${local?'':ic('check')}</button>
    <button class="record" data-act="chooseLocal">${ic('lock')}<span class="grow"><strong>On device</strong><small>Local rules for review checks and dataset questions.</small></span>${local?ic('check'):''}</button></div>`+
    hint('Wafer receives your messages and recent context. Text attachments are scored locally. On-device messages stay local.')+
    group(btn('recheck','Check connection','refresh')+btn('chatInfo','Data details','info')));
}
function screenState(){
  const b=$('.chat-head [data-act=chatFull]'),full=!!document.fullscreenElement||manualScreen;
  document.body.classList.toggle('chat-full',full&&page==='ai');
  if(!b)return;
  b.title=full?'Exit full screen':'Full screen chat';
  b.setAttribute('aria-label',b.title);b.innerHTML=ic(full?'unfull':'full');
}
async function expandChat(){
  if(manualScreen){manualScreen=false;screenState();return;}
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen();
    else manualScreen=true;
  }catch{manualScreen=!document.fullscreenElement;}
  screenState();
}
document.addEventListener('fullscreenchange',screenState);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&manualScreen&&!modal.open){manualScreen=false;screenState();}
});
function chatHeader(){
  $('.chat-head').innerHTML=`<button class="history-control round" type="button" data-act="toggleHistory" id="historyToggle" aria-controls="chatHistory">${ic("panel")}</button><span class="chat-name">${ic('ai')} Chat</span>
    <div class="chat-actions">
      ${btn('newChat','New chat','plus','new-thread')}
      ${btn('shareChat','Share','share','share-btn')}
      <i class="head-rule"></i>
      ${chatIcon('Chat settings','chatOptions','sliders','round')}
      ${chatIcon('Full screen chat','chatFull','full','round')}
    </div>`;
  screenState();setHistoryDrawer(false);drawHistory();
}
function renderChat(){
  document.title='Credora · Chat';
  if(!$('.flow').hasChildNodes())$('.flow').innerHTML=greenWaves();
  chatHeader();
  const thread=active(),used=thread.messages.length>0;
  const prompts=chatMode==='general'?generalPrompts:db.data.length?reviewPrompts:firstPrompts;
  const intro=`<section class="chat-intro">
      <div class="emblem-stage" aria-hidden="true">${chatEmblem()}<i></i><i></i><i></i></div>
      <h1>How can I help you <span>today?</span></h1>
      <p>Check a review, compare sellers, or explore your data.</p>
    </section>`;
  const messages='<h1 class="visually-hidden">Credora chat</h1><section class="chat-thread" role="log" aria-live="off" aria-label="Conversation"></section><div class="visually-hidden" id="replyStatus" role="status"></div>';
  const fileName=datasets[dataset].name;
  $('#page').innerHTML=`<div class="chat-stage${used?' in-chat':''}">
      ${used?messages:intro}
      <form class="composer" id="chatForm" autocomplete="off">
        <div id="fileBadge" class="chat-file" hidden></div>
        <textarea id="question" aria-label="Message Credora" maxlength="16000" rows="2" placeholder="${used?'Message Credora…':'Ask Credora anything or paste a review…'}"></textarea>
        <div class="composer-foot">
          <div class="composer-side">
            <input hidden type="file" accept=".csv,.txt,.md,text/plain,text/csv,text/markdown" id="chatFile">
            ${chatIcon('Attach CSV or text','chatAttach','attach','attach-btn')}
            <button type="button" class="tool-btn" data-act="chatTools" aria-label="Tools" title="Chat tools">${ic('mixer')}<span>Tools</span></button>
            <button type="button" class="context-btn${fileName?' has-file':''}" data-act="chatContext" aria-label="Choose dataset" title="${esc(fileName||'Choose dataset')}">${ic('coins')}<span>${esc(fileName||'Dataset')}</span></button>
          </div>
          <div class="composer-side">
            <button id="modelPick" type="button" data-act="assistantPicker"></button>
            <button type="submit" class="send" title="Send message (Enter)" aria-label="Send message" disabled>${ic('send')}</button>
          </div>
        </div>
      </form>
      ${used?'':`<div class="chat-suggestions" aria-label="Suggested prompts">
        ${prompts.map(([icon,label])=>`<button type="button" data-act="suggestChat" data-val="${esc(label)}">${ic(icon)}${esc(label)}</button>`).join('')}
      </div>`}
    </div>
    <div class="chat-notice"></div>`;
  const question=$('#question'),form=$('#chatForm');
  question.value=thread.draft;
  if(!used)$('#page').scrollTop=0;
  question.oninput=()=>{thread.draft=question.value;updateComposer();if(!thread.messages.length)drawHistory();};
  question.onkeydown=e=>{
    if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){
      e.preventDefault();if(!thread.pending)form.requestSubmit();
    }
  };
  form.onsubmit=e=>{e.preventDefault();if(thread.pending)thread.pending.abort();else sendMessage();};
  $('#chatFile').onchange=e=>attachChat(e.target.files[0]);
  form.ondragover=e=>{e.preventDefault();form.classList.add('dropping');};
  form.ondragleave=e=>{if(!form.contains(e.relatedTarget))form.classList.remove('dropping');};
  form.ondrop=e=>{e.preventDefault();form.classList.remove('dropping');attachChat(e.dataTransfer.files[0]);};
  paintAttachment();
  if(used)paintConversation();
  if(modelState==='idle')checkAssistant();else showModel();
}
function updateComposer(){
  const q=$('#question');if(!q)return;
  const thread=active(),send=$('.send'),pending=!!thread.pending;
  send.disabled=!pending&&(((!q.value.trim()||/^check\s*:\s*$/i.test(q.value))&&!thread.file)||(modelState==='checking'&&!chatOnly));
  if(send.classList.contains('generating')!==pending){
    send.classList.toggle('generating',pending);
    send.title=pending?'Stop generating':'Send message (Enter)';
    send.setAttribute('aria-label',pending?'Stop generating':'Send message');
    send.innerHTML=ic(pending?'stop':'send');
  }
  q.style.height='auto';q.style.height=q.scrollHeight+'px';
}
function formatted(text){
  // Escape before applying a small, non-HTML Markdown subset.
  return esc(text).split(/\x60\x60\x60/).map((block,i)=>{
    if(i%2)return '<pre><code>'+block.replace(/^[\w+-]{0,20}\n/,'')+'</code></pre>';
    return block.replace(/^#{1,4} (.+)$/gm,'<strong>$1</strong>').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/\x60([^\x60\n]+)\x60/g,'<code>$1</code>').replace(/^[*-] /gm,'• ');
  }).join('');
}
function messageMarkup(m,i){
  if(m.mine)return `<article class="msg mine">${m.fileName?'<div class="attached">'+ic('attach')+esc(m.fileName)+'</div>':''}<p>${esc(m.text)}</p></article>`;
  const loading='<div class="reply-wait"><i></i><i></i><i></i><span>Preparing a reply…</span></div>';
  const retry=i===active().messages.length-1&&!m.pending&&m.remote&&(!active().messages[i-1]?.fileName||active().messages[i-1]?.excerpt)?btn('retryAnswer',m.error||m.stopped?'Retry':'Regenerate','refresh','tiny bare'):'';
  const copy=m.text?`<button data-act="copyAnswer" data-val="${i}" title="Copy response" aria-label="Copy response">${ic('copy')}</button>`:'';
  return `<article class="msg assistant ${m.pending?'responding':m.remote?'':'local'}">
    <div class="msg-title">${ic('ai')}<strong>Credora</strong><small>${esc(m.label||'On device')}</small>${m.pending?'':copy}</div>
    <div class="answer">${m.pending&&!m.text?loading:formatted(m.text)}</div>
    ${m.error?'<small class="reply-error" role="alert">'+esc(m.error)+'</small>':''}
    ${m.stopped?hint('Reply stopped.'):m.limited?hint('Reply length limit reached. Ask me to continue.'):''}
    ${m.actions?group(m.actions):''}${retry}</article>`;
}
function paintConversation(){
  const log=$('.chat-thread');if(!log)return;
  const thread=active();
  log.innerHTML=thread.messages.map(messageMarkup).join('');
  log.scrollTop=thread.scroll??log.scrollHeight;
  log.onscroll=()=>{if(log.isConnected)thread.scroll=log.scrollTop;};
  $('#replyStatus').textContent=thread.pending?'Preparing a reply':'';
}
function paintAttachment(){
  const badge=$('#fileBadge');if(!badge)return;
  const file=active().file;
  badge.hidden=!file;
  badge.innerHTML=file?ic('attach')+'<span>'+esc(file.name)+'</span>'+chatIcon('Remove attachment','removeFile','close'):'';
  updateComposer();
}
function csvSummary(name,text){
  const table=parseCSV(text);
  const headers=table.shift();
  const keys=headers.map(h=>h.toLowerCase().trim().replace(/\s+/g,'_'));
  const map={};
  for(const [field,aliases] of Object.entries(fields)){
    const idx=aliases.map(a=>keys.indexOf(a)).find(i=>i>=0);
    if(idx!==undefined)map[field]=idx;
  }
  const rows=table.length,cols=headers.length;
  const shown=headers.slice(0,8).join(', ')+(cols>8?'…':'');
  const parts=[`“${name}” has ${rows.toLocaleString()} data row${rows===1?'':'s'} and ${cols} column${cols===1?'':'s'} (${shown}).`];
  const norm=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  if(map.text!==undefined){
    const texts=table.map(r=>r[map.text]).filter(Boolean);
    const avg=texts.length?Math.round(texts.reduce((a,t)=>a+t.length,0)/texts.length):0;
    const dup=texts.length-new Set(texts.map(norm)).size;
    parts.push(`Review text detected in “${headers[map.text]}”: ${texts.length.toLocaleString()} entries, averaging ${avg} characters${dup?`, ${dup.toLocaleString()} duplicate${dup===1?'':'s'} after normalisation`:''}.`);
  }else{
    parts.push('No review-text column was auto-detected. Open Bulk analysis to map columns and import it.');
  }
  if(map.rating!==undefined){
    const vals=table.map(r=>parseFloat(r[map.rating])).filter(v=>v>=1&&v<=5);
    if(vals.length)parts.push(`Ratings average ${(vals.reduce((a,b)=>a+b,0)/vals.length).toFixed(2)}/5 across ${vals.length.toLocaleString()} rows.`);
  }
  if(map.seller!==undefined){
    const sellers=new Set(table.map(r=>r[map.seller]).filter(Boolean));
    if(sellers.size)parts.push(`${sellers.size.toLocaleString()} distinct seller${sellers.size===1?'':'s'}.`);
  }
  const sample=table.slice(0,2).map(r=>map.text!==undefined?r[map.text]:r[0]).filter(Boolean)
    .map(t=>'“'+t.slice(0,120).replace(/\s+/g,' ').trim()+'”').join(' ');
  if(sample)parts.push('Example: '+sample);
  parts.push('This is a local summary and did not import the file. Use Bulk analysis to screen and import these rows.');
  return parts.join(' ');
}
async function attachChat(file){
  if(!file)return;
  if(!/\.(txt|md|csv)$/i.test(file.name))return toast('Choose a CSV, TXT or Markdown file.');
  if(/\.csv$/i.test(file.name)){
    if(file.size>32*1024*1024)return toast('CSV files may be up to 32 MB.');
    try{
      const summary=csvSummary(file.name,await file.text());
      const thread=active();
      thread.messages.push({mine:true,text:'Explain '+file.name,fileName:file.name});
      thread.messages.push({text:summary,label:'Credora · Local analysis',remote:false});
      thread.updated=Date.now();thread.scroll=null;
      if(page==='ai')renderChat();
    }catch(err){toast(err.message||'Could not read this CSV.');}
    return;
  }
  if(file.size>1024*1024)return toast('Text attachments can be up to 1 MB.');
  const thread=active(),ticket=++attachmentTicket;
  try{
    const text=await file.text();
    if(ticket!==attachmentTicket||thread!==active())return;
    if(!text.trim())return toast('This file is empty.');
    if(text.length>16000)return toast('Attach up to 16,000 characters.');
    thread.file={name:file.name,text};
    if(page==='ai'){paintAttachment();showModel();$('#question').focus({preventScroll:true});}
  }catch{toast('Could not read the file. Please try again.');}
}
function newConversation(){
  close();foldSidebar();hideDrawer();historyFilter.value='';
  const c=chats();
  if(hasChat(c.current))c.past.unshift(c.current);
  c.current=blankThread();renderChat();$('#question').focus({preventScroll:true});
}
const historyMedia=matchMedia('(max-width:920px)');
const historyPanel=$('#chatHistory'),historyList=$('#historyList'),historyFilter=$('#historyFilter');
let historyCollapsed=false;
function setHistoryDrawer(open){
  const mobile=historyMedia.matches;
  const visible=mobile?open:!historyCollapsed;
  document.body.classList.toggle('history-open',mobile&&open);
  if(androidNav)androidNav.inert=mobile&&open||document.body.classList.contains('nav-open');
  document.body.classList.toggle('history-collapsed',!mobile&&!visible);
  historyPanel.inert=!visible;
  const toggle=$('#historyToggle');
  if(toggle){
    toggle.setAttribute('aria-expanded',String(visible));
    toggle.title=visible?'Hide chats':'Show chats';
    toggle.setAttribute('aria-label',toggle.title);
  }
  if(mobile&&open){
    historyPanel.setAttribute('role','dialog');
    historyPanel.setAttribute('aria-modal','true');
    $('#page').inert=true;$('.topbar').inert=true;
    $('#historyClose').focus({preventScroll:true});
  }else{
    historyPanel.removeAttribute('role');historyPanel.removeAttribute('aria-modal');
    $('#page').inert=false;$('.topbar').inert=false;
  }
}
function toggleHistory(){
  if(!historyMedia.matches)historyCollapsed=!historyCollapsed;
  setHistoryDrawer(!document.body.classList.contains('history-open'));
}
function hideDrawer(){
  if(!document.body.classList.contains('history-open'))return;
  setHistoryDrawer(false);
  $('#historyToggle')?.focus({preventScroll:true});
}
function drawHistory(){
  if(page!=='ai')return;
  const conversation=chats(),query=historyFilter.value.trim().toLocaleLowerCase();
  const threads=[conversation.current,...conversation.past];
  const matching=threads.map((t,i)=>({t,i})).filter(({t})=>hasChat(t)&&(!query||
    t.messages.some(m=>m.text.toLocaleLowerCase().includes(query))||t.draft.toLocaleLowerCase().includes(query)))
    .sort((a,b)=>(b.t.updated||0)-(a.t.updated||0));
  const rows=matching.map(({t,i})=>{
    const label=(t.messages[0]?.text||t.draft||t.file?.name||'New chat').replace(/\s+/g,' ').trim();
    const title=esc(label.slice(0,180));
    const state=t.pending?'<span class="history-pending" aria-label="Reply in progress"></span>':
      (!t.messages.length?'<small>Draft</small>':'');
    return '<div class="thread-item">'+
      '<button class="thread-row" data-act="loadChat" data-val="'+i+'" '+
      (i===0?'aria-current="true" ':'')+'title="'+title+'">'+ic('comment')+
      '<span class="thread-name">'+title+'</span>'+state+'</button>'+
      '<button class="thread-del" type="button" data-act="deleteChat" data-val="'+i+'" title="Delete chat" aria-label="Delete chat">'+ic('close')+'</button></div>';
  });
  historyList.innerHTML=rows.join('')||hint(query?'No matching chats.':'Your conversations will appear here.');
}
historyFilter.addEventListener('input',drawHistory);
historyMedia.addEventListener('change',()=>{if(page==='ai')setHistoryDrawer(false);});
document.addEventListener('keydown',e=>{
  if(page!=='ai'||!document.body.classList.contains('history-open')||modal.open)return;
  if(e.key==='Escape'){e.preventDefault();hideDrawer();}
  if(e.key==='Tab'){
    const controls=$$('button:not(:disabled),a[href],input',historyPanel).filter(el=>el.getClientRects().length);
    const first=controls[0],last=controls.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  }
});
function chatHistory(){
  close();historyCollapsed=false;setHistoryDrawer(true);drawHistory();
  if(!historyMedia.matches)historyFilter.focus();
}
function selectChat(i){
  hideDrawer();historyFilter.value="";
  const c=chats();
  if(+i){
    const [target]=c.past.splice(+i-1,1);if(!target)return;
    if(hasChat(c.current))c.past.unshift(c.current);
    c.current=target;
  }
  close();renderChat();focusQuestion();
}
async function removeThread(target){
  const c=chats();
  const idx=c.past.indexOf(target);
  if(idx>=0)c.past.splice(idx,1);
  else if(c.current===target)c.current=blankThread();
  close();hideDrawer();
  if(target.id){
    try{await api(pathFor('/chat/'+target.id),'DELETE');}
    catch(error){issue(error);}
  }
  if(page==='ai'){renderChat();drawHistory();toast('Chat deleted');}
}
function requestDeleteChat(i){
  const c=chats(),threads=[c.current,...c.past],target=threads[+i];
  if(!target)return;
  const label=(target.messages[0]?.text||target.draft||target.file?.name||'New chat').replace(/\s+/g,' ').trim().slice(0,90);
  form('Delete chat',hint('Delete “'+label+'” from this dataset? Saved exchanges for this conversation will be removed. This cannot be undone.'),'Delete chat',()=>removeThread(target));
}
function chatTools(){
  show('Chat tools','<div class="chat-options">'+btn('chatReview','Check a review','scan')+
    btn('chatAttach','Attach a file','attach')+btn('chatContext','Choose dataset','coins')+
    btn('csv','Import a CSV','upload')+btn('chats','History','history')+
    btn('chatOptions','Chat settings','mixer')+'</div>');
}
function chatSettings(){
  form('Chat settings',
    select('Suggested prompts','prompts',['Review analysis','General'],chatMode==='general'?'General':'Review analysis')+
    select('Answer length','length',['Standard','Concise'],shortAnswers?'Concise':'Standard')+
    '<label class="check"><input type="checkbox" name="focus" '+(document.body.classList.contains('focus-chat')?'checked':'')+'>Focus mode</label>'+
    '<label class="check"><input type="checkbox" name="still" '+(document.body.classList.contains('still-chat')?'checked':'')+'>Reduce motion</label>'+
    hint('Focus mode hides suggestions and the animated background. Your system motion preference is always respected.'),
    'Apply',v=>{
      chatMode=v.prompts==='General'?'general':'reviews';shortAnswers=v.length==='Concise';
      document.body.classList.toggle('focus-chat',!!v.focus);document.body.classList.toggle('still-chat',!!v.still);
      preference({general:chatMode==='general',short:shortAnswers,focus:!!v.focus,still:!!v.still}).catch(issue);
      close();renderChat();
    },btn('theme','Change theme','moon'));
}
function chatContext(){
  const list=datasets.map((d,i)=>`<button type="button" class="record" data-act="useChatData" data-val="${i}">${ic('coins')}<span class="grow">${esc(d.name||'Without a dataset')}</span>${i===dataset?ic('check'):''}</button>`).join('');
  show('Choose dataset',hint('Each dataset has its own saved chat history.')+'<div>'+list+'</div>'+
    (db.data.length&&engine()==='wafer'?'<label class="check"><input type="checkbox" id="withSummary" '+(summaryOn()?'checked':'')+'>Include summary totals with Wafer messages</label>'+hint('Share totals, scores and ratings with this chat. CSV rows stay local.'):'')+
    group((db.data.length?btn('close','Done','check','lime'):'')+btn('csv','Import CSV','upload',db.data.length?'':'lime')));
  const opt=$('#withSummary');
  if(opt)opt.onchange=()=>{summaryChoice.set(db,opt.checked);showModel();};
}
function chatReview(){
  close();
  const q=$('#question');
  if(!/^check\s*:/i.test(q.value))q.value='Check: '+q.value;
  q.dispatchEvent(new Event('input'));
  q.focus();q.setSelectionRange(q.value.length,q.value.length);
}
function suggestChat(label){
  if(label==='Check a review')return chatReview();
  if(label==='Import a CSV')return actions.csv();
  const q=$('#question');
  if(modelState==='checking'&&!chatOnly)return toast('Checking model availability…');
  if(q.value.trim()||active().file){q.focus();return toast('Send or clear your draft before using a suggestion.');}
  q.value=label;active().draft=label;sendMessage();
}
function shareConversation(){
  const messages=active().messages;
  if(active().pending)return show('Share chat',hint('Wait for the reply to finish or stop it before sharing.')+btn('close','Return to chat','comment','lime'));
  const all=messages.filter(m=>m.text.trim()).map(m=>({name:m.mine?'You':'Credora',text:m.text}));
  if(!all.length)return show('Share chat',hint('Send your first message to preview, copy or download this conversation.')+btn('close','Return to chat','comment','lime'));
  const answer=all.findLast(m=>m.name==='Credora');
  show('Share chat',`<div class="share-scope" role="group" aria-label="Messages to share">
    <button aria-pressed="true" id="wholeChat">Entire conversation</button>
    <button aria-pressed="false" id="lastAnswer" ${answer?'':'disabled'}>Last answer</button>
    </div>
    <div id="shareView" tabindex="0" aria-label="Share preview"></div>`+
    hint('Only the text shown above is included. Check it for private details. Attachments and dataset files are excluded.')+
    `<div class="actions share-actions">
      ${navigator.share?'<button id="nativeShare" class="btn lime">'+ic('share')+'Share…</button>':''}
      <button id="copyShare" class="btn ${navigator.share?'':'lime'}">${ic('copy')}Copy text</button>
      <button id="shareHtml" class="btn">${ic('export')}Save HTML</button>
      <button id="shareTxt" class="btn">TXT</button>
    </div><small role="status" id="shareStatus"></small>`);
  let text='',html='';
  const status=$('#shareStatus');
  function preview(last){
    const picked=last?[answer]:all;
    $('#wholeChat').setAttribute('aria-pressed',String(!last));
    $('#lastAnswer').setAttribute('aria-pressed',String(last));
    text=picked.map(m=>m.name+'\n'+m.text).join('\n\n');
    html=picked.map(m=>'<article><strong>'+m.name+'</strong><p>'+esc(m.text)+'</p></article>').join('');
    $('#shareView').innerHTML=html;$('#shareView').scrollTop=0;status.textContent='';
  }
  $('#wholeChat').onclick=()=>preview(false);
  $('#lastAnswer').onclick=()=>preview(true);
  $('#copyShare').onclick=async()=>{
    try{await navigator.clipboard.writeText(text);status.textContent='Copied to clipboard.';}
    catch{copyMessage(text);}
  };
  $('#shareTxt').onclick=()=>download('Credora-chat.txt',text,'text/plain;charset=utf-8');
  $('#shareHtml').onclick=()=>{
    const doc=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
      <title>Credora · Shared chat</title><style>body{max-width:760px;margin:6vh auto;padding:1.5rem;font:16px/1.65 system-ui;color:#17382d;background:#f8fbf9}h1{letter-spacing:-.05em}article{background:white;border:1px solid #dce8df;border-radius:1rem;margin:1rem 0;padding:1.4rem}strong{color:#006747}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:.6rem 0 0}</style>
      <h1>Credora</h1>${html}</html>`;
    download('Credora-chat.html',doc,'text/html;charset=utf-8');
  };
  if($('#nativeShare'))$('#nativeShare').onclick=async()=>{
    try{await navigator.share({title:'Credora chat',text});}
    catch(e){if(e.name!=='AbortError')status.textContent='Sharing is unavailable here. Copy the text or save the chat.';}
  };
  preview(false);
}
function sendMessage(){
  const thread=active(),file=thread.file,question=$('#question');
  if(thread.pending||(!chatOnly&&modelState==='checking'))return toast('Checking the connection…');
  const text=question.value.trim()||(file?'Explain '+file.name:'');
  if(!text){question.focus();return;}
  if(!file&&/^(check|review|analy[zs]e|screen)\s*[:—-]\s*$/i.test(text))return toast('Paste a review after the prompt.');
  const remote=engine()==='wafer';
  const entry={mine:true,text,fileName:file?.name,excerpt:file?.text,remote};
  thread.updated=Date.now();historyFilter.value='';
  thread.messages.push(entry);
  thread.draft='';thread.file=null;thread.scroll=null;attachmentTicket++;
  startReply(thread);
}
function focusQuestion(){
  if(page==='ai'&&!modal.open&&matchMedia('(min-width:621px)').matches)$('#question')?.focus({preventScroll:true});
}
function showing(thread){return page==='ai'&&active()===thread;}
function updateReply(thread,reply,finished=false){
  if(!showing(thread))return;
  const log=$('.chat-thread');if(!log)return;
  const pin=log.scrollHeight-log.clientHeight-log.scrollTop<72;
  const article=log.lastElementChild;
  if(finished){
    article.outerHTML=messageMarkup(reply,thread.messages.length-1);
    $('#replyStatus').textContent=reply.error|| (reply.stopped?'Reply stopped':'Reply complete');
    showModel();
  }else if(reply.text){
    $('.answer',article).textContent=reply.text;
  }
  if(pin)log.scrollTop=log.scrollHeight;
}
async function startReply(thread,replaceId=null){
  const entry=thread.messages.at(-1),ctrl=new AbortController();
  const remote=entry.remote;
  const payload={question:entry.text,filename:entry.fileName||'',attachment:entry.excerpt||'',
    filters:filtersForApi(),thread:thread.id||'',concise:shortAnswers,engine:remote?'wafer':'local',
    includeSummary:remote&&summaryOn(),replaceId};
  const reply={remote,pending:true,text:'',label:remote?chatModel:'On device',exchangeId:replaceId};
  thread.pending=ctrl;thread.messages.push(reply);thread.scroll=null;
  renderChat();focusQuestion();
  let timed=false,frame=0,reader;
  const timer=setTimeout(()=>{timed=true;ctrl.abort();},120000);
  try{
    const r=await fetch('/api'+pathFor('/chat/stream'),{method:'POST',signal:ctrl.signal,cache:'no-store',
      headers:{'Content-Type':'application/json','X-Account':accountId,'X-Workspace':String(session.owner)},
      body:JSON.stringify(payload)});
    if(r.status===401){location.replace('/sign-in');return;}
    if(!r.ok)throw Error(({403:'denied',409:'changed',422:'invalid',413:'size'})[r.status]||'service');
    if(!r.body||!r.headers.get('content-type')?.includes('ndjson'))throw Error('service');
    reader=r.body.getReader();
    let buf='',complete=false;
    const decoder=new TextDecoder();
    while(!complete){
      const {value,done}=await reader.read();
      if(done)throw Error('interrupted');
      buf+=decoder.decode(value,{stream:true});
      const lines=buf.split('\n');buf=lines.pop();
      for(const line of lines){
        if(!line.trim())continue;
        const chunk=JSON.parse(line);
        if(chunk.error)throw Error(chunk.error);
        if(chunk.done){
          complete=true;
          thread.id=chunk.thread;
          reply.exchangeId=chunk.exchangeId;
          reply.text=chunk.answer;
          reply.limited=chunk.limited;
          reply.label=chunk.label;
          if(remote&&chunk.aiStatus!=='ok'){
            modelState='unverified';modelReason=chunk.aiStatus;
            reply.error=(chatErrors[chunk.aiStatus]||chatErrors.service)+' Showing local analysis.';
          }else if(remote){
            modelState='ready';modelReason='';
          }
          break;
        }
        if(chunk.text){
          reply.text+=chunk.text;
          if(!frame)frame=requestAnimationFrame(()=>{frame=0;updateReply(thread,reply);});
        }
      }
    }
  }catch(e){
    if(ctrl.signal.aborted&&!timed)reply.stopped=true;
    else{
      const code=timed?'timeout':Object.hasOwn(chatErrors,e.message)?e.message:'service';
      reply.error=chatErrors[code];
      if(remote&&['key','denied','model','setup','login','service'].includes(code)){modelState='unverified';modelReason=code;}
    }
  }finally{
    clearTimeout(timer);cancelAnimationFrame(frame);reader?.cancel().catch(()=>{});
    reply.pending=false;thread.pending=null;updateReply(thread,reply,true);drawHistory();
  }
}
function retryReply(){
  const thread=active(),reply=thread.messages.at(-1),entry=thread.messages.at(-2);
  if(thread.pending||!reply||reply.mine||!entry?.mine)return;
  if(entry.fileName&&!entry.excerpt)return toast('Reattach the original file to check it again.');
  if(engine()!=='wafer')return toast('Choose Wafer to regenerate this answer.');
  thread.messages.pop();startReply(thread,reply.exchangeId||null);
}
function dataNotice(){
  show('How Credora works',
    line('Assistant',engine()==='local'?'On device':chatModel+' · Wafer')+
    line('Dataset summary',summaryOn()?'Included':'Off')+
    hint('Wafer receives your question and up to ten recent exchanges from this chat. Keep private details out of messages. The review classifier checks text attachments locally and shares only the scores and signals.')+
    hint('Choose Dataset to share summary totals. CSV rows are processed locally. In On device mode, Credora answers using the local server without calling Wafer.')+
    hint('Completed replies are saved to your account. Drafts, stopped replies and attachment files are not saved.')+
    group(btn('assistantPicker','Choose assistant','ai')+btn('chatContext','Dataset','coins')));
}
function greenWaves(){
  const ribbon=(bottom)=>Array.from({length:30},(_,j)=>{
    const t=j/29;
    const d=bottom?
      `M-30 ${530+t*230} C230 ${750-t*160} 346 ${352+t*345} 685 ${560+t*100} S1150 ${690-t*430} 1450 ${460+t*320}`:
      `M-20 ${332+260*t} C180 ${313+250*t} 364 ${745-250*t} 666 ${514+75*t} S1160 ${270+590*t} 1430 ${395+140*t}`;
    return '<path d="'+d+'"/>';
  }).join('');
  return `<div class="aurora aurora-left"></div><div class="aurora aurora-right"></div>
    <svg class="waves" viewBox="0 0 1400 800" preserveAspectRatio="none" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1">
    <g>${ribbon(false)}</g><g>${ribbon(true)}</g></svg>`;
}
async function copyMessage(text){
  close();
  try{await navigator.clipboard.writeText(text);toast('Copied to clipboard');}
  catch{
    show('Copy text','<textarea readonly rows="8" aria-label="Selected text">'+esc(text)+'</textarea>'+hint('Press Ctrl+C or Command+C to copy the selected text.'));
    const txt=$('textarea',body);txt.focus();txt.select();
  }
}
Object.assign(actions,{
  newChat:newConversation,chats:chatHistory,loadChat:selectChat,deleteChat:requestDeleteChat,toggleHistory,hideDrawer,
  chatOptions:chatSettings,chatTools,chatContext,chatReview,shareChat:shareConversation,suggestChat,
  useChatData:i=>{
    if(+i===dataset)return close();
    return activate(i,'ai');
  },
  csv:()=>{close();navigate('bulk');},
  chatAttach:()=>{close();$('#chatFile').value='';$('#chatFile').click();},
  removeFile:()=>{attachmentTicket++;active().file=null;paintAttachment();showModel();},
  copyAnswer:i=>copyMessage(active().messages[+i].text),
  assistantPicker:chooseAssistant,chatInfo:dataNotice,chatFull:expandChat,
  chooseWafer:()=>{chatOnly=false;close();showModel();},
  chooseLocal:()=>{chatOnly=true;close();showModel();},
  recheck:()=>{close();checkAssistant(true);},retryAnswer:retryReply
});

function chatEmblem(){
  let petals='';
  for(let n=0;n<3;n++){
    petals+='<g transform="rotate('+(n*120)+' 60 60)">'+
      '<path fill="url(#leaf)" d="M24 47C21 23 45 5 70 10C96 15 113 42 99 66C88 85 66 88 50 76C67 79 85 65 83 48C81 32 70 27 60 27C44 26 34 36 24 47Z"/>'+
      '<path fill="url(#fold)" d="M24 47C21 23 45 5 70 10C79 12 89 17 94 25C81 16 67 15 56 22C43 29 48 42 41 56L24 47Z"/>'+
      '<path fill="none" stroke="#ffffff" opacity=".38" stroke-width=".6" d="M25 44C32 18 59 6 80 15"/></g>';
  }
  return '<svg aria-hidden="true" class="ai-emblem" viewBox="0 0 120 120">'+
    '<defs><linearGradient id="leaf" x1=".54" y1="0" x2=".62" y2="1"><stop stop-color="#b5f640"/><stop offset=".37" stop-color="#64c73b"/><stop offset=".74" stop-color="#0a8041"/><stop offset="1" stop-color="#00492e"/></linearGradient>'+
    '<linearGradient id="fold" x1=".08" y1=".71" x2=".96" y2=".12"><stop stop-color="#065339"/><stop offset=".65" stop-color="#67bd38"/><stop offset="1" stop-color="#c3fc4a"/></linearGradient></defs>'+
    petals+'</svg>';
}
