// Run with TEST_BROWSER=webkit for WebKit or pass the deployed site root.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');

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
      await page.emulateMedia({reducedMotion:'no-preference'});
      console.log(kind||'home', 'glass, motion and eight viewport widths OK');
    }
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
