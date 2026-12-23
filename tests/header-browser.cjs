// Run against the generated web page, local standalone HTML or a Pages URL.
// Use an isolated guest profile. Only the test browser's progress changes.
const {chromium,webkit}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');

(async()=>{
  const input=process.argv[2]||path.resolve(__dirname,'../docs/words/index.html');
  const live=input.startsWith('https://');
  const browser=process.env.TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const p=await browser.newPage({viewport:{width:1849,height:900}});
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
