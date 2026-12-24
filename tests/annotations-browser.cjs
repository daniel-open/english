// Disposable guest sessions only. All mutations stay in the test browser.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');
const {selectText,compose}=require('./comment-helper.cjs');

const line='Ask someone on our staff for help.';
const en='.sample .quote strong > [data-mask]';
const banner='.banner h2';
const target=process.argv[2]||path.resolve(__dirname,'../docs/words/index.html');
const url=target.startsWith('https://')?target:pathToFileURL(target).href;
const legacy='note'+'a'.repeat(20);
async function open(page){
  page.setDefaultTimeout(4800);
  if(!url.startsWith('https://'))await page.route(/^https?:/,route=>route.abort());
  await page.goto(url,{timeout:60000});
  await page.waitForSelector(banner);
  await page.evaluate(id=>{
    bookmark=state.at=W.findIndex(w=>w.w==='staff');
    state.notes={[id]:[state.at,100,'原有的 staff 笔记']};
    save();study();
  },legacy);
  assert.equal(await page.locator('.notes-panel form,#note-editor,.note-item [data-note=locate]').count(),0);
  assert.equal(await page.locator('.note-item p').textContent(),'原有的 staff 笔记');
}
async function drag(page,selector){
  const box=await page.locator(selector).first().evaluate(el=>{
    el.scrollIntoView({block:'center'});
    const r=document.createRange();
    r.selectNodeContents(el);
    return r.getBoundingClientRect().toJSON();
  });
  await page.mouse.move(box.left+1,box.top+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.right-1,box.top+box.height/2,{steps:10});
  await page.mouse.up();
  await page.locator('.comment-pin').waitFor();
}
async function save(page,text){
  if(text)await page.fill('#note-editor',text);
  await page.click('#note-form [type=submit]');
  await page.locator('.comment-editor').waitFor({state:'detached'});
}
async function lines(page,n){
  await page.waitForFunction(count=>document.querySelectorAll('.comment-lines path').length===count,n);
  assert.equal(await page.locator('.linked-comment').count(),n);
}
async function desktop(page){
  await open(page);
  const old=page.locator('.note-item[data-id="'+legacy+'"]');
  await old.locator('[data-note=edit]').click();
  await save(page,'编辑后的旧笔记');
  assert.equal(await old.locator('[data-note=locate]').count(),0);
  assert.equal(await page.evaluate(id=>state.notes[id].length,legacy),3);
  await page.click('[data-sense=forms]');
  for(const selector of [banner,'.banner strong','.usage [data-mask]','.contrast-link strong','.coach .g-join b','.coach .g-weak','.quote small [data-mask]','.scene-body p','.usage-guide .usage-en']){
    await drag(page,selector);
    assert.equal(await page.evaluate(()=>getSelection().toString().trim()),(await page.locator(selector).first().textContent()).trim(),selector);
    await page.keyboard.press('Escape');
    await page.locator('.comment-pin').waitFor({state:'detached'});
    assert.equal(await page.locator(banner).textContent(),'staff');
    assert.equal(await page.locator('.coach[open]').count(),0);
  }
  await drag(page,en);
  assert.equal(await page.evaluate(()=>getSelection().toString()),line);
  await page.locator('.comment-pin').click();
  assert.equal(await page.locator('.comment-editor .source-text').textContent(),line);
  await page.fill('#note-editor','第一条');
  await page.locator('#note-editor').selectText();
  await page.click('[data-format=bold]');
  await page.click('[data-note=preview]');
  assert.equal(await page.locator('#note-draft strong').textContent(),'第一条');
  await save(page);
  await compose(page,en);
  await save(page,'第二条');
  await page.locator(en).hover();
  await lines(page,2);
  assert.equal(await page.locator('.comment-lines').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  const first=page.locator('.note-item').filter({hasText:'第一条'});
  await first.hover();
  await lines(page,1);
  assert.equal(await first.evaluate(el=>el.classList.contains('linked-comment')),true);
  await old.hover();await lines(page,0);
  await page.locator('.usage-guide .usage-en').first().hover();
  await lines(page,0);
  await page.locator(banner).hover();await lines(page,0);
  await compose(page,en,'staff');
  await save(page,'只标句中的 staff');
  await page.locator('.quote mark').first().hover();await lines(page,3);
  await page.locator('.quote .s-word').first().hover();await lines(page,2);
  await page.locator(banner).hover();await lines(page,0);
  await page.click('[data-x=guides]');
  await page.locator(en).hover({position:{x:4,y:9}});await lines(page,2);
  await page.click('.eye-btn[data-v=en]');
  assert.equal(await page.locator('.note-item .source-text:visible').count(),0);
  await first.hover();await lines(page,0);
  await page.click('.eye-btn[data-v=en]');
  await page.click('[data-x=guides]');
  await compose(page,'.coach summary > span','on‿our');
  await save(page,'连读提示');
  await compose(page,'.scene-body p','寄存处');
  await save(page,'场景留言');
  await page.reload({timeout:60000});
  await page.waitForSelector('.note-item');
  assert.equal(await page.locator('.note-item').count(),6);
  assert.equal(await page.locator('.note-item .source-text').count(),5);
  assert.equal(await old.locator('.source-text').count(),0);
  const scene=page.locator('.note-item').filter({hasText:'场景留言'});
  const join=page.locator('.note-item').filter({hasText:'连读提示'});
  await scene.hover();await lines(page,1);
  assert.equal(await scene.locator('.source-text').textContent(),'寄存处');
  await join.hover();await lines(page,1);
  const sources=()=>page.evaluate(()=>Array.from(CSS.highlights.get('comment-focus')||[],r=>r.toString()));
  assert.deepEqual(await sources(),['on‿our']);
  if(!await page.locator('.sense-legacy[open]').count())await page.click('[data-sense=forms]');
  await page.click('[data-x=part][data-v="1"]');
  await join.hover();await lines(page,0);
  await join.locator('[data-note=locate]').click();
  assert.equal(await page.locator(en).textContent(),line);
  await lines(page,1);
  await page.locator('.quote .s-word').first().hover();await lines(page,2);
  const original=await page.evaluate(()=>JSON.parse(snapshot()));
  assert.equal(original.at,771);
  assert.deepEqual(original.h,{});
  assert.equal(original.notes[legacy].length,3);
  await join.locator('[data-note=edit]').click();
  await save(page,'换句话说');
  assert.equal(await join.count(),0);
  const edited=page.locator('.note-item').filter({hasText:'换句话说'});
  await edited.hover();await lines(page,1);
  assert.deepEqual(await sources(),['on‿our']);
  await edited.locator('[data-note=remove]').click();
  await page.locator('.note-confirm [value=confirm]').click();
  await edited.waitFor({state:'detached'});
  await page.locator('.coach .g-join').first().hover();await lines(page,0);
  if(!await page.locator('.sense-legacy[open]').count())await page.click('[data-sense=forms]');
  await page.click('[data-x=part][data-v="1"]');
  await drag(page,'.verb-forms b');
  assert.equal(await page.evaluate(()=>getSelection().toString()),'staff');
  await page.keyboard.press('Escape');
  console.log('Selection, drag, legacy edit, rich text, bidirectional links, masks, rerender, reload, locate and removal OK');
}
async function mobile(page){
  await open(page);
  await selectText(page,en,'on our staff');
  await page.locator('.comment-pin').tap();
  assert.equal(await page.locator('.comment-editor .source-text').textContent(),'on our staff');
  await page.fill('#note-editor','手机留言');
  await page.tap('#note-form [type=submit]');
  const source=page.locator('.note-item [data-note=locate]');
  await source.waitFor();
  await source.tap();
  assert.ok(await page.locator(en).evaluate(el=>el.getBoundingClientRect().top>0 && el.getBoundingClientRect().bottom<innerHeight));
  await page.locator('.quote mark').first().tap();
  await page.waitForFunction(()=>document.querySelector('.note-item').getBoundingClientRect().top<innerHeight);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.locator('.note-item .source-text').textContent(),'on our staff');
  assert.equal(await page.locator('.notes-panel textarea').count(),0);
  console.log('Phone tap, exact phrase, return to source and comment, no overflow OK');
}
(async()=>{
  const browser=process.env.TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const errors=[];
    for(const run of [desktop,mobile]){
      const page=await browser.newPage(run===desktop?{viewport:{width:1680,height:1040}}:
        {viewport:{width:390,height:844},hasTouch:true,isMobile:true});
      page.on('pageerror',err=>errors.push(err.message));
      try{await run(page)}catch(e){console.error(errors);throw e}
      await page.close();
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
