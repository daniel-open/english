// Only the study card has these controls. Quiz answers use a separate path.
const ratingControls=(()=>{
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const paths={
    n:['M5.5 5.5l13 13','M18.5 5.5l-13 13'],
    m:['M5.9 7.3a6.1 5.4 0 1 1 9.3 4.6Q12 13.6 12 16','M12 20.5h.01'],
    k:['M3.5 12.5l5.5 5.4 11.5-12']
  };
  function buttons(){
    return ['n','m','k'].map(x=>{
      const strokes=paths[x].map(d=>'<path pathLength="1" d="'+d+'"/>').join('');
      return '<button class="'+x+'" '+attr('rate',x)+'><span class="rating-face">'+
        '<svg class="s" viewBox="0 0 24 24" aria-hidden="true">'+strokes+'</svg>'+label[x]+'</span></button>';
    }).join('');
  }
  function mount(){
    const row=document.querySelector('.wordcard .status');
    function clear(){
      row.removeAttribute('data-hover');
      row.removeAttribute('data-glide');
    }
    function follow(e){
      if(e.pointerType==='touch'||row.hasAttribute('aria-busy'))return;
      // Keep the same lens over the gap, then glide it to the nearest button.
      const bounds=row.getBoundingClientRect();
      const slot=Math.min(2,Math.max(0,Math.floor(3*(e.clientX-bounds.left)/bounds.width)));
      const button=row.children[slot],rect=button.getBoundingClientRect();
      row.style.setProperty('--spot-x',(e.clientX-rect.left)+'px');
      row.style.setProperty('--spot-y',(e.clientY-rect.top)+'px');
      if(row.dataset.hover===button.dataset.v)return;
      if(row.dataset.hover)row.setAttribute('data-glide','');
      row.style.setProperty('--slot',slot);
      row.dataset.hover=button.dataset.v;
    }
    row.addEventListener('pointerenter',follow);
    row.addEventListener('pointermove',follow);
    row.addEventListener('pointerleave',clear);
    row.addEventListener('pointercancel',clear);
  }
  function busy(){
    return !!document.querySelector('.wordcard .status[aria-busy]');
  }
  function play(value,advance){
    const row=document.querySelector('.wordcard .status');
    const button=row?.querySelector('[data-v="'+value+'"]');
    if(!button||reduced.matches||document.hidden){advance();return}
    row.removeAttribute('data-hover');
    row.removeAttribute('data-glide');
    row.setAttribute('aria-busy','true');
    // Clip a white copy with the liquid so the label stays legible on both sides.
    const fill=button.firstElementChild.cloneNode(true);
    fill.classList.add('rating-fill');
    fill.setAttribute('aria-hidden','true');
    button.append(fill);
    button.classList.add('rating-picked');
    function finish(){
      clearTimeout(safety);
      fill.removeEventListener('animationend',onEnd);
      // A manual word change, undo or tab switch retires this card.
      if(!row.isConnected)return;
      const dialog=document.querySelector('dialog[open]');
      if(dialog){dialog.addEventListener('close',finish,{once:true});return}
      advance();
    }
    function onEnd(e){if(e.target===fill)finish()}
    fill.addEventListener('animationend',onEnd);
    const safety=setTimeout(finish,760);
  }
  return {buttons,mount,busy,play};
})();
