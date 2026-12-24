// Pass the Pages root or both standalone files. No login or learner data required.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');

function lesson(name) {
  const [base,kk] = process.argv.slice(2);
  if (base?.startsWith('https://')) return new URL(name+'/?v='+Date.now(),base).href;
  const file = name==='kk' ? kk : base;
  return pathToFileURL(file || path.resolve(__dirname,'../docs',name,'index.html')).href;
}

async function checkMenu(p,trigger,touch=false) {
  if (touch) await trigger.tap();
  else await trigger.click();
  const menu = p.getByRole('listbox');
  await menu.waitFor();
  await menu.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
  assert.equal(await trigger.getAttribute('aria-expanded'),'true');
  assert.ok(await menu.evaluate(el=>{
    const css = getComputedStyle(el), r = el.getBoundingClientRect();
    const picked = el.querySelector('[aria-selected=true]').getBoundingClientRect();
    return /blur/.test(css.backdropFilter || css.webkitBackdropFilter) &&
      r.x>=0 && r.y>=0 && r.bottom<=innerHeight+1 && r.right<=innerWidth+1 &&
      picked.top>=r.top-1 && picked.bottom<=r.bottom+1;
  }), 'open menu and selected option should fit the viewport');
  return menu.getByRole('option');
}

async function checkGroups(p) {
  await p.click('[data-x=groups]:visible');
  const range = p.getByRole('combobox',{name:'词组区间'});
  const options = await checkMenu(p,range);
  assert.equal(await options.count(),22);
  const lens = () => p.locator('.glass-items').evaluate(el=>parseFloat(el.style.getPropertyValue('--pick-y')));
  const first = await lens();
  await options.nth(4).hover();
  assert.ok((await lens())>first);
  assert.equal(await p.inputValue('#grange'),'0');
  await range.hover();
  assert.equal(await lens(),first);
  await options.nth(4).click();
  assert.match(await range.innerText(),/081.*100/);
  assert.equal(await p.locator('.gp').first().getAttribute('data-v'),'80');
  assert.ok(await range.evaluate(el=>el===document.activeElement));
  await p.keyboard.press('Space');
  await p.keyboard.press('End');
  await p.keyboard.press('Escape');
  assert.equal(await p.locator('.glass-menu').count(),0);
  assert.ok(await range.isVisible());
  assert.equal(await p.inputValue('#grange'),'4');
  await p.keyboard.press('Enter');
  await p.keyboard.press('End');
  await p.keyboard.press('Enter');
  assert.match(await range.innerText(),/421.*436/);
  assert.equal(await p.locator('.gp').count(),16);
  await p.click('.bar [data-x=gnext]');
  assert.equal(await p.inputValue('#grange'),'0');
  await p.click('.bar [data-x=gprev]');
  assert.equal(await p.inputValue('#grange'),'21');
  await p.setViewportSize({width:320,height:620});
  const last = await checkMenu(p,range,true);
  await last.nth(20).tap();
  assert.equal(await p.inputValue('#grange'),'20');
  assert.ok(await p.locator('.dbody').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await p.setViewportSize({width:667,height:320});
  await checkMenu(p,range);
  await p.keyboard.press('Home');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  assert.equal(await p.inputValue('#grange'),'1');
  await p.click('.dtop button');
  console.log('Range hover, touch, keyboard, Escape and both wraparound arrows OK');
}

async function checkSpeeds(p) {
  await p.setViewportSize({width:1440,height:940});
  await p.evaluate(()=>openWord(W.findIndex(w=>w.w==='general')));
  const word = p.locator('#speed-trigger'), example = p.locator('#sentenceSpeed-trigger');
  const usage = p.locator('#usage-speed-trigger');
  await (await checkMenu(p,word)).nth(1).click();
  assert.equal(await p.inputValue('#speed'),'0.85');
  await (await checkMenu(p,example)).nth(3).click();
  assert.equal(await p.inputValue('#usage-speed'),'0.65');
  assert.match(await usage.innerText(),/0.65/);
  await p.click('[data-x=faster]');
  assert.match(await usage.innerText(),/0.7/);
  assert.match(await example.innerText(),/0.7/);
  await checkMenu(p,usage);
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  assert.match(await example.innerText(),/0.75/);
  assert.equal(await p.inputValue('#speed'),'0.85');
  await checkMenu(p,word);
  await p.locator('.wordcard h2').click();
  assert.equal(await p.locator('.glass-menu').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});
  await checkMenu(p,word);
  assert.equal(await p.locator('.glass-menu').evaluate(el=>getComputedStyle(el).animationName),'none');
  await p.keyboard.press('Tab');
  assert.equal(await p.locator('.glass-menu').count(),0);
  console.log('Word speed, linked sentence/usage speeds, dismissal and reduced motion OK');
}

async function checkKK(p) {
  const trigger = p.locator('.rate .glass-trigger:visible').first();
  await (await checkMenu(p,trigger)).first().click();
  assert.ok(await p.locator('[data-rate]').evaluateAll(s=>s.length>0 && s.every(el=>el.value==='0.65')));
  assert.match(await trigger.innerText(),/0.65/);
  await p.locator('[data-do=rec]:visible').first().click();
  const ref = p.getByRole('combobox',{name:'选择跟读内容'});
  const options = await checkMenu(p,ref);
  assert.ok(await p.locator('.glass-group').count()>1);
  const second = await options.nth(1).innerText();
  await options.nth(1).click();
  assert.equal(await ref.innerText(),second);
  assert.equal(await p.locator('#chooseRef').evaluate(el=>el.selectedIndex),1);
  await p.locator('#chooseRef').evaluate(el=>el.disabled=true);
  assert.ok(await ref.isDisabled());
  console.log('KK rates, recording groups and disabled state OK');
}

(async()=>{
  const browser = process.env.TEST_BROWSER==='webkit' ? await webkit.launch() :
    await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const p = await browser.newPage({viewport:{width:1440,height:940},hasTouch:true});
    p.setDefaultTimeout(7500);
    const errors = [];
    p.on('pageerror',e=>errors.push(e.message));
    await p.goto(lesson('words'),{timeout:60000});
    await checkGroups(p);
    await checkSpeeds(p);
    await p.goto(lesson('kk'),{timeout:60000});
    await checkKK(p);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
