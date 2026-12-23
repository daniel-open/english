// Update the button in place so adding a favorite preserves notes, examples and scroll position.
function toggleFavorite(i,button){
  const origin=button.getBoundingClientRect();
  const previous=state.star,added=!marked(i);
  state.star=added?[...previous,i]:previous.filter(n=>n!==i);
  save();
  if(!writable){state.star=previous;return}
  if(view==='study'||review){
    button.classList.toggle('starred',added);
    button.title=added?'取消收藏':'收藏';
    button.setAttribute('aria-label',button.title);
    const row=document.querySelector('.wbtn[data-v="'+i+'"]');
    if(added)row?.insertAdjacentHTML('beforeend',I('star'));
    else row?.querySelector('svg')?.remove();
  }else{
    if(pageAt*20>=visible().length)pageAt=0;
    library();
  }
  favoriteFlight.cancel();
  if(added)favoriteFlight.start(origin);
  toast(added?'已收藏 '+W[i].w:'已取消收藏');
}

// One small transparent canvas follows the arc between the two controls.
// All coordinates are viewport pixels, so no layout or scroll changes are needed.
const favoriteFlight=(()=>{
  let cancel=()=>{};
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=x=>Math.max(0,Math.min(1,x));
  const center=rect=>[rect.left+rect.width/2,rect.top+rect.height/2];
  const tau=Math.PI*2;
  function start(origin){
    const tab=document.querySelector('#tabs [data-x=words]');
    if(!tab || reduced.matches)return;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    if(!ctx)return;
    // On a scrolled phone the nav can be entirely above the viewport.
    // Briefly show its destination at the same horizontal position.
    let target=tab;
    const rect=tab.getBoundingClientRect();
    if(rect.top+rect.height/2<12){
      target=document.createElement('span');
      target.className='favorite-destination';
      target.setAttribute('aria-hidden','true');
      target.style.left=Math.max(8,Math.min(innerWidth-88,rect.left))+'px';
      target.innerHTML=I('words')+'词表';
      document.body.append(target);
    }
    const icon=target.querySelector('svg')?.getBoundingClientRect();
    const [x0,y0]=center(origin),[x1,y1]=center(icon?.width?icon:target.getBoundingClientRect());
    const dx=x1-x0,dy=y1-y0,distance=Math.hypot(dx,dy);
    // A close target (portrait phone) needs a sideways arc. A long flight
    // rises above the card and levels off as it reaches the navigation bar.
    const short=Math.abs(dx)<120;
    const cx=short?Math.max(18,x0-Math.min(134,78+distance*.21)):x0+dx*.27;
    const cy=short?(y0+y1)/2:Math.max(6,y1-dy*.04-36);
    function point(t){
      const a=1-t;
      return [a*a*x0+2*a*t*cx+t*t*x1,a*a*y0+2*a*t*cy+t*t*y1];
    }
    const left=Math.max(0,Math.floor(Math.min(x0,x1,cx)-66));
    const top=Math.max(0,Math.floor(Math.min(y0,y1,cy)-66));
    const width=Math.ceil(Math.min(innerWidth,Math.max(x0,x1,cx)+66)-left);
    const height=Math.ceil(Math.min(innerHeight,Math.max(y0,y1,cy)+66)-top);
    const dpr=Math.min(devicePixelRatio,2);
    canvas.className='favorite-flight';
    canvas.setAttribute('aria-hidden','true');
    canvas.style.cssText='position:fixed;pointer-events:none;z-index:20;left:'+left+'px;top:'+top+
      'px;width:'+width+'px;height:'+height+'px';
    canvas.width=width*dpr;canvas.height=height*dpr;
    ctx.scale(dpr,dpr);ctx.translate(-left,-top);
    document.body.append(canvas);

    function glow(x,y,r,alpha){
      const g=ctx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,'#fffada');g.addColorStop(.35,'#ffd965ad');g.addColorStop(1,'#ffb13a00');
      ctx.globalAlpha=alpha;ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    function sparkle(x,y,r,alpha){
      ctx.globalAlpha=alpha;ctx.fillStyle='#fffbda';
      ctx.beginPath();ctx.moveTo(x,y-r);
      ctx.quadraticCurveTo(x,y,x+r*.82,y);ctx.quadraticCurveTo(x,y,x,y+r);
      ctx.quadraticCurveTo(x,y,x-r*.82,y);ctx.quadraticCurveTo(x,y,x,y-r);ctx.fill();
    }
    function burst(x,y,t){
      if(t<0 || t>=1)return;
      glow(x,y,48,1-t);
      ctx.globalAlpha=(1-t)*.94;
      ctx.strokeStyle='#ffce5a';ctx.lineWidth=2.6*(1-t);
      ctx.beginPath();ctx.arc(x,y,10+28*(1-(1-t)**3),0,tau);ctx.stroke();
      for(let j=0;j<8;j++){
        const a=tau*j/8+.17,r=15+Math.sqrt(t)*(j%2?34:24);
        const u=x+r*Math.cos(a),v=y+r*Math.sin(a);
        glow(u,v,8,1-t);
        sparkle(u,v,(j%2?5:9)*Math.sin(Math.PI*t),1-t*t);
      }
    }
    function star(x,y,r,turn,opacity){
      glow(x,y,2.1*r,opacity);
      ctx.save();ctx.translate(x,y);ctx.rotate(turn);ctx.globalAlpha=opacity;
      const g=ctx.createLinearGradient(0,-r,0,r);
      g.addColorStop(0,'#fff8b6');g.addColorStop(.45,'#ffda57');g.addColorStop(1,'#ff9428');
      ctx.beginPath();
      for(let j=0;j<10;j++){
        const a=tau*j/10,d=j%2?r*.54:r;
        ctx.lineTo(Math.sin(a)*d,-Math.cos(a)*d);
      }
      ctx.closePath();ctx.lineJoin='round';
      ctx.lineWidth=3.1;ctx.strokeStyle='#e37e13';ctx.stroke();
      ctx.fillStyle=g;ctx.fill();
      ctx.lineWidth=1.5;ctx.strokeStyle='#fff9d8';ctx.stroke();
      sparkle(-.22*r,-.23*r,.42*r,opacity);
      ctx.restore();
    }
    function trail(t,fade){
      // Three tapered strokes with small highlights drifting away from the core.
      const length=Math.min(t,Math.min(.52,146/Math.max(140,distance)));
      if(length<.01)return;
      ctx.lineCap='round';
      for(const [color,w] of [['#ffa33655',15],['#ffcc52',7],['#fffbd9',3]]){
        ctx.strokeStyle=color;
        let [x,y]=point(t-length);
        for(let j=1;j<=32;j++){
          const f=j/32,[u,v]=point(t-length*(1-f));
          ctx.globalAlpha=fade*f;ctx.lineWidth=w*f;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
          x=u;y=v;
        }
      }
      for(let j=0;j<26;j++){
        const age=(t-j/26)/.56;
        if(age<=0 || age>=1)continue;
        const [x,y]=point(j/26),s=Math.sin(age*Math.PI),a=j*2.4;
        const u=x+Math.sin(a)*age*23,v=y+Math.cos(a)*age*35+age*7;
        glow(u,v,7,s*fade);sparkle(u,v,s*(j%3?3:6),fade);
      }
    }
    const launch=185,travel=520+Math.min(290,distance*.53),landing=launch+travel;
    let frame,begin,arrival;
    cancel=()=>{
      cancelAnimationFrame(frame);canvas.remove();arrival?.cancel();cancel=()=>{};
      if(target!==tab)target.remove();
    };
    function paint(now){
      begin??=now;
      const ms=now-begin,phase=clamp((ms-launch)/travel);
      const t=phase*phase*(3-2*phase),end=clamp((ms-landing)/320);
      if(reduced.matches || end===1 || !tab.isConnected){cancel();return}
      ctx.clearRect(left,top,width,height);
      burst(x0,y0,ms/360);
      const [x,y]=point(t);
      trail(t,1-clamp(end*2.1));
      const flash=Math.sin(Math.PI*clamp(ms/launch));
      const size=12+7*flash+4*Math.sin(phase*Math.PI);
      star(x,y,size*(1-clamp(end*2.3)),t*tau*.4,1-clamp(end*2.3));
      if(ms>=landing){
        burst(x1,y1,end);
        if(!arrival)arrival=target.animate([
          {scale:1},{scale:1.13,color:'#a35b05',filter:'drop-shadow(0 1px 5px #ffae32)',offset:.35},{scale:1}
        ],{duration:310,easing:'ease-out'});
      }
      frame=requestAnimationFrame(paint);
    }
    frame=requestAnimationFrame(paint);
  }
  window.addEventListener('pagehide',()=>cancel());
  window.addEventListener('resize',()=>cancel());
  return {start,cancel:()=>cancel()};
})();
