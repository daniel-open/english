// Pass a local server's /words/ URL, the standalone file, or the Pages URL.
// A disposable, logged-out context exercises actual audio and comment anchors.
const {chromium,webkit}=require('playwright');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const {compose}=require('./comment-helper.cjs');
const input=process.argv[2]||'http://127.0.0.1:8365/words/';
const url=/^https?:/.test(input)?input:pathToFileURL(input).href;

async function check(p){
  const errors=[];
  p.on('pageerror',err=>errors.push(String(err).slice(0,200)));
  if(url.startsWith('file:'))await p.route(/^https?:/,r=>r.abort());
  p.setDefaultTimeout(12000);
  await p.goto(url,{timeout:150000});
  await p.waitForSelector('.multi-card');
  const metrics=await p.evaluate(()=>{
    let count=0,used=0;
    const ids=new Set();
    if(E.length!==soundMap.length||E.length!==scenes.length||senseData.rows.length!==W.length)throw Error('catalog');
    for(let i=0;i<W.length;i++){
      const rows=senseData.rows[i];
      if(!rows.length)throw Error(W[i].w);
      for(const row of rows){
        count++;
        if(!row[0]||!row[1])throw Error(W[i].w);
        for(const n of [row[2],...row[9]]){
          const [en,zh,a]=E[n]||[];
          if(!en||!zh||!Number.isInteger(a)||!soundMap[n]||!scenes[n]||
            !(B[a]||senseData.packs[Math.floor((a-B.length)/senseData.block)]))throw Error(W[i].w+' #'+n);
          if(a>=B.length)ids.add(a);
          used++;
        }
      }
    }
    return {words:W.length,count,used,newClips:ids.size};
  });
  assert.equal(metrics.words,4354);
  console.log(metrics);
  const old=await p.evaluate(()=>{
    const id='note'+'a'.repeat(20);
    const lesson={v:1,at:770,h:{770:{s:'k',d:20000,due:20005,lv:3}},star:[770,5],goal:20,speed:1,
      sentenceSpeed:.65,repeat:1,hidden:false,cover:'',guides:true,notes:{
        [id]:[770,1735000000000,'旧的原文评论',['en:205:0',0,E[205][0],0,-1]],
        ['note'+'b'.repeat(20)]:[770,1735000000001,'旧的纯文字留言']
      }};
    if(W[770].w!=='situation'||!valid(lesson))throw Error('legacy state');
    state=loadProgress(lesson);bookmark=770;save();study();
    return lesson;
  });
  await p.reload({timeout:150000});
  await p.waitForSelector('.note-item');
  assert.deepEqual(await p.evaluate(()=>JSON.parse(snapshot())),old);
  const click=async(type,val)=>p.click('[data-sense='+type+']'+(val===undefined?'':'[data-value="'+val+'"]'));
  const picked=()=>p.locator('.sense-option[aria-pressed=true] .sense-title').textContent();
  const go=word=>p.evaluate(w=>openWord(W.findIndex(x=>x.w===w)),word);
  const audible=async selector=>{
    await p.evaluate(()=>stop());
    await p.click(selector);
    await p.waitForFunction(()=>!player.paused&&player.currentTime>0&&player.playbackRate===.65);
    const clip=await p.evaluate(()=>clipNow);
    await p.evaluate(()=>stop());
    return clip;
  };
  await click('pick',2);
  assert.match(await picked(),/突发/);
  await click('mode','dict');
  assert.equal(await p.locator('.dictionary-entry').count(),5);
  assert.equal(await p.locator('.dictionary-entry[aria-current=true]').getAttribute('data-index'),'2');
  await click('all');
  assert.equal(await p.locator('.dictionary-more:visible').count(),5);
  await click('all');
  await compose(p,'.dictionary-entry[data-index="4"] .quote strong > [data-mask]','governess');
  await p.fill('#note-editor','**新义项** 的留言');
  await p.click('#note-form [type=submit]');
  await p.waitForSelector('.note-item strong');
  await click('mode','learn');
  await p.locator('.note-item').filter({hasText:'新义项'}).locator('[data-note=locate]').click();
  assert.match(await picked(),/职位/);
  await p.locator('.note-item').filter({hasText:'旧的原文评论'}).locator('[data-note=locate]').click();
  assert.ok(await p.locator('[data-sentence="205"] .quote').first().isVisible());
  assert.deepEqual(await p.evaluate(()=>state.h),old.h);
  for(const [id,value] of Object.entries(old.notes))assert.deepEqual(await p.evaluate(id=>state.notes[id],id),value);
  await p.fill('#quick-search','突发状况');
  await p.locator('.lookup-menu [role=option]').filter({hasText:'situation'}).first().click();
  assert.match(await picked(),/突发/);
  await p.click('.comparison-back');
  assert.match(await picked(),/情况/);
  await click('flow');
  await p.click('[data-x=rate][data-v=m]');
  await p.waitForFunction(()=>state.senses?.[770]==='m'&&senseUI.capture().focus===1);
  await p.waitForFunction(()=>!ratingControls.busy());
  await p.evaluate(()=>undo());
  assert.deepEqual(await p.evaluate(()=>state.h),old.h);
  assert.equal(await p.evaluate(()=>state.senses?.[770]),undefined);
  await click('flow');
  await click('pick',0);
  await p.click('[data-x=rate][data-v=k]');
  await p.waitForFunction(()=>state.senses?.[770]==='k' && !ratingControls.busy());
  assert.match(await picked(),/情况/);
  await p.evaluate(()=>undo());
  await click('flow');
  await p.keyboard.press('ArrowRight');assert.match(await picked(),/处境/);
  await p.keyboard.press('ArrowLeft');assert.match(await picked(),/情况/);
  await go('take');await p.keyboard.press('m');
  assert.ok(await p.locator('.dictionary-entry').count()>=18);
  const group=p.locator('.sense-tabs button').nth(1);
  await group.click();
  const length=await p.locator('.dictionary-entry').count();
  assert.ok(length>0&&length<18);
  await p.locator('.sense-tabs button').first().click();
  await p.locator('[data-sense=practice]').nth(15).click();
  assert.equal(await p.evaluate(()=>senseUI.capture().focus),15);
  for(const [word,sound] of [['lead','lɛd'],['bass','bæs'],['row','raʊ'],['tear','tɛr'],['entrance','ɪnˈtræns']]){
    await go(word);
    await click('mode','dict');
    const n=await p.evaluate(k=>senseData.rows[state.at].findIndex(x=>x[10]?.[0]===k),sound);
    assert.ok(n>=0,'missing sound for '+word);
    await click('practice',n);
    assert.equal(await p.locator('.hero .banner strong').textContent(),'['+sound+']');
    const desired=await p.evaluate(j=>senseData.rows[state.at][j][10][1],n);
    await p.evaluate(()=>stop());
    await p.click('.hero .mainPlay');
    await p.waitForFunction(a=>clipNow===a&&!player.paused&&player.currentTime>0&&player.playbackRate===1,desired);
    await p.evaluate(()=>stop());
    await audible('.content > .eg .read-line');
  }
  await go('apple');
  await p.evaluate(()=>{
    for(const [i,word] of W.entries()){
      const n=senseData.rows[i].findIndex(x=>x[2]>=senseData.first&&E[x[2]][2]>=B.length&&x[8]&&x[7]&&!senseData.demos[word.w]);
      if(n<0)continue;
      openWord(i);
      root.querySelector('[data-value=dict]').click();
      root.querySelector('[data-sense=practice][data-value="'+n+'"]').click();
      return;
    }
    throw Error('missing extended definition');
  });
  const a=await audible('.content > .eg .read-line');
  assert.ok(a>=20106);
  await click('mode','dict');
  assert.equal(await audible('.dictionary-entry[aria-current=true] .dictionary-heading .read-line'),a);
  await go('take');
  for(const width of [1440,1150,1024,810,390,320]){
    await p.setViewportSize({width,height:900});
    for(const mode of ['learn','dict']){
      await click('mode',mode);
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const overflow=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,
        ...[...document.querySelectorAll('.multi-card,.dictionary-entry,.sense-head,.hero')].map(e=>e.scrollWidth-e.clientWidth)]);
      assert.ok(Math.max(...overflow)<2,[width,mode,Math.max(...overflow)].join(':'));
      assert.ok(await p.locator('.sentence-rate .glass-trigger').first().isVisible());
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Legacy notes, new selection links, rating undo, search, filters, two-mode audio and responsive layout OK.');
}
(async()=>{
  const b=process.env.WK?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{await check(await b.newPage({reducedMotion:'reduce',viewport:{width:1440,height:940}}))}
  finally{await b.close()}
})().catch(err=>{console.error(err.message.slice(0,1000),err.stack.split('\n').filter(l=>l.includes('senses-browser')).slice(-3));process.exitCode=1});
