// The submitted entries belong to the lesson snapshot. Unsaved drafts belong
// to this tab only, and are discarded when changing accounts (a full remount).
const notebook = (() => {
  const drafts = new Map();
  const maxLength = 2000;
  const editor = () => document.querySelector('#note-editor');
  const draft = i => drafts.get(i) || {text:''};
  const items = () => Object.entries(state.notes || {});
  const words = () => new Set(items().map(([,row]) => row[0]));
  const icon = path => '<svg class="s" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
  const pen = icon('M14 5l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z');
  const trash = icon('M3 6h18M9 6V3h6v3m-10 0 1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7');
  const book = icon('M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM3 8h4m-4 4h4m-4 4h4M10 8h5m-5 4h3');
  const date = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  function newId(){
    return 'note' + Array.from(crypto.getRandomValues(new Uint8Array(20)), n => String.fromCharCode(97+n%26)).join('');
  }
  function ownNotes(i){
    return items().filter(([,row]) => row[0]===i).sort((a,b)=>b[1][1]-a[1][1]);
  }
  function valid(entries){
    return entries===undefined || (!!entries && typeof entries==='object' && !Array.isArray(entries) &&
      Object.entries(entries).every(([id,row])=>/^note[a-z]{20}$/.test(id) && Array.isArray(row) &&
        row.length===3 && Number.isInteger(row[0]) && !!W[row[0]] && Number.isSafeInteger(row[1]) &&
        row[1]>0 && row[1]<=8640000000000000 && typeof row[2]==='string' &&
        row[2].length<=maxLength && row[2].trim()!=='' && !row[2].includes('\0')));
  }
  // Leave room for all review marks and favorites in the progress row.
  function fits(entries){
    return new TextEncoder().encode(JSON.stringify(entries)).length + 28*Object.keys(entries).length <= 240000;
  }
  function entry([id,[,created,text]]){
    const stamp = new Date(created);
    return '<li class="note-item" data-id="'+id+'"><div class="bar"><time datetime="'+stamp.toISOString()+'">'+
      esc(date.format(stamp))+'</time><div class="row"><button type="button" class="ic" data-note="edit" aria-label="编辑笔记">'+pen+
      '</button><button type="button" class="ic" data-note="remove" aria-label="删除笔记">'+trash+'</button></div></div>'+
      '<p dir="auto">'+esc(text)+'</p></li>';
  }
  function render(i){
    const entries = ownNotes(i), d = draft(i), value = d.edit ?? d.text;
    const mode = window.Study?.signedIn ? '随账号同步' : '仅存本机';
    return '<aside class="panel notes-panel" aria-label="我的笔记" data-word="'+i+'">'+
      '<h2>'+book+'我的笔记<span class="note-word" lang="en-US">'+esc(W[i].w)+'</span><span class="pos">'+entries.length+'</span></h2>'+
      '<form id="note-form"><textarea id="note-editor" aria-label="给 '+esc(W[i].w)+' 写笔记" rows="4" maxlength="'+maxLength+
      '" placeholder="写下你的造句或疑问…" dir="auto">'+esc(value)+'</textarea>'+
      '<div class="bar"><span class="note-mode">'+mode+'</span>'+
      (d.id ? '<button type="button" data-note="cancel">取消</button>' : '')+
      '<button class="btn" type="submit" title="Ctrl / ⌘ + Enter"'+(value.trim()?'':' disabled')+'>'+I('k')+
      (d.id?'保存修改':'保存笔记')+'</button></div></form>'+
      '<ol class="note-list">'+entries.map(entry).join('')+'</ol></aside>';
  }
  function shortcuts(){
    return '<div class="side-links">'+
      '<button type="button" data-note="compare">'+I('list')+'辨析</button>'+
      '<button type="button" data-note="write">'+book+'笔记</button>'+
      '<button type="button" data-note="usage">'+I('book')+'用法</button></div>';
  }
  function refresh(focus=false){
    document.querySelector('.notes-panel').outerHTML=render(state.at);
    if(focus)editor().focus();
  }
  function capture(){
    const el=editor();
    if(!el || document.activeElement!==el) return;
    return {i:+el.closest('.notes-panel').dataset.word, start:el.selectionStart, end:el.selectionEnd, y:el.scrollTop};
  }
  function restore(cursor){
    if(cursor && cursor.i===state.at){
      const el=editor();
      el.focus({preventScroll:true});
      el.setSelectionRange(cursor.start,cursor.end);
      el.scrollTop=cursor.y;
    }
  }
  function commit(next){
    const previous=state.notes;
    state.notes=next;
    save();
    if(writable)return true;
    state.notes=previous;
    toast('笔记未保存，请检查浏览器存储空间。');
    return false;
  }
  document.addEventListener('focusin',event=>{
    if(event.target.id==='note-editor' && playMode==='series')stop();
  });
  document.addEventListener('input',event=>{
    const el=event.target;
    if(el.id!=='note-editor')return;
    const d=draft(state.at);
    d[d.id?'edit':'text']=el.value;
    drafts.set(state.at,d);
    el.form.querySelector('[type=submit]').disabled=!el.value.trim();
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='note-form')return;
    event.preventDefault();
    const i=state.at, d=draft(i), text=editor().value.trim();
    if(!text)return;
    const old=state.notes?.[d.id];
    // Preserve both versions if a different device edited this note meanwhile.
    const update=d.id && old?.[0]===i && old[2]===d.original;
    const row=[i,update?old[1]:Date.now(),text];
    const next={...state.notes,[update?d.id:newId()]:row};
    if(!valid(next)){toast('笔记含无效字符或超过 '+maxLength+' 字。');return}
    if(!fits(next)){toast('笔记空间不足，请先导出备份，再精简笔记。');return}
    if(!commit(next))return;
    if(d.id && d.text)drafts.set(i,{text:d.text});
    else drafts.delete(i);
    refresh();
    toast(d.id && !update?'原笔记有变动，已另存为新笔记。':'笔记已保存');
  });
  document.addEventListener('click',event=>{
    const b=event.target.closest('button[data-note]');
    if(!b)return;
    const action=b.dataset.note, i=state.at, d=draft(i);
    if(action==='write' || action==='compare' || action==='usage'){
      const dest=document.querySelector(action==='write'?'.notes-panel':action==='compare'?'.contrast-card':'.usage-guide');
      if(action==='compare' && dest)dest.dataset.fromY=window.scrollY;
      dest?.scrollIntoView({block:'start'});
      if(action==='write')editor().focus({preventScroll:true});
      return;
    }
    if(action==='cancel'){
      drafts.set(i,{text:d.text}); refresh(true); return;
    }
    const id=b.closest('.note-item')?.dataset.id, row=state.notes?.[id];
    if(!row || row[0]!==i)return;
    if(action==='edit'){
      if(d.id===id){editor().focus();return}
      if(d.id && d.edit!==d.original && !confirm('放弃正在编辑的修改？'))return;
      drafts.set(i,{text:d.text,id,edit:row[2],original:row[2]});
      refresh(true);
    }else if(action==='remove' && confirm('删除这条笔记？')){
      const next={...state.notes};
      delete next[id];
      if(!commit(next))return;
      if(d.id===id)drafts.set(i,{text:d.text});
      refresh();toast('笔记已删除');
    }
  });
  return {render,shortcuts,words,capture,restore,valid,fits};
})();
