// The new dictionary is an overlay. Course IDs, legacy example IDs, verb
// forms, old passages and their recordings must never be renumbered.
// Row: [POS, meaning, example, old POS index, group, context, register,
//       English definition, WordNet references, further examples].
const senseUI=(()=>{
  let dict=false, focus=-1, at=-1, category='', expanded=false, formOpen=false;
  let showAll=false, currentIndex, revealId, pending, page=0, flow='word';
  const pageSize=5;
  const rows=i=>senseData.rows[i];
  const entry=()=>rows(at)[focus];
  const capture=()=>({dict,focus,at,category,expanded,formOpen,showAll,page});
  function restore(s){
    if(s)({dict,focus,at,category,expanded,formOpen,showAll,page}=s);
  }
  function init(){
    if(W.length!==senseData.rows.length || E.length!==senseData.first || B.length!==senseData.base)
      throw Error('词典与词库版本不同，请更新离线版');
    for(const [en,zh,a,hint,where] of senseData.samples){
      E.push([en,zh,a]);soundMap.push(hint);scenes.push([where]);
    }

    try{
      const preference=localStorage.getItem('american3000.advance');
      if(['sense','stay'].includes(preference))flow=preference;
    }catch{}
  }
  function valid(scores){
    return scores===undefined || (!!scores && typeof scores==='object' && !Array.isArray(scores)
      && Object.entries(scores).every(([i,v])=>index.includes(+i) && String(+i)===i && typeof v==='string' && /^[kmn-]{1,256}$/.test(v)));
  }
  // Online and installed lessons reuse the same checksummed blocks as
  // the single-file edition. The full audio never has to fit in one JS string.
  const recent=new Map();
  async function audioPack(n){
    const tag=document.getElementById('us-audio-'+n);
    if(tag)return JSON.parse(tag.textContent);
    const key=senseData.packs[n],folder=new URL('./offline/',location.href).href;
    let response;
    try{response=await window.caches?.match(folder+key)}catch{}
    if(!response){
      const res=await fetch(folder+key.slice(0,24)+'.bin',{credentials:'omit'});
      if(!res.ok)throw Error('Missing audio');
      response=new Response(res.body.pipeThrough(new DecompressionStream('gzip')));
    }
    const bytes=await response.arrayBuffer();
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    if(Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')!==key)throw Error('Damaged audio');
    const text=new TextDecoder().decode(bytes);
    return JSON.parse(text.slice(text.indexOf('['),text.lastIndexOf(']')+1));
  }
  async function recording(id){
    const j=id-senseData.base, n=Math.floor(j/senseData.block);
    if(!recent.has(n)){
      if(recent.size>=4)recent.delete(recent.keys().next().value);
      recent.set(n,audioPack(n));
    }
    try{
      const payload=(await recent.get(n))[j%senseData.block];
      if(!payload)throw Error('Missing example');
      return 'data:audio/mpeg;base64,'+payload;
    }catch(error){recent.delete(n);throw error}
  }
  function match(i,term){
    if(!term||!/[一-鿿]/.test(term))return;
    return rows(i).find(r=>r[1].includes(term));
  }
  function search(i,s){
    const hit=match(i,s);
    pending=hit ? {i,f:rows(i).indexOf(hit)} : null;
    return hit?hit[3]:null;
  }
  function move(i,n){
    at=i;focus=n;category='';page=0;expanded=false;formOpen=false;showAll=false;
  }
  function select(n){
    const row=rows(at)[n];
    if(!row)return;
    focus=n;example=0;
    chosenUsage=meanings[W[at].w]?{i:at,part:row[3],slot:-1}:null;
  }
  function locate(key,part,slot){
    const [type,id]=key.split(':');
    if(type==='word'||type==='sound')formOpen=slot>=0;
    if(['en','zh','coach','detail','scene','sense'].includes(type)){
      const n=rows(state.at).findIndex(r=>r[2]===+id || r[9].includes(+id));
      if(n>=0){move(state.at,n);select(n)}
      else move(state.at,Math.max(0,rows(state.at).findIndex(r=>r[3]===part)));
      revealId=+id;dict=false;
    }else if(type==='meaning'||type==='form'||type==='tip'||type==='also'||type==='usage'||type==='contrast'){
      move(state.at,Math.max(0,rows(state.at).findIndex(r=>r[3]===part)));
      formOpen=true;dict=false;
    }
    if(slot>=0){formOpen=true;chosenUsage={i:state.at,part,slot}}
  }
  function part(j){
    const f=rows(state.at).findIndex(r=>r[3]===j);
    move(state.at,Math.max(0,f));formOpen=true;dict=false;
  }
  function start(i,w){
    if(pending?.i===i){
      move(i,pending.f);pending=null;select(focus);
    }else if(at!==i||!rows(i)[focus] || (chosenUsage&&chosenUsage.part!==entry()[3])){
      const j=rows(i).findIndex(r=>r[3]===(w.choice??0));
      move(i,Math.max(0,j));formOpen=w.slot>=0;
    }
    if(w.slot>=0)formOpen=true;
  }
  const scores=i=>state.senses?.[i]||'';
  const flows={word:'评分后切换单词',sense:'评分后找未练义项',stay:'评分后停留本义'};
  function nextSense(i){
    const list=rows(i),seen=scores(i);
    for(let n=1;n<list.length;n++){
      const j=(focus+n)%list.length;
      if(!seen[j] || seen[j]==='-')return j;
    }
  }
  function score(i,s){
    const before=scores(i).padEnd(focus+1,'-');
    (state.senses??={})[i]=before.slice(0,focus)+s+before.slice(focus+1);
    return !review && (flow==='stay' || (flow==='sense' && nextSense(i)!=null));
  }
  function undo(h){
    if(h.prior)(state.senses??={})[h.i]=h.prior;
    else if(state.senses){
      delete state.senses[h.i];
      if(!Object.keys(state.senses).length)delete state.senses;
    }
    restore(h.meaning);
  }
  function advance(i){
    if(at!==i||i!==state.at)return;
    if(flow==='sense'){
      const j=nextSense(i);
      if(j!=null)select(j);
      category='';formOpen=false;
    }
    study();
  }
  const btn=(type,text,v='',cls='',attrs='')=>`<button type="button" class="${cls}" data-sense="${type}" data-value="${esc(v)}" ${attrs}>${text}</button>`;
  const tag=r=>`<span class="sense-tag ${['旧式','慎用','正式'].includes(r[6])?'formal':''}">${esc(r[6])}</span>`;
  const pos=r=>`<span class="sense-pos">${esc(r[0])}</span>`;
  const title=(r,n)=>`<span class="sense-serial">${pad(n+1)}</span><span class="sense-title" data-mask="def">${esc(r[1])}</span>`;
  const indexOfRow=r=>rows(at).indexOf(r);
  function switching(){
    return '<div class="sense-modes" role="group" aria-label="切换学习与词典">'+
      btn('mode',I('book')+'学习模式','learn','','aria-pressed="'+!dict+'"')+
      btn('mode',I('cards')+'词典模式','dict','','aria-pressed="'+dict+'"')+'</div>';
  }
  function list(lex){
    const selected=entry();
    const take=W[at].w==='take';
    const groupOf=r=>take?r[4]:r[0];
    const groups=[...new Set(lex.map(groupOf))];
    const long=lex.length>8;
    if(category&&!groups.includes(category))category='';
    if(!dict&&long)category=groupOf(selected);
    if(dict && category && groupOf(selected)!==category)category='';
    let pool=category?lex.filter(r=>groupOf(r)===category):lex;
    const tabs=(long&&groups.length>1)?'<div class="sense-tabs">'+(dict?['',...groups]:groups).map(c=>
      btn('group',esc(c||'全部'),c,'','aria-pressed="'+(c===category)+'"')).join('')+'</div>':'';
    const arrows=btn('step',I('prev'),-1,'ic','aria-label="上一条释义"')+`<span>${pad(focus+1)} / ${lex.length}</span>`+btn('step',I('next'),1,'ic','aria-label="下一条释义"');
    const head=`<div class="sense-head"><h3>${I(dict?'cards':'list')}${dict?category||'全部释义':'释义'} <small>${dict?pool.length:lex.length}</small></h3><div>${coverIcon('def')}${dict?btn('all',I('down')+(showAll?'全部收起':'全部展开')):arrows}</div></div>`;
    if(dict){
      const label=take && !category;
      const lines=pool.map((r,j)=>(label&&pool[j-1]?.[4]!==r[4]?'<h4 class="sense-divider">'+esc(r[4])+'</h4>':'')+dictEntry(r,indexOfRow(r))).join('');
      return head+tabs+'<div class="sense-dict">'+lines+'</div>'+sentenceControls();
    }
    let more='';
    const selectedIn=pool.indexOf(selected);
    if(!long&&pool.length>3){
      if(selectedIn>=3)expanded=true;
      more=btn('fold',I('down')+(expanded?'收起其他释义':'展开 '+(pool.length-3)+' 个其他释义'),0,'sense-fold','aria-expanded="'+expanded+'"');
      if(!expanded)pool=pool.slice(0,3);
    }else if(pool.length>pageSize){
      page=Math.floor(selectedIn/pageSize);
      const max=Math.ceil(pool.length/pageSize);
      more=`<div class="sense-pages">${btn('chunk','上一页',-1,'',page?'':'disabled')}${page+1} / ${max}${btn('chunk','下一页',1,'',page===max-1?'disabled':'')}</div>`;
      pool=pool.slice(page*pageSize,page*pageSize+pageSize);
    }
    return head+tabs+'<div class="sense-list">'+pool.map(r=>{
      const n=indexOfRow(r),val=scores(at)[n],done=label[val]||'未评';
      return btn('pick',title(r,n)+pos(r)+'<span lang="en" class="sense-phrase">'+maskText('en',esc(r[5]))+'</span>'+tag(r)+
        `<i title="${done}" class="sense-dot" data-mark="${val||''}" aria-label="${done}"></i>`,n,'sense-option',
        `data-lexeme="${r[2]}" aria-pressed="${r===selected}"`)
    }).join('')+'</div>'+more;
  }
  function audioButton(a){
    return `<button type="button" class="read-line" ${attr('line',a)} data-aud="line${a}" aria-label="播放或停止例句">${I('sound')}</button>`;
  }
  function dictEntry(r,n){
    const [en,zh,a]=E[r[2]],info=wordInfo(r[2]);
    const goal=exampleGoal({...W[at],p:r[0],list:forms[W[at].w]},info);
    const line=spokenLine(r[2],goal,info,false);
    return `<article class="dictionary-entry sample" data-index="${n}" data-sentence="${r[2]}" aria-current="${focus===n}">
    <div class="dictionary-heading">${btn('entry',title(r,n),n)}${pos(r)}${tag(r)}
      <div class="row">${ic('copy','copy','复制英文例句',r[2],'copy-line')}${audioButton(a)}${btn('detail',I('down'),n,'ic','aria-label="展开或收起跟读和用法" aria-expanded="'+showAll+'"')}</div>
    </div>
    <div class="dictionary-content"><div class="quote"><strong lang="en-US">${maskText('en',line)}</strong><small>${maskText('zh',esc(zh))}</small></div>
      ${btn('practice',I('book')+'练习',n,'sense-practice','aria-label="练习第 '+(n+1)+' 义"')}</div>
    <div class="dictionary-more" ${showAll?'':'hidden'}>${coaching(info)}${situation(r[2])}
      ${r[7]&&!isReference(r[2])?'<p>'+maskText('en def',esc(r[7]))+'</p>':''}${moreExamples(r[9],W[at])}</div></article>`;
  }
  function moreExamples(ids,w){
    const copy=new Set();
    const references=Object.values(state.notes||{}).filter(note=>note[0]===at)
      .map(note=>Number(note[3]?.[0].split(':')[1]));
    if(!dict)copy.add(E[currentIndex][0]);
    const extra=ids.filter(id=>{
      if(!dict && id===currentIndex)return false;
      if(copy.has(E[id][0]) && !references.includes(id) && id!==revealId)return false;
      copy.add(E[id][0]);return true
    });
    if(!extra.length)return '';
    return `<details class="more-samples sense-examples" ${extra.includes(revealId)?'open':''}><summary>更多例句 · ${extra.length}</summary>${extra.map(idx=>reader(w,idx,true)).join('')}</details>`;
  }
  function reader(w,id,secondary=false){
    let html=sentence({...w,e:[id],solo:true},0);
    const original=senseData.labels?.[id];
    if(secondary && original)html=html.replace('例句跟读','<span class="sense-title">'+maskText('def',esc(original))+'</span>');
    return secondary?html.slice(0,html.indexOf('<div class="sentence-rate">'))+'</div>':html;
  }
  const isReference=i=>!!senseData.samples[i-senseData.first]?.[5];
  function body(w,i,legacy){
    start(i,w);
    const lex=rows(i),r=entry(),form=w.slot>=0;
    const dom=document.createElement('template');dom.innerHTML=legacy;
    const defs=dom.content;
    defs.querySelector('.eg').remove();
    defs.querySelectorAll('.eye-btn').forEach(el=>el.remove());
    const oldInfo=`<details class="sense-legacy" ${formOpen?'open':''}><summary>${I('down')}${w.list?'词形与用法':'原词卡资料'}</summary>${dom.innerHTML}</details>`;
    currentIndex=form?w.e[example]:r[2];
    let html=list(lex);
    if(!dict){
      const assigned=new Set(lex.flatMap(x=>[x[2],...x[9]]));
      const first=lex.find(x=>x[3]===r[3]);
      const other=[...new Set([...(form?[]:r[9]),...(form||first===r?w.e.filter(id=>!assigned.has(id)):[])])];
      if(revealId!=null&&revealId!==currentIndex&&!other.includes(revealId)&&E[revealId])other.push(revealId);
      html+=reader(w,currentIndex)+moreExamples(other,w);
    }
    revealId=undefined;
    return html+oldInfo;
  }
  // Some senses have different sounds within one part of speech (lead, bass).
  // Keep the original data unmodified for form buttons and old annotations.
  function spoken(w){
    const override=at===state.at&&entry()?.[10];
    return override && !(w.slot>=0)?{...w,k:override[0],a:override[1]}:w;
  }
  function shown(w){return at===state.at?[currentIndex]:[w.e[example]]}
  function ribbon(){
    return '<svg class="sense-wave" viewBox="0 0 640 120" aria-hidden="true" preserveAspectRatio="none">'+
      Array.from({length:26},(_,j)=>`<path fill="none" stroke="currentColor" stroke-width=".66" d="M0 75 C134 ${46+1.6*j} 196 ${116-1.6*j} 300 ${63-j} S 468 ${2+5*j} 550 ${47+2*j} S 614 ${65-2*j} 660 14"/>`).join('')+'</svg>';
  }
  function sides(i,r){
    const w=W[i].w, spec=senseData.demos[w], demo=spec?.rows[focus];
    const current=$('.usage-guide'), compare=$('.contrast-card');
    const keep=(el,name)=>{
      if(!el)return;
      const wrap=document.createElement('details');
      wrap.className='sense-older';
      wrap.innerHTML='<summary>'+esc(name)+'</summary>';
      el.before(wrap);wrap.append(el);
    };
    if(demo){
      const [headline,why,pair,near,me,vs]=demo;
      const target=comparisonTarget(near), related=target?W[target.i]:null;
      keep(current,'查看原词卡的语感与用法');
      keep(compare,'查看原词卡的辨析');
      const examples=pair.map(([en,zh,a])=>`<div class="detail-pair"><p lang="en">${maskText('en',esc(en))}${audioButton(a)}</p><p>${maskText('zh',esc(zh))}</p></div>`).join('');
      $('.notes-panel').insertAdjacentHTML('afterend',`<aside class="panel sense-guide"><h3>${I('book')}语感与用法<small>${pad(focus+1)}</small></h3><div ${maskAttrs('def')}><h4>${esc(headline)}</h4><p>${esc(why)}</p>${examples}</div></aside>`);
      $('.study-left .list').insertAdjacentHTML('afterend',`<aside class="panel sense-compare"><h3>${I('cards')}近义词辨析</h3>
        <h4>${esc(w)}${ic('sound','word','播放单词')}</h4><p>${maskText('def',esc(me))}</p>
        <h4>${related?`<button data-x="compare-open" data-choice="-1" data-v="${target.i}">${esc(near)}${I('next')}</button>${ic('sound','listen','听 '+near,target.i)}`:esc(near)}</h4>
        <p>${maskText('def',esc(vs))}</p></aside>`);
    }else if(r[8]&&r[2]>=senseData.first){
      keep(compare,'原词卡的辨析');keep(current,'原词卡的语感与用法');
      $('.notes-panel').insertAdjacentHTML('afterend',`<aside class="panel sense-guide"><h3>${I('book')}语感与用法<small>${pad(focus+1)}</small></h3><h4>${maskText('def',esc(r[1]))}</h4>
      <p lang="en">${maskText('en def',esc(r[7]))}</p><div class="detail-pair">${maskText('en',esc(E[r[2]][0]))}${audioButton(E[r[2]][2])}</div></aside>`);
    }
    if(spec?.extras.length){
      $('.study-left').insertAdjacentHTML('beforeend','<aside class="panel sense-extras"><h3>'+I('list')+'常用搭配</h3>'+
        spec.extras.map(([name,zh,en,cn,a])=>`<details><summary>${esc(name)}${I('down')}<small>${maskText('def',esc(zh))}</small></summary>${maskText('en',esc(en))}${audioButton(a)}<p>${maskText('zh',esc(cn))}</p></details>`).join('')+'</aside>');
    }
  }
  function lens(container){
    if(!container||!matchMedia('(hover:hover) and (pointer:fine)').matches)return;
    const active=container.querySelector('[aria-pressed=true]');
    if(!active)return;
    const pane=document.createElement('span');
    pane.ariaHidden='true';pane.className='sense-lens';container.append(pane);
    function follow(el){
      pane.style.transform=`translate(${el.offsetLeft}px,${el.offsetTop}px)`;
      pane.style.width=el.offsetWidth+'px';pane.style.height=el.offsetHeight+'px';
    }
    const reset=()=>follow(active);
    reset();
    container.classList.add('with-lens');
    requestAnimationFrame(()=>pane.classList.add('ready'));
    container.onpointerover=e=>{const el=e.target.closest('button');if(el&&e.pointerType!=='touch')follow(el)};
    container.onpointerleave=reset;
    container.onfocusin=e=>{if(e.target.matches('button'))follow(e.target)};
    container.onfocusout=reset;
    const resized=new ResizeObserver(()=>{if(container.isConnected)reset();else resized.disconnect()});
    resized.observe(container);
  }
  function mount(w,i){
    const card=$('.wordcard'),hero=card.querySelector('.hero'),bar=hero.querySelector('.bar'),banner=hero.querySelector('.banner'),r=entry();
    card.classList.add('multi-card');card.classList.toggle('dictionary',dict);
    hero.insertAdjacentHTML('afterbegin',ribbon());
    const star=bar.querySelector('[data-x="star"]');
    banner.querySelector('h2').after(star);star.insertAdjacentHTML('afterend','<span class="heading-break"></span>');
    for(const el of hero.querySelectorAll('.side-links button'))el.title=el.textContent;
    const posLabel=(w.slot>=0?w.p:r[0]);
    banner.querySelector('strong').insertAdjacentHTML('afterend',
      `<span class="sense-pos">${esc(posLabel)} ${esc(partNames[posLabel]||'')}</span>`+
      btn('forms',(w.list?'词形':'词性')+I('down'),'','form-link','aria-expanded="'+formOpen+'"'));
    bar.querySelector('.row').remove();
    bar.insertAdjacentHTML('beforeend',switching());
    const legacy=card.querySelector('.sense-legacy');
    legacy.addEventListener('toggle',()=>{if(legacy.isConnected)formOpen=legacy.open});
    if(!formOpen)legacy.removeAttribute('open');
    card.querySelector('.content').prepend(legacy);
    for(const el of card.querySelectorAll('.sense-title')){
      const hide=hidden==='def';
      el.toggleAttribute('inert',hide);if(hide)el.setAttribute('aria-hidden','true');
    }
    const status=card.querySelector('.status');status.hidden=dict;
    if(!dict){
      const picks=card.querySelector('.content > .eg .sample .bar .row');
      const rate=card.querySelector('.content > .eg > .sentence-rate');
      if(picks&&rate)picks.prepend(rate);
      const picked=scores(i)[focus];
      for(const b of status.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.v===picked));
      const first=card.querySelector('.content > .eg .eg-title');
      if(first)first.insertAdjacentHTML('afterbegin',I('test'));
    }
    card.insertAdjacentHTML('afterend',`<div class="sense-tools">${btn('source','词典来源')}${dict||review?'':btn('flow',I('next')+flows[flow],'','flow-button','title="切换评分后的动作"')}</div>`);
    for(const b of $$('.wlist .wbtn')){
      const id=+b.dataset.v;
      if(rows(id))b.insertAdjacentHTML('beforeend',`<span class="sense-count" title="已评义项 / 全部义项">${scores(id).replaceAll('-','').length} / ${rows(id).length}</span>`);
    }
    if(dict){
      const rate=card.querySelector('.content > .sentence-rate');
      if(rate)card.querySelector('.sense-head>div').prepend(rate);
    }
    sides(i,r);
    for(const box of card.querySelectorAll('.sense-modes,.sense-list'))lens(box);
    card.querySelectorAll('.side-links button').forEach(el=>{
      const target=el.dataset.note;
      if(target==='compare'&&!$('.contrast-card,.sense-compare'))el.hidden=true;
      if(target==='usage'&&!$('.usage-guide,.sense-guide'))el.hidden=true;
    });
  }
  function scrollCurrent(){
    requestAnimationFrame(()=>{
      const active=dict?$('.dictionary-entry[aria-current=true]'):$('.sense-option[aria-pressed=true]');
      if(!active)return;
      const pane=active.closest('.sense-dict');
      if(pane&&pane.scrollHeight>pane.clientHeight){
        pane.scrollTop+=active.getBoundingClientRect().top-pane.getBoundingClientRect().top-6;
      }
      const rect=active.getBoundingClientRect();
      if(rect.top<90 || rect.bottom>innerHeight-60)active.scrollIntoView({block:'center',behavior:'instant'});
    });
  }
  function shortcut(key){
    if(key.toLowerCase()==='m')document.querySelector('[data-sense=mode][aria-pressed=false]')?.click();
    else if(key==='ArrowLeft'||key==='ArrowRight'){
      if(!dict && rows(at).length===1)return false;
      if(ratingControls.busy())return true;
      const d=key==='ArrowLeft'?-1:1;
      const all=rows(at);
      const pool=category&&dict?all.filter(r=>(W[at].w==='take'?r[4]:r[0])===category):all;
      stop();select(indexOfRow(pool[(pool.indexOf(entry())+d+pool.length)%pool.length]));
      formOpen=false;study();scrollCurrent();
    }else return false;
    return true;
  }
  document.addEventListener('click',e=>{
    const button=e.target.closest('[data-sense]');
    if(!button||button.disabled||ratingControls.busy())return;
    if(button.contains(getSelection()?.anchorNode)&&!getSelection()?.isCollapsed)return;
    const type=button.dataset.sense,v=button.dataset.value,n=+v;
    if(type==='source')return pop('词典来源',`<div class="source-notice">${esc(senseData.notice)}</div>`);
    if(type==='detail'){
      const more=button.closest('article').querySelector('.dictionary-more');
      more.hidden=!more.hidden;button.setAttribute('aria-expanded',!more.hidden);annotations.schedule();return;
    }
    if(type==='all'){
      showAll=!showAll;
      for(const el of $$('.dictionary-more'))el.hidden=!showAll;
      for(const b of $$('[data-sense=detail]'))b.setAttribute('aria-expanded',showAll);
      button.innerHTML=I('down')+(showAll?'全部收起':'全部展开');annotations.schedule();return;
    }
    if(type==='forms'){
      const el=$('.sense-legacy');formOpen=!formOpen;el.open=formOpen;
      button.setAttribute('aria-expanded',formOpen);return;
    }
    if(type==='flow'){
      flow={word:'sense',sense:'stay',stay:'word'}[flow];
      try{localStorage.setItem('american3000.advance',flow)}catch{}
      button.innerHTML=I('next')+flows[flow];return;
    }
    stop();
    const list=rows(at);
    const groupOf=r=>W[at].w==='take'?r[4]:r[0];
    if(type==='mode'){
      if(dict===(v==='dict'))return;
      dict=v==='dict';category='';showAll=false;formOpen=false;
      if(activeCard().slot>=0)select(focus);
    }else if(type==='fold'){
      expanded=!expanded;if(!expanded&&focus>2)select(0);
    }else if(type==='group'){
      category=v;showAll=false;
      if(v&&groupOf(entry())!==v)select(list.findIndex(r=>groupOf(r)===v));
    }else if(type==='chunk'){
      const subset=list.filter(r=>!category||groupOf(r)===category);
      const next=subset[(page+n)*pageSize];if(next)select(indexOfRow(next));
    }else if(type==='step'){
      select((focus+n+list.length)%list.length);formOpen=false;
    }else if(['entry','pick','practice'].includes(type)){
      select(n);formOpen=false;
      if(type==='practice'){dict=false;showAll=false;category=''}
    }
    study();scrollCurrent();
  });
  return {init,body,mount,shortcut,match,search,locate,recording,valid,capture,restore,undo,score,advance,part,
    spoken,shown,isReference,dictionary:()=>dict,form:()=>{formOpen=true;dict=false}};
})();
