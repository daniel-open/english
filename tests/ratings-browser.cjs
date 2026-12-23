// Isolated guest browser. Pass an offline file or the /words/ URL to check a build.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');

(async()=>{
  const input=process.argv[2]||path.resolve(__dirname,'../docs/words/index.html');
  const browser=process.env.TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const p=await browser.newPage({viewport:{width:1849,height:1050},hasTouch:true,reducedMotion:'no-preference'});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    await p.goto(input.startsWith('https://')?input:pathToFileURL(input).href,{timeout:60000});
    p.setDefaultTimeout(7500);
    const row=p.locator('.wordcard .status');
    const btn=x=>row.locator('button.'+x);
    const current=()=>p.evaluate(()=>[state.at,Object.keys(state.h).length]);
    const moved=to=>p.waitForFunction(to=>state.at===to&&!ratingControls.busy(),to);
    const lens=()=>row.evaluate(r=>{
      const s=getComputedStyle(r,'::after');
      return {opacity:Number(s.opacity),offset:new DOMMatrix(s.transform).m41,width:parseFloat(s.width)};
    });
    const paints=await row.locator('button').evaluateAll(bs=>bs.map(b=>getComputedStyle(b).background));
    assert.equal(paints.length,3);
    assert.equal(new Set(paints).size,1);
    assert.equal((await lens()).opacity,0);
    await btn('n').hover();
    await p.waitForFunction(()=>getComputedStyle(document.querySelector('.status'),'::after').opacity==='1');
    assert.equal((await lens()).offset,0);
    const left=await btn('n').boundingBox(),right=await btn('k').boundingBox();
    await btn('k').hover();
    await p.waitForFunction(dx=>{
      const s=getComputedStyle(document.querySelector('.status'),'::after');
      const x=new DOMMatrix(s.transform).m41;
      return x>0&&x<dx-1;
    },right.x-left.x);
    await p.waitForTimeout(360);
    const rim=await lens();
    assert.ok(Math.abs(rim.offset+left.x-right.x)<1 && Math.abs(rim.width-right.width-6)<1);
    await p.mouse.move(2,2);
    await p.waitForFunction(()=>getComputedStyle(document.querySelector('.status'),'::after').opacity==='0');

    for (const [i,x] of ['n','m','k'].entries()) {
      await btn(x).click();
      // The visible card waits, but storage has already saved the next position.
      const check=await row.evaluate((r,i)=>{
        const saved=window.Study?Study.read('words'):JSON.parse(localStorage.getItem(storeKey));
        const active=r.querySelector('.rating-picked');
        const fill=active.querySelector('.rating-fill');
        const anim=fill.getAnimations({subtree:true}).map(a=>a.animationName).filter(Boolean);
        r.querySelector('button.'+(i===0?'k':'n')).click();
        return [state.at,saved.at,saved.h[i].s,status(i),active.dataset.v,anim];
      },i);
      assert.deepEqual(check.slice(0,5),[i,i+1,x,x,x]);
      assert.equal(check[5].filter(n=>n==='rating-pour').length,1);
      assert.equal(check[5].filter(n=>n===(x==='m'?'rating-wobble':'rating-stroke')).length,x==='n'?2:1);
      await moved(i+1);
      assert.deepEqual(await current(),[i+1,i+1]);
      assert.equal(await row.locator('.rating-fill').count(),0);
    }
    await p.click('[data-x=undo]');
    assert.deepEqual(await current(),[2,2]);
    await p.keyboard.press('3');
    await p.keyboard.press('1');
    await moved(3);
    assert.equal(await p.evaluate(()=>state.h[2].s),'k');
    await btn('m').focus();
    await p.keyboard.press('Space');
    await moved(4);
    assert.equal(await p.evaluate(()=>state.h[3].s),'m');
    await btn('k').click();
    await p.click('.wlist [data-x=sel][data-v="8"]');
    await p.waitForTimeout(810);
    assert.deepEqual(await current(),[8,5],'an old animation cannot advance a different word');

    await p.setViewportSize({width:320,height:740});
    assert.ok(await row.evaluate(r=>[...r.children].every(b=>{
      const icon=b.querySelector('svg').getBoundingClientRect();
      return icon.width>0&&b.clientWidth>=b.scrollWidth&&b.getBoundingClientRect().right<=innerWidth;
    })));
    await btn('n').tap();
    assert.equal(await row.getAttribute('data-hover'),null);
    await moved(9);
    await p.emulateMedia({reducedMotion:'reduce'});
    await btn('k').tap();
    assert.deepEqual(await current(),[5,7],'last word returns to first ungraded word');
    assert.equal(await row.locator('.rating-fill').count(),0);

    await p.emulateMedia({reducedMotion:'no-preference'});
    await p.evaluate(()=>{review=[5];view='review';study()});
    await btn('m').tap();
    await p.locator('#modal[open] [data-x=undo]').click();
    assert.deepEqual(await current(),[5,7]);
    assert.deepEqual(errors,[]);
    console.log(browser.browserType().name(), 'glass, sliding lens, three fills and icons, persistence, repeated input, undo, keyboard, navigation, touch, reduced motion and review OK');
  } finally {await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
