// Use a disposable guest context for local Pages files, a standalone HTML or the live site.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium,webkit} = require('playwright');
const file = process.argv[2] || path.resolve(__dirname,'../docs/words/index.html');
const url = file.startsWith('https://') ? file : pathToFileURL(file).href;

async function check(p,phone) {
  const errors = [];
  p.on('pageerror',err=>errors.push(err.message));
  p.setDefaultTimeout(7500);
  await p.goto(url,{timeout:60000});
  const field = p.getByRole('combobox',{name:'搜索词库'});
  const options = p.locator('#lookup-list [role=option]');
  const selected = p.locator('#lookup-list [aria-selected=true]');
  const title = () => p.locator('.banner h2').textContent();
  const active = () => p.evaluate(()=>[snapshot(),state.at,bookmark,view,review,example,chosenUsage,document.querySelector('.eg').innerText]);
  const goBack = () => p.locator('.comparison-back').click();
  await field.waitFor();
  await p.evaluate(()=>openWord(W.findIndex(w=>w.w==='situation')));
  const before = await active();
  const card = p.locator('.wordcard');
  const position = await card.boundingBox();
  const bounds = await p.locator('.lookup-field').boundingBox();
  assert.ok(bounds.height>=42 && Math.abs(bounds.x-position.x)<2 && Math.abs(bounds.width-position.width)<2);
  await p.locator('header [data-x=search]').click();
  assert.ok(await field.evaluate(e=>document.activeElement===e));
  await field.fill('sta');
  assert.ok(await options.count()>=5);
  assert.equal(await title(),'situation');
  assert.deepEqual(await card.boundingBox(),position);
  await field.fill('StAfF');
  assert.equal(await selected.locator('b').textContent(),'staff');
  await p.evaluate(()=>study());
  assert.equal(await field.inputValue(),'StAfF');
  assert.ok(await field.evaluate(e=>document.activeElement===e));
  assert.equal(await selected.locator('b').textContent(),'staff');
  await field.fill('咖啡');
  assert.equal(await selected.locator('b').textContent(),'coffee');
  assert.match(await selected.innerText(),/咖啡/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await field.fill('WENT');
  assert.match(await selected.textContent(),/went.*go/);
  if(phone)await selected.tap();
  else await field.press('Enter');
  assert.equal(await title(),'went');
  assert.equal(await p.locator('.verb-forms [aria-pressed=true] b').textContent(),'went');
  assert.equal(await p.evaluate(()=>snapshot()),before[0]);
  assert.match(await p.locator('.return-strip').textContent(),/返回 situation.*078/);
  await goBack();
  assert.deepEqual(await active(),before);
  if (phone) {
    await field.tap();
    await field.fill('draw');
    await p.locator('.lookup-field button').tap();
    assert.equal(await field.inputValue(),'');
    assert.equal(await field.getAttribute('aria-expanded'),'false');
  } else {
    await p.keyboard.press('/');
    assert.ok(await field.evaluate(e=>document.activeElement===e));
    await field.pressSequentially('w123 /');
    assert.deepEqual(await active(),before);
    await field.fill('<i>xyzzy</i>');
    assert.match(await p.locator('.lookup-count').innerText(),/未找到/);
    await field.press('Enter');
    assert.deepEqual(await active(),before);
    await field.fill('[æ]');
    assert.match(await selected.innerText(),/æ/);
    await field.press('Escape');
    assert.equal(await field.getAttribute('aria-expanded'),'false');
    await field.fill('st');
    for(let i=0;i<25;i++) await field.press('ArrowDown');
    assert.equal(await field.getAttribute('aria-activedescendant'),'lookup-25');
    await field.press('ArrowUp');
    assert.equal(await field.getAttribute('aria-activedescendant'),'lookup-24');
    await p.locator('.headline h1').click();
    assert.equal(await field.getAttribute('aria-expanded'),'false');
    await field.fill('平局');
    await options.filter({has:p.locator('b',{hasText:/^draw$/})}).first().click();
    assert.equal(await title(),'draw');
    assert.match(await p.locator('.usage[aria-pressed=true]').textContent(),/平局/);
    await field.fill('staff');
    await field.dispatchEvent('keydown',{key:'Enter',isComposing:true});
    assert.equal(await title(),'draw');
    await field.press('Escape');
    assert.equal(await title(),'draw');
    await field.fill('staff');
    await selected.click();
    assert.equal(await title(),'staff');
    await p.locator('.comparison-home').click();
    assert.deepEqual(await active(),before);
    await p.evaluate(()=>{
      review=[state.at, state.at+1, state.at+2];
      view='review';
      study();
    });
    const round = await active();
    await field.fill('office');
    await field.press('Enter');
    assert.equal(await title(),'office');
    await goBack();
    assert.deepEqual(await active(),round);
    await p.locator('#tabs [data-x=study]').click();
    await field.fill('staff');
    await field.press('Enter');
    await p.locator('.status .k').click();
    await p.locator('[data-x=undo]').waitFor();
    await p.locator('[data-x=undo]').click();
    await goBack();
    assert.deepEqual(await active(),before);
    await p.reload({timeout:60000});
    assert.equal(await title(),'situation');
    assert.deepEqual(await active(),before);
  }
  assert.deepEqual(errors,[]);
}

(async()=>{
  const wk = process.env.TEST_BROWSER==='webkit';
  const b = wk ? await webkit.launch() : await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    for(const phone of [false,true]) {
      const p=await b.newPage({viewport:phone?{width:375,height:812}:{width:1425,height:920},isMobile:phone,hasTouch:phone});
      await check(p,phone);
      console.log(b.browserType().name(),phone?'touch':'desktop','inline search and return OK');
      await p.close();
    }
  } finally {await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
