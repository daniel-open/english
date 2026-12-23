const {compose}=require('./comment-helper.cjs');
// Run with a disposable guest profile, locally, on Pages, or against the single HTML file.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium,webkit}=require('playwright');

const rule='as + 主语 + 动词，表示当某人正在做某事的时候。';
const examples=[
  ['He smiled as he walked in.','他走进来的时候笑了。'],
  ['I saw her as I left the office.','我离开办公室时看到了她。'],
  ['She waved as the train left.','火车开走时，她挥了挥手。']
];
const oldText=rule+'\n例句：\n'+examples.map(row=>row.join('    ')).join('\n');
const table='<p><strong>'+rule+'</strong></p><button>复制</button>'+
  '<table><thead><tr><th>例句</th><th>中文</th></tr></thead><tbody>'+
  examples.map(([en,zh])=>'<tr><td>'+en.replace(' as ',' <b>as</b> ')+'</td><td>'+zh+'</td></tr>').join('')+
  '</tbody></table><img src="x" onerror="window.noteError=true">';

async function notes(p){
  const editor=p.locator('#note-editor'), submit=p.locator('#note-form [type=submit]');
  const items=p.locator('.note-item'), draft=p.locator('#note-draft');
  const paste=async (html,plain)=>{
    await editor.focus();
    await editor.evaluate((el,{html,plain})=>{
      const e=new Event('paste',{bubbles:true,cancelable:true});
      Object.defineProperty(e,'clipboardData',{value:{getData:type=>type==='text/html'?html:plain}});
      el.dispatchEvent(e);
    },{html,plain});
  };
  async function checkTable(box){
    assert.deepEqual(await box.locator('th').allTextContents(),['例句','中文']);
    assert.deepEqual(await box.locator('td').allTextContents(),examples.flat());
    assert.deepEqual(await box.locator('td strong').allTextContents(),['as','as','as']);
    assert.equal(await box.locator('img,script').count(),0);
  }
  await compose(p);
  await editor.fill(oldText);
  await submit.click();
  await checkTable(items.first());
  await compose(p);
  await paste(table,'unformatted');
  await checkTable(draft);
  assert.ok(await editor.isHidden());
  const raw=await editor.inputValue();
  assert.ok(raw.includes('**as**') && !raw.includes('复制') && !raw.includes('<img'));
  await p.click('[data-note=preview]');
  assert.equal(await editor.inputValue(),raw);
  await p.click('[data-note=preview]');
  await draft.press('Control+Enter');
  await p.reload({timeout:50000});
  await items.first().waitFor();
  assert.equal(await items.count(),2);
  await checkTable(items.first());
  await checkTable(items.last());
  await p.locator('[data-note=expand]').first().click();
  await checkTable(p.locator('#modal'));
  await p.keyboard.press('Escape');
  await p.locator('[data-note=edit]').last().click();
  assert.equal(await editor.inputValue(),oldText);
  await p.click('[data-note=cancel]');
  await compose(p);
  await paste('',raw);
  await checkTable(draft);
  await p.click('[data-note=preview]');
  await editor.fill('');
  await paste('','### 用法\n- **as** 表示时间\n- **as** 也可表示原因\n> 注意语境\n'+
    'A light may appear （一道亮光可能会出现）\nas you walk toward the door（当你朝门口走去的时候）');
  assert.equal(await draft.locator('h4').textContent(),'用法');
  assert.equal(await draft.locator('li strong').count(),2);
  assert.equal(await draft.locator('blockquote').textContent(),'注意语境');
  assert.equal(await draft.locator('td').count(),4);
  for(const width of [1852,1460,390,320]){
    await p.setViewportSize({width,height:844});
    assert.ok(await p.locator('.note-list,.note-rich').evaluateAll(elements=>
      elements.every(el=>el.scrollWidth<=el.clientWidth+1)),'horizontal overflow at '+width);
  }
  assert.equal(await p.evaluate(()=>window.noteError),undefined);
  await p.keyboard.press('Escape');
}

async function favorites(p){
  await p.setViewportSize({width:1550,height:940});
  await p.evaluate(()=>scrollTo(0,0));
  const star=p.locator('.hero [data-x=star]'), flight=p.locator('canvas.favorite-flight');
  const left=p.locator('.wbtn[aria-current] svg');
  const shelf=()=>p.evaluate(()=>JSON.parse(snapshot()).star);
  const position=()=>p.evaluate(()=>[state.at,bookmark,scrollY]);
  const before=await position();
  await star.click();
  await flight.waitFor();
  assert.deepEqual(await shelf(),[before[0]]);
  assert.equal(await left.count(),1);
  assert.equal(await star.getAttribute('aria-label'),'取消收藏');
  await p.waitForFunction(()=>{
    const canvas=document.querySelector('canvas.favorite-flight');
    const dest=document.querySelector('#tabs [data-x=words] svg').getBoundingClientRect();
    const rect=canvas.getBoundingClientRect();
    const x=(dest.left+dest.width/2-rect.x)*canvas.width/rect.width;
    const y=(dest.top+dest.height/2-rect.y)*canvas.height/rect.height;
    return canvas.getContext('2d').getImageData(x,y,1,1).data[3]>0;
  });
  await flight.waitFor({state:'detached'});
  assert.deepEqual(await position(),before);
  await compose(p);
  await p.click('[data-note=preview]');
  assert.equal(await p.locator('#note-draft li').count(),2);
  await p.keyboard.press('Escape');
  await star.press('Space');
  assert.equal(await left.count(),0);
  assert.equal(await flight.count(),0);
  await star.dblclick();
  assert.deepEqual(await shelf(),[]);
  assert.equal(await flight.count(),0);
  await p.setViewportSize({width:390,height:844});
  await p.evaluate(()=>scrollTo(0,165));
  const scrolled=await position();
  await star.click();
  await p.locator('.favorite-destination').waitFor();
  await star.click();
  assert.deepEqual(await position(),scrolled);
  assert.equal(await p.locator('.favorite-destination,.favorite-flight').count(),0);
  await p.emulateMedia({reducedMotion:'reduce'});
  await star.click();
  assert.equal(await flight.count(),0);
  await p.click('#tabs [data-x=words]');
  await p.click('[data-x=filter][data-v=star]');
  assert.equal(await p.locator('#results .entry').count(),1);
  await p.click('#results [data-x=star]');
  assert.deepEqual(await shelf(),[]);
  assert.equal(await p.locator('#results .entry').count(),0);
}
(async()=>{
  const browser=process.env.TEST_BROWSER==='webkit'?await webkit.launch():
    await chromium.launch({executablePath:process.env.CHROME_BIN});
  try{
    const p=await browser.newPage({viewport:{width:1852,height:1010},reducedMotion:'no-preference'});
    const errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.setDefaultTimeout(7500);
    const target=process.argv[2]||path.resolve(__dirname,'../docs/words/index.html');
    if(!target.startsWith('https://'))await p.route(/^https?:/,route=>route.abort());
    await p.goto(target.startsWith('https://')?target:pathToFileURL(target).href,{timeout:50000});
    await notes(p);
    console.log('Paste, preview, bilingual tables, legacy text, reload and responsive notes OK');
    await favorites(p);
    assert.deepEqual(errors,[]);
    console.log('Star flight to word list, cancel, phone, reduced motion and saved favorites OK');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
