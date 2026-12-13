/* Credora's deterministic checks. No network access, no training labels in the scoring path. */
const Insights=(()=>{
  const clean=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
  const names=(rows,k)=>[...new Set(rows.map(x=>x[k]).filter(Boolean))];
  function group(rows,key){
    const m=new Map();
    for(const r of rows){
      const k=typeof key==='function'?key(r):r[key];if(!k)continue;
      if(!m.has(k))m.set(k,[]);m.get(k).push(r);
    }
    return m;
  }
  const dictionary=[
    ['Battery & charging',/batter(y|ies)|charging|charger|backup|बैटरी|बॅटरी|चार्ज|பேட்டரி|బ్యాటరీ|ব্যাটারি/i,'Test battery drain and charging across affected models.'],
    ['Heat',/overheat|heating|gets? hot|garam|गरम|गर्म|வெப்ப|వేడి|গরম/i,'Compare operating temperatures and use conditions.'],
    ['Shipping',/delivery|arriv|courier|shipping|dispatch|डिलीवरी|डिलिव्हरी|டெலிவரி|డెలివరీ|ডেলিভারি/i,'Review delivery times and courier performance.'],
    ['Packaging',/packag|packing|box|sealed|पैक|पॅक|பேக்கி|ప్యాకి|প্যাক/i,'Check packaging and transit damage.'],
    ['Service & returns',/service|support|refund|returns?|exchange|warranty|सेवा|रिटर्न|சேவை|సేవ|পরিষেবা/i,'Review return reasons and response times.'],
    ['Durability',/durab|broke|tear|stopped|failed|defect|damage|crack|टूट|तुट|உடை|పగిల|ভাঙ/i,'Compare failures by model and time in use.'],
    ['Fit & comfort',/size|fits?\b|comfort|heavy|lightweight|साइज|आकार|அளவு|సైజు|মাপ/i,'Check size and fit guidance against customer feedback.'],
    ['Value',/price|cost|worth|expensive|value|paisa|पैस|कीमत|किंमत|விலை|ధర|দাম/i,'Compare price, included items and competing offers.'],
    ['Performance',/speed|lag|slow|fast|quality|sound|audio|camera|performance|screen|क्वालिटी|आवाज|தரம்|నాణ్యత|মান/i,'Reproduce reported performance issues on the affected version.']
  ];
  function language(text){
    if(/[\u0980-\u09ff]/u.test(text))return 'Bengali script';
    if(/[\u0b80-\u0bff]/u.test(text))return 'Tamil script';
    if(/[\u0c00-\u0c7f]/u.test(text))return 'Telugu script';
    if(/[\u0900-\u097f]/u.test(text))return /आहे|नाही|खूप|मिळा|चांगल/.test(text)?'Marathi cue':'Devanagari';
    return /\b(hai|bahut|accha|achha|dene|mila|paisa|kharab|bekar|nahi)\b/i.test(text)?'Hinglish cue':'Other / Latin';
  }
  const reward=/cash\s?back|कैशबैक|कॅशबॅक|पैसे|₹\s?\d+|गिफ्ट|கேஷ்பேக்|கேஷ்பாக்|క్యాష్‌బ్యాక్|క్యాష్ బ్యాక్|ক্যাশব্যাক|free gift|voucher|gift card|rebate/i;
  const request=/review|rating|(?:5|five)\s*[- ]?(?:stars?|स्टार)|रिव्यू|रेटिंग|समीक्षा|ஸ்டார்|மதிப்புரை|రివ్యూ|స్టార్|রিভিউ|স্টার/i;
  function regional(text){
    const rewardWord=text.match(reward)?.[0],prompt=text.match(request)?.[0];
    const incentivized=!!(rewardWord&&prompt&&!/no (?:gift|cashback|reward)|no incentive|नहीं मिला/i.test(text));
    let negative=/kharab|bekar|bakwaas|not good|not satisfied|खराब|बेकार|बुरा|वाईट|निराश|மோச|சரியில்லை|చెత్త|బాగోలేదు|খারাপ|বাজে|acch?a nahi|achha nahi|अच्छा नहीं|चांगले नाही/i.test(text);
    let positive=/acch?a|achha|badiya|mast hai|अच्छ|बढ़िया|चांगल|उत्तम|அருமை|நல்ல|బాగుంది|మంచి|ভালো|ভাল/i.test(text);
    return {incentivized,quote:rewardWord||'',prompt:prompt||'',tone:negative?'Negative':positive?'Positive':'',language:language(text)};
  }
  // Optional catalog data. Model tokens require a letter and a digit so measurement units alone are ignored.
  function integrity(r){
    const reasons=[];
    const tokens=s=>new Set((String(s||'').toUpperCase().match(/\b[A-Z]{1,8}[- ]?\d{2,6}[A-Z]*\b/g)||[]).map(x=>x.replace(/[- ]/g,'')));
    const catalog=tokens(r.model||r.product),mentioned=tokens(r.text);
    if(r.variant&&r.model&&clean(r.variant)!==clean(r.model))reasons.push('Listed model differs from reviewed variant');
    if(catalog.size&&mentioned.size&&![...mentioned].some(m=>catalog.has(m)))reasons.push('Other model mentioned · '+[...mentioned].slice(0,3).join(', '));
    if(r.date&&r.launch&&Date.parse(r.date)<Date.parse(r.launch))reasons.push('Review predates launch');
    const categories=[/earbuds?|headphones?|headset/i,/laptops?|notebook/i,/smartphone|mobile phone/i,/washing machine/i,/refrigerator|fridge/i,/shampoo/i,/shoes?|sneakers?/i];
    const actual=categories.findIndex(re=>re.test((r.category||'')+' '+(r.product||'')));
    if(actual>=0&&!categories[actual].test(r.text)&&categories.some((re,i)=>i!==actual&&re.test(r.text)))reasons.push('Different product type mentioned');
    return reasons;
  }
  function topicStats(rows){
    const dates=names(rows,'date').sort(),split=dates[Math.floor(dates.length/2)],enough=dates.length>=2;
    const low=r=>r.rating?r.rating<=2:r.tone==='Negative';
    const early=rows.filter(r=>r.date&&r.date<split).length,late=rows.filter(r=>r.date&&r.date>=split).length;
    return dictionary.map(([name,pattern,advice])=>{
      const all=rows.filter(r=>pattern.test(r.text)),complaints=all.filter(low),positive=all.filter(r=>r.rating?r.rating>=4:r.tone==='Positive');
      const prev=complaints.filter(r=>r.date&&r.date<split).length,recent=complaints.filter(r=>r.date&&r.date>=split).length;
      return {name,all,complaints,positive,advice,split,trend:enough?100*(recent/late-prev/early):null};
    }).filter(t=>t.all.length).sort((a,b)=>b.complaints.length-a.complaints.length||b.all.length-a.all.length);
  }
  const dateMs=d=>Date.parse(d+'T00:00:00Z');
  function spikes(rows,minimum=5,multiple=3){
    const alerts=[];
    // Compare each product to the preceding 14 calendar days, including zero-volume days.
    for(const [name,items] of group(rows.filter(r=>r.date),r=>r.product||r.seller||'All reviews')){
      const byDay=group(items,'date'),days=[...byDay.keys()].sort();
      for(const date of days){
        const current=byDay.get(date);
        if(current.length<minimum)continue;
        const span=Math.min(14,Math.round((dateMs(date)-dateMs(days[0]))/86400000));
        const prior=daysBefore(date,span).flatMap(k=>byDay.get(k)||[]);
        for(const star of [1,5]){
          const chosen=current.filter(r=>r.rating===star);
          if(chosen.length<minimum)continue;
          const avg=span?prior.filter(r=>r.rating===star).length/span:null;
          if(span>=3&&chosen.length<Math.max(1,avg)*multiple)continue;
          alerts.push({name,date,star,rows:chosen,days:span,baseline:span>=3?avg:null,limited:span<3,
            label:star===1?'One-star surge':'Five-star surge'});
        }
      }
    }
    return alerts.sort((a,b)=>b.date.localeCompare(a.date)||b.rows.length-a.rows.length);
  }
  function daysBefore(day,n){return Array.from({length:n},(_,i)=>new Date(dateMs(day)-86400000*(i+1)).toISOString().slice(0,10));}
  const stopWords=new Set('the a this it and is are i in of for my was with to an you that have as me after on'.split(' '));
  const synonyms={excellent:'great',amazing:'great',wonderful:'great',awesome:'great',superb:'great',outstanding:'great',sound:'audio',headphones:'headset',earbuds:'headset',price:'cost',cheap:'affordable',broke:'broken',quick:'fast',quickly:'fast',shipped:'delivery',delivered:'delivery',days:'day',hours:'hour',poor:'bad',terrible:'bad',awful:'bad',quality:'quality'};
  function words(r){
    return new Set(clean(r.text).split(' ').slice(0,180).filter(x=>x&&!stopWords.has(x)).map(x=>Object.hasOwn(synonyms,x)?synonyms[x]:x));
  }
  function similarity(a,b){let both=0;for(const w of a)if(b.has(w))both++;return 2*both/(a.size+b.size||1);}
  function clusters(rows){
    const matches=[], exact=group(rows,r=>r.normal||clean(r.text)),index=new Map(),sets=[];
    let capped=false;
    for(const items of exact.values()){
      if(items.length>1)matches.push({kind:'Identical wording',rows:items,similarity:1});
      if(sets.length>=12000){capped=true;continue;}
      const r=items[0],w=words(r);
      if(w.size<4)continue;
      const candidates=new Map();
      for(const token of w)for(const id of index.get(token)||[])candidates.set(id,(candidates.get(id)||0)+1);
      let best=null,value=0;
      for(const [id,count] of candidates){
        if(count<3)continue;
        const source=sets[id],sim=2*count/(source.w.size+w.size);
        if(sim>=.74&&sim>value){value=sim;best=source;}
      }
      if(best){
        if(!best.selected){
          best.selected={kind:'Similar wording',rows:[...best.items],similarity:value};matches.push(best.selected);
        }
        for(const item of items)best.selected.rows.push(item);
        best.selected.similarity=Math.min(best.selected.similarity,value);
      }else{
        const id=sets.push({items,w})-1;
        for(const token of w){
          let ids=index.get(token);if(!ids)index.set(token,ids=[]);
          if(ids.length<32)ids.push(id);
        }
      }
    }
    return {matches,capped};
  }
  function networks(rows){
    const pairs=new Map();let truncated=false;
    for(const [user,items] of group(rows,'reviewer')){
      const products=group(items,r=>r.product||r.seller),keys=[...products.keys()].sort();
      if(keys.length>20)truncated=true;
      for(let i=0;i<Math.min(keys.length,20);i++)for(let j=i+1;j<Math.min(keys.length,20);j++){
        const key=JSON.stringify([keys[i],keys[j]]);
        if(!pairs.has(key))pairs.set(key,{kind:'Shared reviewers',entities:[keys[i],keys[j]],users:[],rows:[]});
        const entry=pairs.get(key);entry.users.push(user);
        for(const k of [keys[i],keys[j]])for(const r of products.get(k))entry.rows.push(r);
      }
    }
    return {groups:[...pairs.values()].filter(v=>v.users.length>=2).sort((a,b)=>b.users.length-a.users.length),truncated};
  }
  function signalGroup(obj){
    const {rows}=obj,dates=names(rows,'date').sort(),users=names(rows,'reviewer'),products=names(rows,'product');
    const span=dates.length?(dateMs(dates.at(-1))-dateMs(dates[0]))/86400000:null;
    const clues=[obj.kind];
    if(dates.length&&span<=2&&rows.filter(r=>r.date).length>=3)clues.push('Within 3 days');
    if(users.length>1)clues.push(users.length+' reviewers');
    if(products.length>1)clues.push(products.length+' products');
    if(rows.some(r=>r.tags.includes('Incentive language')))clues.push('Incentive language');
    if(obj.kind.includes('surge')&&new Set(rows.map(r=>r.normal)).size<rows.length)clues.push('Repeated wording');
    const strong=clues.some(s=>['Incentive language','Repeated wording'].includes(s))||(!obj.kind.includes('surge')&&span!==null&&span<=2&&users.length>1&&rows.length>=3);
    return {...obj,clues,dates,users,products,span,priority:strong?'High':rows.length>=3?'Medium':'Low',title:obj.entities?.join(' × ')||obj.name||rows[0].product||rows[0].seller||obj.kind};
  }
  function inspect(rows,min=5,factor=3){
    const sim=clusters(rows),links=networks(rows),alerts=spikes(rows,min,factor);
    const patterns=[...sim.matches,...links.groups,...alerts.map(x=>({...x,kind:x.label}))].map(signalGroup)
      .sort((a,b)=>['High','Medium','Low'].indexOf(a.priority)-['High','Medium','Low'].indexOf(b.priority)||b.rows.length-a.rows.length);
    return {patterns,alerts,capped:sim.capped,truncated:links.truncated};
  }
  function modelStats(rows){
    let tp=0,fp=0,tn=0,fn=0;
    for(const r of rows){
      const truth=String(r.truth||'').toLowerCase();
      if(!['1','true','suspicious','fake','0','false','genuine','real'].includes(truth))continue;
      const pos=['1','true','suspicious','fake'].includes(truth);
      if(r.score>=50){if(pos)tp++;else fp++;}else if(pos)fn++;else tn++;
    }
    const n=tp+fp+tn+fn,frac=(a,b)=>b?a/b:null;
    return {tp,fp,tn,fn,n,precision:frac(tp,tp+fp),recall:frac(tp,tp+fn),accuracy:frac(tp+tn,n),f1:frac(2*tp,2*tp+fp+fn)};
  }
  function productKey(value){
    try{
      const url=new URL(value);
      if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
      const host=url.hostname.toLowerCase(),amazon=/^(?:www\.|m\.)?amazon\.(?:in|com|co\.uk|de|fr|ca|com\.au)$/.test(host);
      const flip=/^(?:www\.|m\.)?flipkart\.com$/.test(host);
      const id=amazon?url.pathname.match(/\/(?:dp|gp\/product|product-reviews|gp\/aw\/d)\/([a-z0-9]{10})(?:\/|$)/i)?.[1]:flip?(url.searchParams.get('pid')||url.pathname.match(/\/p\/([a-z0-9_-]+)/i)?.[1]):null;
      if(!id||!/^[a-z0-9_-]{5,40}$/i.test(id))return null;
      return {site:amazon?'Amazon':'Flipkart',id:id.toUpperCase(),url:url.origin+url.pathname+(flip&&url.searchParams.has('pid')?'?pid='+encodeURIComponent(id):'')};
    }catch{return null;}
  }
  function distance(a,b){let n=0;for(let i=0;i<64;i++)if(a[i]!==b[i])n++;return n;}
  return {clean,names,group,regional,language,integrity,topicStats,spikes,words,similarity,inspect,modelStats,productKey,distance};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Insights;
