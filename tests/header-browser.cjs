// Run against the generated web page, local standalone HTML or a Pages URL.
// Use an isolated guest profile. Only the test browser's progress changes.
const {chromium,webkit}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

async function checkShortcuts(p){
  const progress=p.locator('.word-metrics .learned');
  const tab=name=>p.locator('#tabs [data-x='+name+']');
  const selected=()=>p.locator('#tabs [aria-current]').getAttribute('data-x');
  const onTab=name=>p.waitForFunction(name=>{
    const nav=document.querySelector('#tabs'), frame=nav.getBoundingClientRect();
    const rect=nav.querySelector('[data-x='+name+']').getBoundingClientRect();
    const s=getComputedStyle(nav,'::before');
    return Math.abs(frame.x+new DOMMatrix(s.transform).m41+parseFloat(s.width)/2-rect.x-rect.width/2)<1;
  },name);
  const seen=p.locator('[data-x=filter][data-v=seen]');
  await progress.click();
  assert.equal(await seen.getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('#results .entry').count(),0);
  await tab('study').click();
  await p.evaluate(()=>{
    const d=day();
    state.h=Object.fromEntries(Array.from({length:62},(_,i)=>[i*3,{s:i<40?'k':i<50?'m':'n',lv:1,d,due:i<40?d+1:d}]));
    openWord(W.findIndex(w=>w.w==='draw'));
  });
  const before=await p.evaluate(()=>snapshot());
  assert.equal(await p.locator('#learned-count').innerText(),'62');
  assert.equal(await tab('review').locator('.cnt').innerText(),'22');
  for(const name of ['review','test','words']){
    await tab(name).hover();
    await onTab(name);
    assert.equal(await selected(),'study');
  }
  await progress.hover();
  await onTab('study');
  await p.click('#learned-count');
  await onTab('words');
  assert.equal(await selected(),'words');
  assert.equal(await seen.getAttribute('aria-pressed'),'true');
  assert.equal(await p.locator('#results .hint').first().textContent(),'共 62 个词');
  const ids=[];
  for(let page=0;page<4;page++){
    if(page)await p.locator('[data-x=nextpage]').first().click();
    ids.push(...await p.locator('#results [data-x=open]').evaluateAll(rows=>rows.map(b=>Number(b.dataset.v))));
  }
  assert.deepEqual(ids,Array.from({length:62},(_,i)=>i*3));
  await progress.click();
  assert.equal(await p.locator('#results [data-x=open]').first().getAttribute('data-v'),'0');
  await p.fill('#query','no-matching-word');
  await progress.press('Space');
  assert.equal(await p.inputValue('#query'),'');
  assert.equal(await p.locator('#results .entry').count(),20);
  await tab('review').locator('.cnt').click();
  assert.equal(await selected(),'review');
  assert.equal(await p.locator('#results .hint').first().textContent(),'共 22 个词');
  await tab('study').click();
  assert.equal(await p.locator('.banner h2').textContent(),'draw');
  assert.equal(await p.evaluate(()=>snapshot()),before);
}

async function checkParts(p){
  await p.click('[data-sense=forms]');
  const part=n=>'.usages-list [data-v="'+n+'"]';
  const form=n=>'.verb-forms [data-v="'+n+'"]';
  const settled=selector=>p.waitForFunction(selector=>{
    const b=document.querySelector(selector), lens=b?.querySelector('.choice-lens');
    if(!lens || lens.getAnimations().length)return false;
    const a=b.getBoundingClientRect(),r=lens.getBoundingClientRect();
    return ['x','y','width','height'].every(k=>Math.abs(a[k]-r[k])<1.5);
  },selector);
  const read=()=>p.evaluate(()=>[snapshot(),activeCard().choice,activeCard().slot,document.querySelector('.eg').innerText,player.currentSrc]);
  const before=await read();
  await p.hover(part(1)+' .pos');
  await settled(part(1));
  await p.hover(form(2));
  await settled(part(0));
  await settled(form(2));
  assert.deepEqual(await read(),before);
  await p.click(form(2));
  await p.hover(form(4));
  await settled(form(4));
  await p.mouse.move(1,1);
  await settled(form(2));
  assert.equal(await p.locator('.banner h2').innerText(),'drew');
  await p.click(part(1));
  await p.hover(part(0));
  await settled(part(0));
  await p.mouse.move(1,1);
  await settled(part(1));
  assert.equal(await p.locator('.verb-forms').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});
  await p.hover(part(0));
  assert.equal(await p.locator(part(0)+' .choice-lens').evaluate(el=>el.getAnimations().length),0);
  await p.emulateMedia({reducedMotion:'no-preference'});
  await p.setViewportSize({width:320,height:780});
  await p.click(part(0));
  await p.hover(form(4));
  await settled(form(4));
  await p.locator('#learned-count').tap();
  assert.equal(await p.locator('.chips [aria-pressed=true]').textContent(),'已学 62');
  await p.click('#tabs [data-x=study]');
}

(async()=>{
  const input=process.argv[2]||path.resolve(__dirname,'../docs/words/index.html');
  const live=input.startsWith('https://');
  const browser=process.env.TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const p=await browser.newPage({viewport:{width:1849,height:900},hasTouch:true});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    await p.goto(live?input:pathToFileURL(input).href,{timeout:45000});
    p.setDefaultTimeout(7500);
    const total=await p.evaluate(()=>W.length);
    const counts=()=>p.evaluate(()=>['learned-count','word-count','known-count','practice-count','practice-goal'].map(id=>Number(document.querySelector('header #'+id).textContent)));
    assert.deepEqual(await counts(),[0,total,0,0,20]);
    assert.doesNotMatch(await p.locator('header').innerText(),/已学|认识|美式发音|音标|今日已练/);
    assert.equal(await p.locator('.headline .goal,.headline .sub').count(),0);
    assert.equal(await p.locator('header .accent-mark').getAttribute('aria-label'),'美式发音 · KK 音标');
    await p.click('.status .k');
    assert.deepEqual(await counts(),[1,total,1,1,20]);
    await p.click('header .goal');
    await p.click('#modal [data-x=goal][data-v="50"]');
    assert.deepEqual(await counts(),[1,total,1,1,50]);
    await p.click('#modal [data-x=close]');
    await p.click('[data-x=undo]');
    assert.deepEqual(await counts(),[0,total,0,0,50]);
    await checkShortcuts(p);
    await checkParts(p);
    console.log('Learned shortcut, review badge, navigation, parts and verb form lenses OK');
    for(const n of [40,total]){
      const known=n===40?30:total;
      await p.evaluate(([n,known])=>{
        const d=day();
        state.h=Object.fromEntries(Array.from({length:n},(_,i)=>[i,{s:i<known?'k':'m',lv:1,d,due:d}]));
        state.goal=20;
        state.at=750;
        study();
        const account=document.querySelector('.sync-pill span');
        if(account)account.textContent='long-account-for-width-check';
        const dot=document.querySelector('.sync-pill i');
        if(dot)dot.hidden=false;
      },[n,known]);
      assert.deepEqual(await counts(),[n,total,known,n,20]);
      assert.equal(await p.locator('.goal .ring').evaluate(e=>e.style.getPropertyValue('--percent')),'100%');
      for(const width of [1849,1440,1411,1366,1280,1251,1161,1150,1081,1024,901,811,810,691,690,390,360,320]){
        await p.setViewportSize({width,height:900});
        const problem=await p.evaluate(()=>{
          const top=document.querySelector('header').getBoundingClientRect();
          const boxes=[];
          for(const selector of ['.course-back','.logo','.learned','.known','.accent-mark','nav','.goal','.opts']){
            const el=document.querySelector('header '+selector);
            if(!el && selector==='.course-back')continue;
            const r=el.getBoundingClientRect();
            if(!r.width || !r.height || r.left<0 || r.right>innerWidth+1 || r.bottom>top.bottom+1)return selector;
            if(boxes.some(b=>r.left<b.right-1&&r.right>b.left+1&&r.top<b.bottom-1&&r.bottom>b.top+1))return 'overlap '+selector;
            boxes.push(r);
          }
          return null;
        });
        assert.equal(problem,null,'header at '+width+' with '+n+' words: '+problem);
      }
    }
    for(const tab of ['review','words','test','study']){
      await p.click('#tabs [data-x='+tab+']');
      assert.deepEqual(await counts(),[total,total,total,total,20]);
      assert.equal(await p.locator('.goal').count(),1);
    }
    assert.deepEqual(errors,[]);
    console.log('Header counts, undo, goal changes, tabs and 18 widths OK');
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
