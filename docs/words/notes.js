// The submitted entries belong to the lesson snapshot. Unsaved drafts belong
// to this tab only, and are discarded when changing accounts (a full remount).
const notebook = (() => {
  const drafts = new Map();
  const maxLength = 2000;
  const editor = () => document.querySelector('#note-editor');
  let current;
  const items = () => Object.entries(state.notes || {});
  const words = () => new Set(items().map(([,row]) => row[0]));
  const icon = path => '<svg class="s" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
  const pen = icon('M14 5l5 5M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z');
  const expand = icon('M14 4h6v6M20 4l-7 7M10 20H4v-6m0 6 7-7');
  const trash = icon('M3 6h18M9 6V3h6v3m-10 0 1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7');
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
        (row.length===3 || (row.length===4 && annotations.valid(row[3]))) && Number.isInteger(row[0]) && !!W[row[0]] && Number.isSafeInteger(row[1]) &&
        row[1]>0 && row[1]<=8640000000000000 && typeof row[2]==='string' &&
        row[2].length<=maxLength && row[2].trim()!=='' && !row[2].includes('\0')));
  }
  // Leave room for all review marks and favorites in the progress row.
  function fits(entries){
    return new TextEncoder().encode(JSON.stringify(entries)).length + 28*Object.keys(entries).length <= 240000;
  }
  function entry([id,[,created,text,source]]){
    const stamp = new Date(created);
    return '<li class="note-item" data-id="'+id+'"><div class="bar"><time datetime="'+stamp.toISOString()+'">'+
      esc(date.format(stamp))+'</time><div class="row"><button type="button" class="ic" data-note="expand" aria-label="展开笔记" aria-haspopup="dialog">'+expand+
      '</button><button type="button" class="ic" data-note="edit" aria-label="编辑笔记">'+pen+
      '</button><button type="button" class="ic" data-note="remove" aria-label="删除笔记" aria-haspopup="dialog">'+trash+'</button></div></div>'+
      (source?'<button type="button" class="comment-source" data-note="locate" title="定位到原文">'+annotations.excerpt(source)+'</button>':'')+
      '<div class="note-rich" dir="auto">'+noteFormat.render(text)+'</div></li>';
  }
  function render(i){
    const entries=ownNotes(i);
    return '<aside class="panel notes-panel" aria-label="留言" tabindex="-1" data-word="'+i+'">'+
      '<h2>'+I('chat')+'Comments<span class="note-word" lang="en-US">'+esc(W[i].w)+'</span><span class="pos">'+entries.length+'</span><button type="button" class="ic add-note" data-note="add" aria-label="写留言">+</button></h2>'+
      (entries.length?'':'<button type="button" data-note="add" class="comment-hint">选中原文，或点这里写留言</button>')+
      '<ol class="note-list">'+entries.map(entry).join('')+'</ol></aside>';
  }
  function shortcuts(){
    return '<div class="side-links">'+
      '<button type="button" data-note="compare">'+I('list')+'辨析</button>'+
      '<button type="button" data-note="write">'+I('chat')+'留言</button>'+
      '<button type="button" data-note="usage">'+I('book')+'用法</button></div>';
  }
  function restore(){
    // The modal is outside the card, so a sync refresh preserves focus and text.
    if(current && current.i!==state.at)closeEditor();
    annotations.rebuild();
  }
  function refresh(){
    document.querySelector('.notes-panel').outerHTML=render(state.at);
    restore();
  }
  function warn(text){
    if(current)current.dialog.querySelector('[role=alert]').textContent=text;
    else toast(text);
  }
  const styles={
    bold:['加粗','<b>B</b>','**','**','重点'],
    italic:['斜体','<i>I</i>','*','*','斜体'],
    heading:['小标题','H', '### ','','标题'],
    list:['列表',icon('M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1'),'- ','','要点'],
    quote:['引用',icon('M9 6H5a2 2 0 0 0-2 2v5h5q0 4-4 5m17-12h-4a2 2 0 0 0-2 2v5h5q0 4-4 5'),'> ','','引用'],
    table:['表格',icon('M3 4h18v16H3zM3 9h18M3 14h18M12 9v11'),'| 例句 | 中文 |\n| --- | --- |\n| ',' | 翻译 |','例句']
  };
  function format(style){
    const el=editor(), [,,start,end,example]=styles[style];
    const a=el.selectionStart,b=el.selectionEnd;
    const block=!end || style==='table';
    const prefix=(block && a && el.value[a-1]!=='\n'?'\n':'')+start;
    const suffix=end+(block && el.value[b] && el.value[b]!=='\n'?'\n':'');
    const value=el.value.slice(a,b)||example;
    const insert=prefix+value+suffix;
    if(el.value.length+insert.length-(b-a)>maxLength)return warn('这条留言已达到字数上限。');
    el.focus();
    if(!document.execCommand?.('insertText',false,insert)){
      el.setRangeText(insert,a,b,'end');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    }
    el.setSelectionRange(a+prefix.length,a+prefix.length+value.length);
  }
  function compose(source,id){
    if(current || !document.querySelector('.notes-panel'))return;
    if(playMode==='series')stop();
    const i=state.at, row=state.notes?.[id];
    const key=JSON.stringify([i,source]);
    const d=current={i,id,key,source,row,dialog:document.createElement('dialog')};
    const value=row?.[2]??drafts.get(key)??'';
    const dialog=d.dialog;
    dialog.className='comment-editor';
    dialog.setAttribute('aria-labelledby','comment-title');
    const mode=window.Study?.signedIn?'随账号同步':'仅存本机';
    dialog.innerHTML='<form id="note-form">'+
      '<div class="bar"><h2 id="comment-title">'+(id?pen:annotations.icon)+(id?'编辑留言':'添加留言')+'</h2>'+
      '<button type="button" data-note="close" class="ic" aria-label="关闭">'+I('n')+'</button></div>'+
      (source?'<div class="comment-source">'+annotations.excerpt(source)+'</div>':'')+
      '<div class="comment-tools" role="group" aria-label="文字格式">'+Object.entries(styles).map(([k,[label,svg]])=>
        '<button type="button" class="ic" data-format="'+k+'" title="'+label+'" aria-label="'+label+'">'+svg+'</button>').join('')+
      '<button class="ic" type="button" data-note="preview" aria-label="预览笔记" title="预览"'+(value.trim()?'':' hidden')+'>'+I('eye')+'</button></div>'+
      '<textarea id="note-editor" aria-label="写留言" placeholder="写下你的造句或疑问，也可以粘贴表格…" rows="5" '+
      'maxlength="'+maxLength+'" dir="auto" autofocus>'+esc(value)+'</textarea>'+
      '<div id="note-draft" class="note-rich" dir="auto" tabindex="0" aria-label="笔记预览" hidden></div>'+
      '<div role="alert"></div><div class="bar"><span class="note-mode">'+mode+'</span>'+
      '<button type="button" data-note="cancel">取消</button>'+
      '<button class="btn" type="submit" title="Ctrl / ⌘ + Enter"'+(value.trim()?'':' disabled')+'>'+I('k')+'保存</button></div></form>';
    dialog.oncancel=e=>{e.preventDefault();dismiss(false)};
    dialog.onclick=e=>{
      if(e.target===dialog)dismiss(false);
      const button=e.target.closest('[data-format]');
      if(button)format(button.dataset.format);
    };
    dialog.onkeydown=e=>{
      e.stopPropagation();
      if(e.isComposing || e.repeat)return;
      if(e.key==='Enter' && (e.ctrlKey || e.metaKey)){
        e.preventDefault();editor().form.requestSubmit();
      }else if(e.key==='Enter' && e.target.id==='note-draft'){
        e.preventDefault();preview(false);
      }else if(e.target===editor() && (e.ctrlKey || e.metaKey) && ['b','i'].includes(e.key.toLowerCase())){
        e.preventDefault();format(e.key.toLowerCase()==='b'?'bold':'italic');
      }
    };
    document.body.append(dialog);
    dialog.showModal();
    annotations.schedule();
  }
  function closeEditor(discard=false){
    const d=current;
    if(!d)return;
    const text=editor().value;
    if(!d.id){
      if(discard || !text.trim())drafts.delete(d.key);
      else drafts.set(d.key,text);
    }
    current=null;
    d.dialog.close();
    d.dialog.remove();
    annotations.schedule();
  }
  async function dismiss(discard){
    const d=current;
    if(!d)return;
    if(d.id && editor().value!==d.row[2] && !await confirmChange(false,'离开后，未保存的修改会丢失。'))return;
    if(current===d)closeEditor(discard);
  }
  function preview(show){
    const el=editor(), pane=document.querySelector('#note-draft');
    const button=el.form.querySelector('[data-note=preview]');
    for(const tool of el.form.querySelectorAll('[data-format]'))tool.disabled=show;
    pane.innerHTML=show?noteFormat.render(el.value):'';
    pane.hidden=!show;
    el.hidden=show;
    button.innerHTML=show?pen:I('eye');
    button.title=show?'继续编辑':'预览';
    button.setAttribute('aria-label',show?'编辑原文':'预览笔记');
    (show?pane:el).focus({preventScroll:true});
  }
  function commit(next){
    const previous=state.notes;
    state.notes=next;
    save();
    if(writable)return true;
    state.notes=previous;
    warn('笔记未保存，请检查浏览器存储空间。');
    return false;
  }
  function confirmChange(removing,preview){
    if(playMode==='series')stop();
    const dialog=document.createElement('dialog');
    dialog.className='note-confirm';
    dialog.setAttribute('role','alertdialog');
    dialog.setAttribute('aria-labelledby','note-question');
    dialog.setAttribute('aria-describedby','note-preview');
    dialog.innerHTML='<form method="dialog">'+
      '<span class="note-symbol">'+(removing?trash:pen)+'</span>'+
      '<h2 id="note-question">'+(removing?'删除这条笔记？':'放弃这次修改？')+'</h2>'+
      '<p id="note-preview" dir="auto"></p>'+
      '<div><button value="cancel" autofocus>'+(removing?'取消':'继续编辑')+'</button>'+
      '<button value="confirm">'+(removing?'删除':'放弃修改')+'</button></div></form>';
    dialog.querySelector('p').textContent=preview;
    // Keep lesson shortcuts inactive even if the browser moves focus to the body.
    function onKey(event){
      event.stopPropagation();
      if(event.key==='Tab' && !event.ctrlKey && !event.altKey && !event.metaKey){
        event.preventDefault();
        dialog.querySelector('button:not(:focus)').focus();
      }
    }
    dialog.onclick=event=>{if(event.target===dialog)dialog.close()};
    document.body.append(dialog);
    return new Promise(resolve=>{
      dialog.onclose=()=>{
        document.body.removeEventListener('keydown',onKey);
        dialog.remove();
        resolve(dialog.returnValue==='confirm');
      };
      dialog.showModal();
      document.body.addEventListener('keydown',onKey);
    });
  }
  document.addEventListener('focusin',event=>{
    if(event.target.id==='note-editor' && playMode==='series')stop();
  });
  document.addEventListener('paste',event=>{
    const el=event.target, data=event.clipboardData;
    if(el.id!=='note-editor' || !data)return;
    const plain=data.getData('text/plain');
    const text=noteFormat.fromClipboard(data.getData('text/html'),plain);
    if(!text)return;
    const {selectionStart:start,selectionEnd:end}=el;
    const remaining=maxLength-el.value.length+end-start;
    event.preventDefault();
    if(text.length>remaining){
      warn('每条笔记最多 '+maxLength+' 字，请分段粘贴。');
      return;
    }
    const full=start===0 && end===el.value.length;
    // Keep browser undo for a genuine paste. setRangeText also works offline.
    if(!document.execCommand?.('insertText',false,text)){
      el.setRangeText(text,start,end,'end');
      el.dispatchEvent(new Event('input',{bubbles:true}));
    }
    if(full && /<(?:table|strong|em|code|h4|ul|ol|blockquote)\b/.test(noteFormat.render(text)))preview(true);
  });
  document.addEventListener('input',event=>{
    const el=event.target;
    if(el.id!=='note-editor')return;
    warn('');
    el.form.querySelector('[data-note=preview]').hidden=!el.value.trim();
    el.form.querySelector('[type=submit]').disabled=!el.value.trim();
  });
  document.addEventListener('submit',event=>{
    if(event.target.id!=='note-form')return;
    event.preventDefault();
    const d=current, text=editor().value.trim();
    if(!text || !d || d.i!==state.at)return;
    // Keep both copies if another device made a change during the edit.
    const old=state.notes?.[d.id];
    const update=d.id && old && JSON.stringify(old)===JSON.stringify(d.row);
    const id=update?d.id:newId();
    const row=[d.i,update?old[1]:Date.now(),text];
    if(d.source)row.push(d.source);
    const next={...state.notes,[id]:row};
    if(!valid(next)){warn('留言含无效字符或超过 '+maxLength+' 字。');return}
    if(!fits(next)){warn('笔记空间不足，请先导出备份，再精简笔记。');return}
    if(!commit(next))return;
    closeEditor(true);
    refresh();
    annotations.saved(id);
    toast(d.id && !update?'原留言有变动，已另存为新留言。':'留言已保存');
  });
  document.addEventListener('click',async event=>{
    const b=event.target.closest('button[data-note]');
    if(!b)return;
    const action=b.dataset.note, i=state.at;
    if(action==='add'){compose();return}
    if(action==='preview'){preview(!editor().hidden);return}
    if(action==='cancel' || action==='close'){dismiss(action==='cancel');return}
    if(action==='write' || action==='compare' || action==='usage'){
      const dest=document.querySelector(action==='write'?'.notes-panel':action==='compare'?'.sense-compare,.contrast-card':'.sense-guide,.usage-guide');
      if(action==='compare' && dest)dest.dataset.fromY=window.scrollY;
      const fold=dest?.closest('.sense-older');if(fold)fold.open=true;
      dest?.scrollIntoView({block:'start'});
      if(action==='write')dest?.focus({preventScroll:true});
      return;
    }
    const id=b.closest('.note-item')?.dataset.id, row=state.notes?.[id];
    if(!row || row[0]!==i)return;
    if(action==='locate'){annotations.pointTo(id);return}
    if(action==='expand'){
      pop('笔记 · '+esc(W[i].w),'<div class="note-rich note-expanded" dir="auto">'+noteFormat.render(row[2])+'</div>');
      return;
    }
    if(action==='edit'){compose(row[3],id);return}
    if(action==='remove'){
      const accepted=await confirmChange(true,b.closest('.note-item').querySelector('.note-rich').innerText);
      if(!accepted){b.focus({preventScroll:true});return}
      if(state.at!==i || !document.querySelector('.notes-panel') || JSON.stringify(state.notes?.[id])!==JSON.stringify(row)){
        toast('笔记或学习位置已更新，请重新确认。');return;
      }
      const next={...state.notes};
      delete next[id];
      if(!commit(next))return;
      refresh();toast('笔记已删除');
    }
  });
  return {render,shortcuts,words,compose,restore,valid,fits};
})();
