// The wallpaper and the optics are part of the lesson, including in file:// mode.
(() => {
  // Chromium accepts SVG maps in backdrop-filter. Bend just the outer rim
  // inward, leaving type and icons in their own, undistorted foreground.
  // WebKit uses the translucent CSS highlights and native backdrop blur.
  function optics(sky) {
    if (!window.chrome || !CSS.supports('backdrop-filter','url(#lens)') ||
        matchMedia('(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)').matches) return;
    const ns = 'http://www.w3.org/2000/svg';
    const defs = sky.querySelector('defs');
    function lens(selector,name,radius,blur,strength) {
      const sample = document.querySelector(selector);
      if (!sample) return;
      const filter = document.createElementNS(ns,'filter');
      filter.id = 'lg-'+name;
      filter.setAttribute('color-interpolation-filters','sRGB');
      filter.setAttribute('x','0%');
      filter.setAttribute('y','0%');
      filter.setAttribute('width','100%');
      filter.setAttribute('height','100%');
      filter.innerHTML = '<feImage result="map" preserveAspectRatio="none" width="100%" height="100%"/>'+
        '<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="'+strength+'"/>';
      defs.append(filter);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      function draw() {
        const w = canvas.width = Math.ceil(sample.clientWidth/2);
        const h = canvas.height = Math.ceil(sample.clientHeight/2);
        if (!w || !h) return;
        const r = Math.min(radius/2,w/2,h/2), pixels = ctx.createImageData(w,h);
        for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
          const dx = x-w/2+.5, dy = y-h/2+.5;
          const vx = Math.max(0,Math.abs(dx)-w/2+r);
          const vy = Math.max(0,Math.abs(dy)-h/2+r);
          const d = Math.hypot(vx,vy);
          const edge = d ? Math.pow(Math.min(1,d/r),2)/d : 0;
          const i = 4*(y*w+x);
          pixels.data[i] = 128-126*Math.sign(dx)*vx*edge;
          pixels.data[i+1] = 128-126*Math.sign(dy)*vy*edge;
          pixels.data[i+3] = 255;
        }
        ctx.putImageData(pixels,0,0);
        filter.firstElementChild.setAttribute('href',canvas.toDataURL());
        document.documentElement.style.setProperty('--'+name+'-lens','blur('+blur+'px) saturate(145%) url(#lg-'+name+')');
      }
      new ResizeObserver(draw).observe(sample);
    }
    lens('header','header',23,18,33);
    lens('.course','course',32,17,50);
    lens('.tile','tile',18,10,26);
  }

  // Keep the lessons' selects as the source of truth. A top-layer listbox
  // also works inside the scrollable group and recording dialogs.
  function glassMenus() {
    if (!HTMLElement.prototype.showPopover || !document.querySelector('#modal')) return;
    const controls = 'select:is(#grange,#speed,#sentenceSpeed,#usage-speed,#chooseRef,[data-rate])';
    let active;

    function sync(select) {
      const button = select.previousElementSibling;
      const label = select.selectedOptions[0]?.label || '';
      if (button.textContent !== label) button.textContent = label;
      if (button.disabled !== select.disabled) button.disabled = select.disabled;
      if (select.disabled && active?.select === select) close();
    }

    function enhance(select) {
      if (select.parentElement.classList.contains('glass-pick')) return;
      const wrap = document.createElement('span'), button = document.createElement('button');
      wrap.className = 'glass-pick';
      wrap.dataset.kind = select.id || 'kk-rate';
      button.type = 'button';
      button.className = 'glass-trigger';
      button.setAttribute('role','combobox');
      button.setAttribute('aria-label',select.getAttribute('aria-label'));
      button.setAttribute('aria-expanded','false');
      if (select.title) button.title = select.title;
      if (select.id) {
        button.id = select.id+'-trigger';
        for (const label of Array.from(select.labels)) {
          if (label.htmlFor === select.id) label.htmlFor = button.id;
        }
      }
      select.before(wrap);
      wrap.append(button,select);
      select.tabIndex = -1;
      select.setAttribute('aria-hidden','true');
      sync(select);
      button.addEventListener('click',()=> active?.select === select ? close() : open(select,button));
    }

    function close() {
      if (!active) return;
      const {menu,button} = active;
      active = null;
      button.setAttribute('aria-expanded','false');
      button.removeAttribute('aria-activedescendant');
      button.removeAttribute('aria-controls');
      menu.remove();
    }

    function open(select,button) {
      close();
      button.focus({preventScroll:true});
      const menu = document.createElement('div'), items = document.createElement('div');
      const scroll = document.createElement('div');
      menu.id = 'glass-options';
      menu.className = 'glass-menu';
      menu.popover = 'manual';
      menu.dataset.kind = button.parentElement.dataset.kind;
      menu.setAttribute('role','listbox');
      menu.setAttribute('aria-label',button.getAttribute('aria-label'));
      items.className = 'glass-items';
      scroll.className = 'glass-scroll';
      scroll.append(items);
      menu.append(scroll);
      let group;
      const rows = Array.from(select.options, option => {
        if (option.parentElement.tagName === 'OPTGROUP' && group !== option.parentElement) {
          group = option.parentElement;
          const title = document.createElement('div');
          title.className = 'glass-group';
          title.textContent = group.label;
          items.append(title);
        }
        const row = document.createElement('div');
        row.id = 'glass-option-'+option.index;
        row.setAttribute('role','option');
        row.setAttribute('aria-selected',String(option.selected));
        row.textContent = option.label;
        row.addEventListener('pointermove',e=>{ if (e.pointerType === 'mouse') mark(option.index); });
        row.addEventListener('click',()=>choose(option.index));
        items.append(row);
        return row;
      });
      (select.closest('dialog') || document.body).append(menu);
      menu.showPopover();
      button.setAttribute('aria-controls',menu.id);
      button.setAttribute('aria-expanded','true');
      const r = button.getBoundingClientRect();
      const below = innerHeight-r.bottom-20, above = r.top-20;
      menu.style.width = Math.max(r.width,select.id==='grange' ? 196 : select.id==='chooseRef' ? 260 : 124)+'px';
      const up = menu.offsetHeight > below && above > below;
      menu.style.setProperty('--room',(up ? above : below)+'px');
      menu.style.left = Math.max(12,Math.min(r.left,innerWidth-menu.offsetWidth-12))+'px';
      menu.style.top = (up ? r.top-8-menu.offsetHeight : r.bottom+8)+'px';
      menu.style.transformOrigin = up ? 'bottom' : 'top';

      let index;
      function mark(i) {
        if (index === i) return;
        index = i;
        const row = rows[i];
        button.setAttribute('aria-activedescendant',row.id);
        items.style.setProperty('--pick-y',row.offsetTop+'px');
        items.style.setProperty('--pick-h',row.offsetHeight+'px');
      }
      function choose(i) {
        close();
        if (select.selectedIndex === i) return;
        select.selectedIndex = i;
        select.dispatchEvent(new Event('input',{bubbles:true}));
        select.dispatchEvent(new Event('change',{bubbles:true}));
        // Choosing a range rebuilds the entire dialog, including the button.
        if (!button.isConnected) queueMicrotask(()=>document.getElementById(button.id)?.focus({preventScroll:true}));
      }
      function keydown(key) {
        if (key === 'Escape') return close();
        if (key === ' ' || key === 'Enter') return choose(index);
        const step = Math.max(1,Math.floor(scroll.clientHeight/rows[index].offsetHeight)-1);
        const next = {Home:0,End:rows.length-1,ArrowDown:index+1,ArrowUp:index-1,PageUp:index-step,PageDown:index+step}[key];
        if (next === undefined) return;
        mark(Math.max(0,Math.min(next,rows.length-1)));
        const row = rows[index], top = row.offsetTop, end = top+row.offsetHeight+4;
        if (top < scroll.scrollTop) scroll.scrollTop = top;
        else if (end > scroll.scrollTop+scroll.clientHeight) scroll.scrollTop = end-scroll.clientHeight;
      }
      active = {select,button,menu,keydown,top:r.top};
      mark(select.selectedIndex);
      scroll.scrollTop = rows[index].offsetTop + (rows[index].offsetHeight-scroll.clientHeight)/2 + 2;
      items.addEventListener('mousedown',e=>e.preventDefault());
      menu.addEventListener('pointerleave',e=>{ if (e.pointerType === 'mouse') mark(select.selectedIndex); });
    }

    // Both courses redraw controls as the learner changes cards. The two
    // sentence-rate controls can also change each other programmatically.
    document.querySelectorAll(controls).forEach(enhance);
    new MutationObserver(records=>{
      if (active && !active.select.isConnected) close();
      for (const record of records) {
        if (record.type === 'attributes' && record.target.matches(controls)) sync(record.target);
        for (const el of record.addedNodes) {
          if (el.nodeType !== 1 || !el.isConnected) continue;
          if (el.matches(controls)) enhance(el);
          else el.querySelectorAll(controls).forEach(enhance);
        }
      }
    }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    const refresh = ()=>document.querySelectorAll('.glass-pick > select').forEach(sync);
    document.addEventListener('change',e=>{ if (e.target.matches(controls)) queueMicrotask(refresh); });
    document.addEventListener('click',e=>{
      if (e.target.closest('[data-x=slower],[data-x=faster],[data-x=preset]')) queueMicrotask(refresh);
    });
    document.addEventListener('keydown',e=>{
      const button = e.target.closest?.('.glass-trigger');
      if (!active && !button) return;
      if (e.metaKey || e.ctrlKey || e.isComposing) return;
      if (!active && (e.key === 'Escape' || e.key === 'Tab')) return;
      e.stopPropagation();
      if (e.key === 'Tab') return close();
      if (!active && ![' ','Enter','ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
      e.preventDefault();
      if (active) active.keydown(e.key);
      else {
        open(button.nextElementSibling,button);
        if (e.key === 'Home' || e.key === 'End') active.keydown(e.key);
      }
    },true);
    const outside = e=>{
      if (active && !active.menu.contains(e.target) && !active.button.contains(e.target)) close();
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside,true);
    document.addEventListener('scroll',e=>{
      if (active && !active.menu.contains(e.target) &&
          Math.abs(active.button.getBoundingClientRect().top-active.top)>1) close();
    },true);
    window.addEventListener('resize',close);
    window.addEventListener('blur',close);
  }

  function mount() {
    glassMenus();
    const sky = document.createElement('div');
    sky.className = 'liquid-sky';
    sky.setAttribute('aria-hidden','true');
    sky.innerHTML = `
      <svg viewBox="0 0 1600 1080" preserveAspectRatio="xMidYMid slice" width="100%" height="100%">
        <defs>
          <linearGradient id="lg-ribbon" x1="0" x2=".92" y1=".1" y2=".84">
            <stop stop-color="#fff" stop-opacity=".85"/><stop offset=".18" stop-color="#39bfff" stop-opacity=".58"/>
            <stop offset=".45" stop-color="#3653ee" stop-opacity=".52"/><stop offset=".66" stop-color="#7664ed" stop-opacity=".16"/>
            <stop offset=".88" stop-color="#ff94d3" stop-opacity=".56"/><stop offset="1" stop-color="#ffe9ad" stop-opacity=".45"/>
          </linearGradient>
          <linearGradient id="lg-edge" x1="0" x2="1" y1=".12" y2=".7">
            <stop stop-color="#9275fe"/><stop offset=".19" stop-color="white"/>
            <stop offset=".45" stop-color="#89eaff"/><stop offset=".73" stop-color="#7c8bfb"/>
            <stop offset=".93" stop-color="#fff"/><stop offset="1" stop-color="#ffbbe9"/>
          </linearGradient>
          <radialGradient id="lg-shell" cx=".49" cy=".45" r=".57">
            <stop stop-color="#fff" stop-opacity="0"/><stop offset=".66" stop-color="#ceffff" stop-opacity=".15"/>
            <stop offset=".88" stop-color="#77baff" stop-opacity=".45"/><stop offset=".96" stop-color="#fff" stop-opacity=".74"/>
            <stop offset="1" stop-color="#4395fb" stop-opacity=".7"/>
          </radialGradient>
          <linearGradient id="lg-sea" x1=".42" x2=".62" y1="0" y2=".9">
            <stop stop-color="#fff"/><stop offset=".13" stop-color="#80e2f5" stop-opacity=".75"/>
            <stop offset=".6" stop-color="#55b5fd" stop-opacity=".4"/><stop offset=".98" stop-color="#b2ecf6" stop-opacity=".04"/>
          </linearGradient>
          <linearGradient id="lg-blush" x2=".55" y2=".83">
            <stop stop-color="#ffffff" stop-opacity=".3"/><stop offset=".46" stop-color="#ffffff" stop-opacity=".55"/>
            <stop offset=".76" stop-color="#d0a6ff" stop-opacity=".58"/><stop offset=".92" stop-color="#febfe3" stop-opacity=".78"/>
            <stop offset="1" stop-color="#fffbec" stop-opacity=".62"/>
          </linearGradient>
        </defs>
        <ellipse cx="1450" cy="170" rx="480" ry="420" fill="url(#lg-blush)" stroke="url(#lg-edge)" stroke-width="2"/>
        <path d="M-130 48C292-230 342 554 778 470S1130 40 1702 81L1702 -120H-130Z" fill="url(#lg-shell)" />
        <path d="M-50 857C434 457 374-136 762-111S1104 391 1630 403V-150H-50Z" fill="#ffffff" opacity=".23"/>
        <path d="M-80 959C318 489 460-119 822-79S1175 395 1690 375" fill="none" stroke="url(#lg-edge)" stroke-width="2"/>
        <path d="M-122 185C229 279 17 849 581 694S1101 88 1684 151V1122H-122Z" fill="url(#lg-ribbon)" opacity=".75"/>
        <path d="M-122 185C229 279 17 849 581 694S1101 88 1684 151" fill="none" stroke="url(#lg-edge)" stroke-width="4"/>
        <path d="M-109 208C235 292 21 868 593 702S1101 88 1684 151" fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="1.5"/>
        <path d="M-145 744Q228 353 666 731T1730 735V1290H-145Z" fill="url(#lg-sea)" stroke="url(#lg-edge)" stroke-width="2"/>
        <ellipse cx="258" cy="1008" rx="522" ry="401" fill="url(#lg-shell)" stroke="#fff" stroke-opacity=".64" stroke-width="2"/>
        <path d="M599 1160C821 1077 811 808 1170 810S1508 541 1671 525V1229Z" fill="url(#lg-blush)" stroke="url(#lg-edge)" stroke-width="3"/>
      </svg>`;
    document.body.prepend(sky);
    optics(sky);

    // Keep the lens behind the text. A single moving element provides the
    // segmented control's highlight, even when the lesson rebuilds its tabs.
    const nav = document.querySelector('header nav');
    if (nav) {
      let hovered;
      function position() {
        if (hovered?.parentElement !== nav) hovered = null;
        const tab = hovered || nav.querySelector('button:focus-visible') ||
          nav.querySelector('[aria-current="page"],[aria-current="true"]');
        if (!tab) return;
        const frame = nav.getBoundingClientRect(), r = tab.getBoundingClientRect();
        const extra = Math.min(9, Math.max(0, (parseFloat(getComputedStyle(nav).gap) || 0)/2-2));
        nav.style.setProperty('--tab-x', (r.x - frame.x - extra)+'px');
        nav.style.setProperty('--tab-w', (r.width + extra*2)+'px');
        nav.classList.add('liquid-tabs');
      }
      function reset() {
        hovered = null;
        position();
      }
      nav.addEventListener('pointerover',e=>{
        const button = e.target.closest('button');
        if (!button || e.pointerType === 'touch' || button === hovered) return;
        hovered = button;
        position();
      });
      nav.addEventListener('pointerleave',reset);
      nav.addEventListener('pointercancel',reset);
      nav.addEventListener('focusin',position);
      nav.addEventListener('focusout',position);
      window.addEventListener('blur',reset);
      new MutationObserver(position).observe(nav, {childList:true,subtree:true,attributes:true,attributeFilter:['aria-current']});
      new ResizeObserver(position).observe(nav);
      position();
    }

    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const touch = matchMedia('(hover: none)');
    let frame, surface;
    function leave() {
      if (!surface) return;
      surface.style.removeProperty('--glint-x');
      surface.style.removeProperty('--glint-y');
      surface = null;
    }
    function shine(e) {
      if (motion.matches || e.pointerType === 'touch' && e.type==='pointermove') return;
      const next = e.target.closest('.wordcard .hero,.stage,.course,.tile,.panel,.return-strip,dialog');
      if (surface !== next) leave();
      if (!next) return;
      surface = next;
      const r = surface.getBoundingClientRect();
      surface.style.setProperty('--glint-x', Math.round(e.clientX-r.left)+'px');
      surface.style.setProperty('--glint-y', Math.round(e.clientY-r.top)+'px');
    }
    document.addEventListener('pointermove', e => {
      if (touch.matches || frame) return;
      frame = requestAnimationFrame(() => { frame = 0; shine(e); });
    },{passive:true});
    document.addEventListener('pointerdown',shine,{passive:true});
    document.addEventListener('pointerup',e=>{if(e.pointerType==='touch')leave()},{passive:true});
    document.addEventListener('pointercancel',leave);
    document.documentElement.addEventListener('pointerleave',leave);
    window.addEventListener('blur',leave);
    motion.addEventListener('change',leave);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
