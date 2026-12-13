'use strict';
// This function runs in the isolated context of the current tab, on explicit click.
function capturePage(){
  const shown=el=>!!el?.getClientRects().length&&getComputedStyle(el).visibility==='visible';
  const find=(el,sel)=>Array.from(el.querySelectorAll(sel)).find(shown);
  const content=(el,sel)=>find(el,sel)?.innerText?.trim()||'';
  const title=content(document,'#productTitle,h1').slice(0,280);
  const selection=window.getSelection()?.toString().trim();
  if(selection)return {title,selected:true,items:[{text:selection.slice(0,12000)}]};
  const items=[],seen=new Set();
  const roots=document.querySelectorAll('[data-hook="review"], [itemprop="review"], [data-testid="review-card"], .EPCmJX, ._27M-vq');
  for(const el of roots){
    if(!shown(el))continue;
    const body=find(el,'[data-hook="review-body"],[itemprop="reviewBody"],[data-testid="review-text"],.ZmyHeo,._6K-7Co');
    if(!body||seen.has(body))continue;
    seen.add(body);
    const text=body.innerText?.trim().slice(0,12000);
    if(!text)continue;
    const star=find(el,'[data-hook="review-star-rating"],[data-hook="cmps-review-star-rating"],[itemprop="ratingValue"],[data-testid="rating"],.XQDdHH,._3LWZlK');
    const raw=star?.getAttribute('aria-label')||star?.getAttribute('title')||star?.textContent||'';
    const rating=raw.match(/^\s*([1-5](?:[.,]\d+)?)\b/)?.[1]?.replace(',','.')||'';
    const when=content(el,'[data-hook="review-date"],[itemprop="datePublished"],time');
    const d=when.match(/\d{4}-\d\d-\d\d|\d{1,2}\s+[a-zA-Z]{3,9}\s+\d{4}|[a-zA-Z]{3,9}\s+\d{1,2},?\s+\d{4}/)?.[0];
    const timestamp=d&&Number.isFinite(Date.parse(d))?new Date(Number.isFinite(Date.parse(d+' UTC'))?Date.parse(d+' UTC'):Date.parse(d)).toISOString().slice(0,10):'';
    const verified_purchase=content(el,'[data-hook="avp-badge"],[data-testid="verified-buyer"]')||/\bcertified buyer\b/i.test(el.innerText)?'yes':'';
    items.push({text,rating:Number(rating)<=5?rating:'',timestamp,verified_purchase});
    if(items.length===250)break;
  }
  return {title,items};
}
function formatCSV(items){
  const fields=['text','rating','product','product_url','marketplace','timestamp','verified_purchase'];
  const cell=v=>{
    let s=String(v??'');
    if(/^\s*[=+@\-]/.test(s))s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return '\ufeff'+[fields.join(','),...items.map(x=>fields.map(k=>cell(x[k])).join(','))].join('\r\n')+'\r\n';
}
const get=id=>document.getElementById(id);
let sample=[],filename='';
async function readPage(){
  get('preview').hidden=true;get('read').hidden=false;get('read').disabled=true;
  get('heading').textContent='Capture visible reviews';
  get('status').textContent='Reading the active page…';
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    const info=Insights.productKey(tab?.url);
    if(!info)throw Error('Open a full Amazon or Flipkart product URL with an ASIN or product ID first.');
    const [{result}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:capturePage});
    if(!result?.items?.length)throw Error('No supported review cards found. Select the text of one review and try again, or import a CSV.');
    sample=result.items.map(r=>({...r,product:result.title||info.id,marketplace:info.site,product_url:info.url}));
    const groups=Insights.group(sample,r=>Insights.clean(r.text));
    const repeats=[...groups.values()].reduce((n,g)=>n+(g.length>1?g.length:0),0);
    const incentives=sample.filter(r=>Insights.regional(r.text).incentivized).length;
    get('heading').textContent=info.site+' · '+info.id;
    get('status').textContent=result.selected?'One selected passage. Review the text before saving.':result.title||'Visible reviews';
    get('stats').textContent=sample.length+' captured · '+repeats+' repeated · '+incentives+' reward cues';
    get('list').replaceChildren(...sample.map(r=>{
      const el=document.createElement('article'),b=document.createElement('b');
      b.textContent=r.rating?r.rating+' ★':'Unrated';
      el.append(b,document.createTextNode(r.text));return el;
    }));
    get('preview').hidden=false;get('read').hidden=true;filename='Credora-'+info.id+'.csv';
  }catch(err){get('status').textContent=err.message;}
  finally{get('read').disabled=false;}
}
get('read').onclick=get('again').onclick=readPage;
get('download').onclick=()=>{
  if(!sample.length)return;
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([formatCSV(sample)],{type:'text/csv;charset=utf-8'}));a.download=filename;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),12000);
};

