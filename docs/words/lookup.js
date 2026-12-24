// Search the course in place. The library's filters, query and review queue
// stay separate, even when the learner looks up another word during review.
const quickLookup = (() => {
  function focus() {
    const field = document.getElementById('quick-search');
    if (!field) return false;
    field.scrollIntoView({block:'nearest', behavior:'instant'});
    field.focus({preventScroll:true});
    field.select();
    return true;
  }

  function highlight(text, term) {
    const at = text.toLowerCase().indexOf(term);
    if (at < 0) return esc(text);
    return esc(text.slice(0,at)) + '<mark>' + esc(text.slice(at,at+term.length)) +
      '</mark>' + esc(text.slice(at+term.length));
  }

  function option(i, term, pos, total) {
    const word = W[i], target = lookupForm(i,term);
    const sense = (target && meanings[word.w][target.part]) || senseUI.match(i,term);
    const form = target && sense && forms[sense[5]]?.[target.slot];
    const inflected = word.f?.includes(term) && term !== word.w.toLowerCase();
    const title = inflected ? '<mark>'+esc(term)+'</mark> <small>→ '+esc(word.w)+'</small>' : highlight(word.w,term);
    return '<div role="option" aria-selected="false" id="lookup-'+pos+'" data-pos="'+pos+
      '" aria-posinset="'+(pos+1)+'" aria-setsize="'+total+'">'+
      '<span class="lookup-word" lang="en-US"><b>'+title+'</b><small>['+
      esc(form?.[1] || sense?.[3] || word.k)+']</small></span>'+
      '<span class="lookup-meaning"><small>'+esc(sense?.[0] || word.p)+'</small>'+
      highlight(sense?.[1] || word.z,term)+'</span>'+I('next')+'</div>';
  }

  // On phones the software keyboard can cover the bottom half of the viewport.
  function fitMenu() {
    const menu = document.querySelector('.lookup-menu:not([hidden])');
    if (!menu) return;
    const screen = window.visualViewport;
    const bottom = screen ? screen.height + screen.offsetTop : innerHeight;
    const available = bottom - menu.getBoundingClientRect().top - 58;
    menu.style.setProperty('--lookup-room', Math.max(100, available)+'px');
  }
  window.visualViewport?.addEventListener('resize', fitMenu);

  function mount(previous) {
    const box = document.createElement('div');
    box.className = 'quick-lookup';
    box.innerHTML = '<div class="lookup-field">'+I('search')+
      '<input id="quick-search" type="search" role="combobox" aria-label="搜索词库" '+
      'aria-autocomplete="list" aria-expanded="false" aria-controls="lookup-list" '+
      'placeholder="搜索单词、词形、中文或 KK 音标" autocomplete="off" '+
      'autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search">'+
      '<kbd aria-hidden="true">/</kbd><button type="button" aria-label="清空搜索" hidden>'+I('n')+'</button></div>'+
      '<div class="lookup-menu" hidden><div id="lookup-list" role="listbox" aria-label="匹配的词条"></div>'+
      '<div class="lookup-count" role="status"></div></div>';
    root.querySelector('.headline').append(box);
    const field = box.querySelector('input'), clear = box.querySelector('button');
    const menu = box.querySelector('.lookup-menu'), list = box.querySelector('[role=listbox]');
    const count = box.querySelector('[role=status]');
    let hits = [], term = '', selected = -1;

    function dismiss() {
      menu.hidden = true;
      field.setAttribute('aria-expanded','false');
      field.removeAttribute('aria-activedescendant');
    }

    // Load long lists in small batches so even one letter gives instant feedback.
    function appendBatch() {
      const start = list.childElementCount;
      list.insertAdjacentHTML('beforeend',hits.slice(start,start+24)
        .map((i,n)=>option(i,term,start+n,hits.length)).join(''));
    }

    function select(pos, reveal=false) {
      if (pos < 0 || pos >= hits.length) return;
      if (pos >= list.childElementCount) appendBatch();
      list.children[selected]?.setAttribute('aria-selected','false');
      selected = pos;
      const row = list.children[pos];
      row.setAttribute('aria-selected','true');
      field.setAttribute('aria-activedescendant',row.id);
      if (reveal) {
        const top = row.offsetTop, end = top + row.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (end > list.scrollTop + list.clientHeight) list.scrollTop = end - list.clientHeight;
      }
    }

    function update() {
      clear.hidden = !field.value;
      term = field.value.trim().toLowerCase();
      dismiss();
      if (!term) return;
      hits = matches(index,term);
      selected = -1;
      list.replaceChildren();
      appendBatch();
      count.textContent = hits.length ? '找到 '+hits.length+' 个词条' : '未找到匹配的词，试试其他拼写或中文释义';
      menu.hidden = false;
      fitMenu();
      list.scrollTop = 0;
      field.setAttribute('aria-expanded','true');
      select(0);
    }

    function choose(pos) {
      if (menu.hidden || hits[pos] === undefined) return;
      const i = hits[pos], search = term;
      field.value = '';
      clear.hidden = true;
      dismiss();
      field.blur();
      openComparison(i, -1, search);
    }

    field.addEventListener('focus',update);
    field.addEventListener('input',update);
    box.querySelector('.lookup-field').onclick = () => field.focus();
    box.addEventListener('focusout',e=>{ if (!box.contains(e.relatedTarget)) dismiss(); });
    box.addEventListener('mousedown',e=>{
      if (e.target.closest('[role=option],button')) e.preventDefault();
    });
    clear.onclick = () => { field.value = ''; update(); field.focus(); };
    list.onscroll = () => {
      if (list.childElementCount < hits.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 120) appendBatch();
    };
    list.onpointermove = e => {
      const row = e.target.closest('[role=option]');
      if (row && e.pointerType === 'mouse' && +row.dataset.pos !== selected) select(+row.dataset.pos);
    };
    list.onclick = e => {
      const row = e.target.closest('[role=option]');
      if (row) choose(+row.dataset.pos);
    };
    box.onkeydown = e => {
      e.stopPropagation();
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
        e.target.blur();
      } else if (e.target === field && !menu.hidden) {
        if (e.key === 'Enter') { e.preventDefault(); choose(selected); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          select(selected + (e.key === 'ArrowDown' ? 1 : -1),true);
        }
      }
    };
    // A sync update or group playback can redraw the card mid-query.
    if (previous?.id === 'quick-search') {
      field.value = previous.value;
      field.focus({preventScroll:true});
      field.setSelectionRange(previous.selectionStart,previous.selectionEnd);
    }
  }
  return {mount, focus};
})();
