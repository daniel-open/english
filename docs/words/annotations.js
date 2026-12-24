// A selection is local to one piece of lesson text. Never store DOM paths,
// screen coordinates or HTML. Ranges are rebuilt after each lesson redraw.
const annotations = (() => {
  const icon='<svg class="s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 17H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-8l-5 4zM12 7v6m-3-3h6"/></svg>';
  const labels={word:'单词',sound:'音标',meaning:'释义',form:'词形',tip:'用法提示',also:'补充',sense:'词义',
    en:'例句',zh:'译文',coach:'跟读',detail:'跟读提示',scene:'场景',contrast:'辨析',usage:'语感与用法'};
  const masks={meaning:'def',sense:'def',en:'en',zh:'zh',coach:'en',detail:'en',scene:'en zh',
    tip:'en zh def',usage:'en zh def',contrast:'en zh def',also:'def'};
  const passages=new Map();
  let panel, links=[], pin, layer, selected, frame, hover, pulse, timer;
  const resize=new ResizeObserver(schedule);
  const valid=a=>Array.isArray(a) && a.length===5 && typeof a[0]==='string' &&
    /^[a-z]{2,12}(:[0-9]{1,6}){0,2}$/.test(a[0]) && Number.isInteger(a[1]) && a[1]>=0 && a[1]<100000 &&
    typeof a[2]==='string' && a[2].length<=2000 && !!a[2].trim() && !a[2].includes('\0') &&
    Number.isInteger(a[3]) && a[3]>=0 && a[3]<100 && Number.isInteger(a[4]) && a[4]>=-1 && a[4]<8;
  function excerpt(source){
    if(!source)return '';
    const kind=source[0].split(':')[0];
    const label=Object.hasOwn(labels,kind)?labels[kind]:'原文';
    const mask=Object.hasOwn(masks,kind)?masks[kind]:'';
    return '<span class="source-label">'+label+'</span><span class="source-text" '+(mask?maskAttrs(mask):'')+'>'+esc(source[2])+'</span>';
  }
  function indexPassages(){
    passages.clear();
    const card=document.querySelector('.wordcard');
    function register(parent,selector,key){
      parent.querySelectorAll(selector).forEach((el,n)=>{
        const id=key+':'+n;
        el.dataset.passage=id;
        passages.set(id,el);
      });
    }
    register(card,'.banner h2','word');
    register(card,'.banner strong','sound');
    register(card,'.meaning [data-mask],.usage [data-mask]','meaning');
    register(card,'.verb-forms :is(small,b,i)','form');
    register(card,'.desc','tip');
    register(card,'.also :is(b,i,.hint-slot)','also');
    for(const sample of card.querySelectorAll('[data-sentence]')){
      const id=':'+sample.dataset.sentence;
      register(sample,'.sense-title','sense'+id);
      register(sample,'.quote strong > [data-mask]','en'+id);
      register(sample,'.quote small > [data-mask]','zh'+id);
      register(sample,'.coach summary > span','coach'+id);
      register(sample,'.more-notes p','detail'+id);
      register(sample,'.scene-body :is(p,summary)','scene'+id);
    }
    for(const el of card.querySelectorAll('[data-lexeme]')){
      register(el,'.sense-title','sense:'+el.dataset.lexeme);
    }
    register(document,'.contrast-entry :is(strong,small,p)','contrast');
    register(document,'.usage-guide :is(h4,dt,dd > span,.usage-context,.usage-en,.usage-zh,.usage-tip,.usage-takeaway)','usage');
  }
  function visible(el){
    return el?.isConnected && !el.closest('[inert],[hidden]') && !el.querySelector('[inert]') &&
      el.getClientRects().length && getComputedStyle(el).visibility==='visible';
  }
  // Flatten only text nodes. The same range spans mark, weak stress and
  // liaison spans even when the learner switches all the marks off.
  function resolve([key,start,quote,part,slot]){
    const el=passages.get(key);
    if(!el)return;
    const card=activeCard();
    const kind=key.split(':')[0];
    if(['sound','form','tip','contrast','usage','also'].includes(kind) && (card.choice??0)!==part)return;
    if(['word','sound'].includes(kind) && (card.slot??-1)!==slot)return;
    if(el.textContent.slice(start,start+quote.length)!==quote)return;
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    const range=document.createRange(), end=start+quote.length;
    let n=0;
    for(let node; (node=walker.nextNode()); ){
      const next=n+node.length;
      if(start>=n && start<next)range.setStart(node,start-n);
      if(end<=next){
        range.setEnd(node,end-n);
        return {el,range};
      }
      n=next;
    }
  }
  function readSelection(){
    const selection=getSelection();
    if(!panel?.isConnected || !selection?.rangeCount || selection.isCollapsed || document.querySelector('dialog[open]'))return;
    const range=selection.getRangeAt(0);
    const owner=node=>(node.nodeType===1?node:node.parentElement)?.closest('[data-passage]');
    let el=owner(range.startContainer)||owner(range.endContainer);
    if(!el){
      const common=range.commonAncestorContainer;
      if(common.nodeType===1)el=common.querySelector('[data-passage]');
    }
    if(!visible(el))return;
    const text=range.toString(), quote=text.trim();
    if(!quote)return;
    const prefix=document.createRange();
    prefix.selectNodeContents(el);
    if(el.contains(range.startContainer))prefix.setEnd(range.startContainer,range.startOffset);
    else prefix.collapse(true);
    const start=prefix.toString().length+(el.contains(range.startContainer)?text.length-text.trimStart().length:0);
    const card=activeCard();
    const source=[el.dataset.passage,start,quote,card.choice??0,card.slot??-1];
    if(!valid(source))return;
    const found=resolve(source);
    if(found)return {...found,source,word:state.at};
  }
  function hidePin(){
    selected=null;
    pin?.remove();
  }
  function placePin(){
    if(!selected || !visible(selected.el))return hidePin();
    const rect=selected.range.getBoundingClientRect();
    const viewport=window.visualViewport;
    const left=viewport?.offsetLeft||0, top=viewport?.offsetTop||0;
    const bottom=top+(viewport?.height||innerHeight);
    const edge=Math.max(top,document.querySelector('header')?.getBoundingClientRect().bottom||0);
    if(rect.bottom<edge || rect.top>bottom)return hidePin();
    const x=Math.min(left+(viewport?.width||innerWidth)-50,Math.max(left+6,rect.right-21));
    const above=rect.top-52, below=rect.bottom+10;
    const touch=matchMedia('(pointer:coarse)').matches;
    const y=above>edge+4 && (!touch || below+46>bottom) ? above : Math.min(bottom-48,below);
    pin.style.left=x+'px';
    pin.style.top=Math.max(top+4,y)+'px';
    if(!pin.isConnected)document.body.append(pin);
  }
  function selectionChanged(){
    const next=readSelection();
    if(!next)return hidePin();
    if(!pin){
      pin=document.createElement('button');
      pin.type='button';
      pin.className='comment-pin';
      pin.title='添加留言';
      pin.setAttribute('aria-label',pin.title);
      pin.setAttribute('aria-haspopup','dialog');
      pin.innerHTML=icon;
      pin.onpointerdown=e=>{if(e.pointerType!=='touch')e.preventDefault()};
      // Mobile WebKit sometimes dismisses the selection instead of emitting
      // a click. Finish the tap while the native selection still exists.
      pin.ontouchend=e=>{
        const finger=e.changedTouches[0];
        if(!finger || !pin.contains(document.elementFromPoint(finger.clientX,finger.clientY)))return;
        e.preventDefault();
        pin.click();
      };
      pin.onclick=()=>{
        if(!selected || selected.word!==state.at)return;
        const {source}=selected;
        hidePin();
        getSelection()?.removeAllRanges();
        notebook.compose(source);
      };
    }
    selected=next;
    placePin();
    hover=null;
    redraw();
  }
  function highlight(name,ranges){
    if(!window.CSS?.highlights || !window.Highlight)return;
    if(ranges.length)CSS.highlights.set(name,new Highlight(...ranges));
    else CSS.highlights.delete(name);
  }
  function rebuild(){
    hidePin();
    hover=pulse=null;
    links=[];
    resize.disconnect();
    panel=document.querySelector('.notes-panel');
    if(panel){
      indexPassages();
      resize.observe(panel);
      resize.observe(document.querySelector('.wordcard'));
      for(const item of panel.querySelectorAll('.note-item')){
        const source=state.notes?.[item.dataset.id]?.[3];
        const found=source && resolve(source);
        if(found)links.push({...found,item});
      }
    }
    redraw();
  }
  function rects(link){
    return Array.from(link.range.getClientRects()).filter(r=>r.width>0 && r.height>0);
  }
  function hits(link,x,y){
    return rects(link).some(r=>x>=r.left-1 && x<=r.right+1 && y>=r.top-2 && y<=r.bottom+2);
  }
  // The paths sit outside the filtered cards, in viewport coordinates.
  // Aim for the baseline, then turn in the gutter instead of crossing the text.
  function connect(link){
    const from=rects(link).at(-1);
    const to=link.item.getBoundingClientRect(), list=link.item.parentElement.getBoundingClientRect();
    const ceiling=Math.max(0,document.querySelector('header')?.getBoundingClientRect().bottom||0);
    if(!from || from.bottom<ceiling || from.top>innerHeight || to.bottom<Math.max(list.top,ceiling) ||
       to.top>Math.min(list.bottom,innerHeight))return '';
    const x=from.right+2, y=from.bottom+2;
    const right=panel.getBoundingClientRect().left;
    const tx=to.left+1, ty=Math.min(to.bottom-6,list.bottom-3,innerHeight-4,Math.max(to.top+23,list.top+4,ceiling+4));
    let path, end=tx;
    if(x<tx-8 && from.left<right){
      const bend=Math.max(x+3,right-14), near=Math.max(x,bend-39);
      path='M'+x+' '+y+' H'+near+' C'+(bend+21)+' '+y+' '+(right-30)+' '+ty+' '+tx+' '+ty;
    }else{
      // Stacked layout or a quotation in the usage card beneath the notes.
      const rail=Math.min(innerWidth-4,Math.max(to.right,from.right)+9);
      end=to.right;
      path='M'+x+' '+y+' C'+rail+' '+y+' '+rail+' '+ty+' '+end+' '+ty;
    }
    return '<path d="'+path+'"/><circle cx="'+x+'" cy="'+y+'" r="2.6"/><circle cx="'+end+'" cy="'+ty+'" r="3"/>';
  }
  // Only scroll the comments themselves, never the reader's page on hover.
  function showItems(matches){
    const first=matches[0].item, last=matches.at(-1).item, list=first.parentElement;
    const top=first.offsetTop, bottom=last.offsetTop+last.offsetHeight;
    if(top<list.scrollTop || bottom>list.scrollTop+list.clientHeight){
      list.scrollTop=Math.min(top,Math.max(0,bottom-list.clientHeight+3));
    }
  }
  function redraw(){
    frame=0;
    if(selected)placePin();
    if(!panel?.isConnected){
      links=[];
      passages.clear();
      resize.disconnect();
    }
    const live=panel?.isConnected && !document.querySelector('dialog[open]');
    const available=live?links.filter(link=>visible(link.el)):[];
    const pointed=hover && document.elementFromPoint(hover.x,hover.y);
    const item=pointed?.closest('.note-item');
    const active=available.filter(link=>pulse ? pulse.includes(link) :
      item ? item===link.item : pointed && link.el.contains(pointed) && hits(link,hover.x,hover.y));
    if(!item && active.length && !pulse)showItems(active);
    for(const link of links)link.item.classList.toggle('linked-comment',active.includes(link));
    highlight('comment-text',available.map(link=>link.range));
    highlight('comment-focus',active.map(link=>link.range));
    const paths=active.map(connect).join('');
    if(!paths){layer?.remove();return}
    if(!layer){
      layer=document.createElementNS('http://www.w3.org/2000/svg','svg');
      layer.classList.add('comment-lines');
      layer.setAttribute('aria-hidden','true');
    }
    if(!layer.isConnected)document.body.append(layer);
    if(layer.innerHTML!==paths)layer.innerHTML=paths;
  }
  function schedule(){
    if(!frame && (selected || links.length || layer?.isConnected))frame=requestAnimationFrame(redraw);
  }
  function flash(matches){
    clearTimeout(timer);
    pulse=matches;
    timer=setTimeout(()=>{pulse=null;schedule()},1900);
    schedule();
  }
  function pointTo(id){
    const source=state.notes?.[id]?.[3];
    if(!source)return;
    const [key,,,part,slot]=source;
    const [type,idx]=key.split(':');
    let found=resolve(source);
    if(!found||found.el.closest('.dictionary-more[hidden]')){
      const rows=meanings[W[state.at].w];
      if(rows && (!rows[part] || (slot>=0 && !forms[rows[part][5]]?.[slot])))return toast('这条留言的原文已变动。');
      if(['coach','detail'].includes(type) && state.guides===false)return toast('请先打开例句的「标记」。');
      stop();
      chosenUsage=rows?{i:state.at,part,slot}:null;
      example=['en','zh','coach','detail','scene','sense'].includes(type)?Math.max(0,activeCard().e.indexOf(+idx)):0;
      senseUI.locate(key,part,slot);
      study();
      found=resolve(source);
    }
    if(!found)return toast('这条留言的原文已变动。');
    const {el}=found, pair=el.closest('article[data-pair]');
    if(pair?.hidden)selectUsagePair(pair.dataset.pair);
    for(let section=el.closest('details');section;section=section.parentElement.closest('details'))section.open=true;
    if(!visible(el))return toast('请先显示遮住的原文。');
    el.scrollIntoView({block:'center',inline:'nearest'});
    flash(links.filter(link=>link.item.dataset.id===id));
  }
  function saved(id){
    const item=panel.querySelector('[data-id="'+id+'"]');
    if(!item)return;
    const link=links.find(l=>l.item===item);
    showItems([{item}]);
    if(matchMedia('(max-width:1149px)').matches)item.scrollIntoView({block:'nearest'});
    if(link)flash([link]);
  }
  document.addEventListener('selectionchange',selectionChanged);
  // WebKit can suppress native selection in clickable word forms and
  // definitions. A drag inside the text still needs to take precedence over play.
  let drag,tap;
  document.addEventListener('pointerdown',e=>{
    drag=tap=null;
    const el=e.target.closest('[data-passage]');
    if(e.pointerType==='touch' && el && links.some(link=>link.el===el)){
      tap={el,x:e.clientX,y:e.clientY,time:e.timeStamp};
    }
    if(e.button || e.pointerType==='touch' || !el?.closest('button'))return;
    const start=document.caretRangeFromPoint?.(e.clientX,e.clientY);
    if(start && el.contains(start.startContainer))drag={el,start,x:e.clientX};
  });
  document.addEventListener('pointerup',()=>{drag=null;requestAnimationFrame(selectionChanged)});
  document.addEventListener('pointercancel',()=>{drag=tap=null});
  document.addEventListener('pointermove',e=>{
    if(drag && e.buttons && Math.abs(e.clientX-drag.x)>=4){
      const end=document.caretRangeFromPoint(e.clientX,e.clientY);
      if(end && drag.el.contains(end.startContainer)){
        getSelection().setBaseAndExtent(drag.start.startContainer,drag.start.startOffset,end.startContainer,end.startOffset);
      }
    }
    if(!links.length || e.pointerType==='touch' || e.buttons)return;
    if(!hover && !pulse && !e.target.closest('[data-passage],.note-item'))return;
    hover=e.target.closest('[data-passage],.note-item')?{x:e.clientX,y:e.clientY}:null;
    pulse=null;
    schedule();
  },{passive:true});
  document.addEventListener('pointerleave',()=>{hover=null;schedule()});
  document.addEventListener('click',e=>{
    if(!panel?.isConnected)return;
    // At the last character mouseup can land on the containing button.
    const selection=readSelection();
    if(selection && (selection.el.contains(e.target) || e.target.contains(selection.el))){
      e.stopPropagation();
      e.preventDefault();
    }
  },true);
  // A short tap follows the highlighted passage. Keep long presses, drags
  // and scrolling available for native text selection and copy.
  document.addEventListener('touchend',e=>{
    const finger=e.changedTouches[0], start=tap;
    tap=null;
    if(!start || !finger || e.touches.length || e.timeStamp-start.time>350 || !getSelection()?.isCollapsed)return;
    if(Math.hypot(finger.clientX-start.x,finger.clientY-start.y)>10)return;
    const matches=links.filter(link=>link.el===start.el && visible(start.el) && hits(link,start.x,start.y));
    if(matches.length){
      e.preventDefault();
      showItems(matches);
      matches[0].item.scrollIntoView({block:'center'});
      flash(matches);
    }
  },{passive:false});
  document.addEventListener('toggle',schedule,true);
  document.addEventListener('scroll',schedule,{capture:true,passive:true});
  window.addEventListener('resize',schedule);
  window.visualViewport?.addEventListener('resize',schedule);
  window.visualViewport?.addEventListener('scroll',schedule);
  window.addEventListener('blur',()=>{hover=null;schedule()});
  document.addEventListener('keydown',e=>{
    if(selected && (e.ctrlKey || e.metaKey) && e.altKey && e.code==='KeyM'){
      e.preventDefault();
      pin.click();
      return;
    }
    if(!selected || e.key!=='Escape')return;
    hidePin();
    getSelection()?.removeAllRanges();
    e.stopImmediatePropagation();
  });
  return {valid,icon,excerpt,rebuild,pointTo,saved,schedule};
})();
