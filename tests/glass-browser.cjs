// Run with TEST_BROWSER=webkit for WebKit or pass the deployed site root.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');

async function checkDialog(page,trigger) {
  await page.locator(trigger).first().click();
  const dialog=page.locator('dialog[open]');
  const title=dialog.locator('.sync-bar,.dtop'), close=title.locator('button');
  assert.ok(await title.locator('h2').evaluate(el=>el===document.activeElement));
  assert.ok(await title.evaluate(el=>{
    const s=getComputedStyle(el);
    return s.backgroundColor==='rgba(0, 0, 0, 0)' && s.backgroundImage==='none' && s.backdropFilter==='none';
  }));
  assert.equal(await close.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  if(page.context().browser().browserType().name()==='chromium'){
    await page.keyboard.press('Tab');
    assert.ok(await close.evaluate(el=>el===document.activeElement && getComputedStyle(el).outlineStyle==='solid'));
  }
  const top=(await title.boundingBox()).y;
  assert.ok(await dialog.evaluate(el=>{
    const body=el.querySelector('.sync-body,.dbody');
    body.scrollTop=body.scrollHeight;
    return body.scrollTop>0 && el.scrollTop===0 && el.scrollWidth<=el.clientWidth+1 &&
      body.getBoundingClientRect().bottom<el.getBoundingClientRect().bottom;
  }));
  assert.equal((await title.boundingBox()).y,top);
  await close.click();
  await dialog.waitFor({state:'detached'});
}

async function checkQuiz(page){
  await page.setViewportSize({width:1440,height:940});
  await page.click('#tabs [data-x=test]');
  await page.click('[data-x=start]');
  for(const good of [true,false]){
    const pick=await page.evaluate(hit=>q.opts.find(id=>(id===q.a[q.n])===hit),good);
    await page.click('[data-x=answer][data-v="'+pick+'"]');
    const line=page.locator('.result .answer');
    assert.equal(await line.locator('.verdict').textContent(),good?'答对了':'再练一次');
    await line.hover();
    assert.ok(await line.evaluate(el=>{
      const style=getComputedStyle(el);
      return style.backgroundImage==='none' && style.boxShadow==='none' && style.backgroundColor==='rgba(0, 0, 0, 0)';
    }));
    await page.setViewportSize({width:320,height:720});
    assert.ok(await line.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(good)await page.click('[data-x=advance]');
  }
}

(async () => {
  const root = process.argv[2] || pathToFileURL(path.resolve(__dirname,'../docs')+'/').href;
  const webkitMode = process.env.TEST_BROWSER === 'webkit';
  const browser = webkitMode ? await webkit.launch() :
    await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:940}});
    const errors = [];
    page.on('pageerror', e=>errors.push(e.message));
    page.setDefaultTimeout(10000);
    for (const [kind,surface] of [['','.course'], ['kk/','.tile:not(.sel)'], ['words/','.notes-panel']]) {
      await page.goto(root+kind+'index.html?v='+Date.now(), {timeout:60000});
      await page.waitForSelector('.liquid-sky');
      const target = page.locator(surface).first();
      const effect = await target.evaluate(el=>{
        const style=getComputedStyle(el);
        return style.backdropFilter || style.webkitBackdropFilter;
      });
      assert.match(effect,/blur\(/);
      if(kind) await page.waitForSelector('nav.liquid-tabs');
      await target.hover();
      await page.waitForFunction(selector=>document.querySelector(selector).style.getPropertyValue('--glint-x'),surface);
      for (const width of [1440,1150,1024,810,430,390,375,320]) {
        await page.setViewportSize({width,height:844});
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),kind+' overflow at '+width);
      }
      if(kind === 'words/'){
        await page.evaluate(()=>{state.at=W.findIndex(w=>w.w==='general');study();});
        await page.click('[data-note=usage]');
        const guide=page.locator('.notes-panel + .usage-guide');
        assert.match(await guide.innerText(),/As a general rule.*?phones in class/s);
        assert.ok((await guide.boundingBox()).y < 160);
        await guide.locator('#usage-speed').selectOption('0.65');
        await guide.locator('[data-x=line]').first().click();
        await page.waitForFunction(()=>player.currentTime>0 && player.playbackRate===.65);
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.mouse.move(1,1);
      assert.equal(await target.evaluate(el=>el.style.getPropertyValue('--glint-x')),'');
      if(kind==='words/'){
        await page.setViewportSize({width:667,height:320});
        await checkDialog(page,'.sync-pill');
        // The download dialog fetches its manifest from the web server.
        if(!page.url().startsWith('file:'))await checkDialog(page,'.offline-open');
        await checkDialog(page,'header [data-x=settings]');
        await checkQuiz(page);
        console.log('Dialog focus, inner scrolling and both quiz feedback states OK');
      }
      await page.emulateMedia({reducedMotion:'no-preference'});
      console.log(kind||'home', 'glass, motion and eight viewport widths OK');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
