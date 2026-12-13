'use strict';
// FastAPI supplies the same route map it uses for direct requests.
const routes = Object.freeze(JSON.parse(document.documentElement.dataset.routes));
const router=(()=>{
  const paths=new Map(Object.entries(routes).map(([id,path])=>[path,id]));
  const portable=document.documentElement.hasAttribute('data-portable');
  const local=location.protocol==='file:' || portable;
  const first=document.documentElement.dataset.entry||'dashboard';
  const clean=p=>p.replace(/\/index\.html$/i,'').replace(/\/+$/,'');
  // A subfolder is supported when all of dist is copied together.
  const initial=clean(location.pathname);
  const leaf=[...paths.keys()].sort((a,b)=>b.length-a.length).find(path=>initial.endsWith(path))||initial;
  const base=local?'':paths.has(leaf)?initial.slice(0,-leaf.length):initial;
  const href=id=>(local?'#':base)+routes[id];
  const read=()=>{
    if(local)return paths.get(clean(location.hash.slice(1))) || first;
    return paths.get(clean(location.pathname).slice(base.length)) || 'dashboard';
  };
  function write(id,scope,replace=false){
    const path=href(id);
    const current=local?location.hash:location.pathname;
    const state={screen:id,scope:scope?{field:scope.field,value:scope.value}:null};
    if(replace || current===path){
      const url=local?path:path+location.search+location.hash;
      history.replaceState(state,'',url);
    }else{
      history.pushState(state,'',path);
    }
  }
  function restore(){
    const id=read();
    const scope=id==='evidence'&&history.state?.screen===id?history.state.scope:null;
    navigate(id,scope,true);
  }
  function start(){
    for(const link of document.querySelectorAll('a[data-go]'))link.href=href(link.dataset.go);
    if('scrollRestoration' in history)history.scrollRestoration='manual';
    window.addEventListener('popstate',restore);
    if(local)window.addEventListener('hashchange',()=>{
      if(read()!==history.state?.screen)restore();
    });
    restore();
  }
  return {href,write,start,base};
})();
