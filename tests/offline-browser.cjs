const {compose}=require('./comment-helper.cjs');
// Run with node tests/offline-browser.cjs [https://.../english/]. No real
// account or profile. Test offline reloads, real playback, and file integrity.
const {chromium,webkit}=require('playwright');
const path=require('node:path');
const http=require('node:http');
const {once}=require('node:events');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {pathToFileURL}=require('node:url');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../docs');
const types={'.html':'text/html;charset=utf-8','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json'};
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,name.slice('/english/'.length)+(name.endsWith('/')?'index.html':''));
  if (!name.startsWith('/english/') || !file.startsWith(root+'/') || !fs.existsSync(file)) {
    res.writeHead(404);res.end();return;
  }
  res.setHeader('content-type',types[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
async function digest(file){
  const hash=createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function play(p,k) {
  const selector=k==='kk'?'button.tile[data-val="14"]':'.sample .read-line';
  await p.click(selector,{timeout:10000});
  await p.waitForFunction(()=>player.currentTime>0 && player.readyState>=2,null,{timeout:10000});
}
async function extended(p) {
  const count=await p.evaluate(()=>{
    stop();
    const [item]=senseData.samples.filter(x=>x[2]>=B.length);
    if(!item)throw Error('Missing extra recordings');
    play([item[2]],'line'+item[2],1);
    return senseData.packs.length;
  });
  await p.waitForFunction(()=>clipNow>=B.length && player.currentTime>0 && player.readyState>=2,null,{timeout:15000});
  await p.evaluate(()=>stop());
  console.log('Additional example plays offline.', count, 'packs');
}
(async()=>{
  let url=process.argv[2];
  if(!url){
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    url='http://127.0.0.1:'+server.address().port+'/english/';
  }
  const b=process.env.TEST_BROWSER==='webkit'?await webkit.launch():await chromium.launch({executablePath:process.env.CHROME_BIN});
  try {
    const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    ctx.setDefaultTimeout(14000);
    const errors=[];
    ctx.on('page',p=>p.on('pageerror',err=>errors.push(err.message)));
    const online=await ctx.newPage();
    await online.goto(url);
    const v=Math.random().toString(36).slice(2);
    const files={};
    for (const kind of ['kk','words']) {
      const expected=require(path.join(root,kind,'offline/manifest.json'));
      await online.goto(url+kind+'/?v='+v);
      await online.click('.offline-open');
      await online.waitForSelector('.offline-dialog button[aria-pressed=true][data-lesson='+kind+']');
      const save=online.locator('.offline-install');
      await save.click();
      await online.waitForFunction(()=>!document.querySelector('.offline-install').disabled,null,{timeout:360000});
      assert.match(await online.locator('.offline-state').textContent(),/已保存，可离线/);
      console.log(kind, 'ready for offline use');
      const ready=online.waitForEvent('download',{timeout:120000});
      await online.click('.offline-file');
      const download=await ready;
      files[kind]=await download.path();
      assert.equal(await digest(files[kind]),expected.sha256);
      console.log(kind,'download matches standalone HTML',download.suggestedFilename(),expected.size);
      await online.click('.offline-dialog .sync-close');
    }
    await online.close();
    // Stop the server completely to simulate an unreachable site while the
    // device has Wi-Fi. For hosted runs we can only cut off the browser.
    if(server.listening) {
      server.close();
      server.closeAllConnections();
    } else await ctx.setOffline(true);
    const p=await ctx.newPage();
    await p.goto(url+'?v=offline');
    const {catalog}=await import('../src/catalog.mjs');
    assert.equal(await p.locator('#word-total').textContent(),String(catalog.words));
    for (const kind of ['words','kk']) {
      await p.goto(url+kind+'/?v=offline');
      const media=await p.evaluate(async kind=>{
        const clips=kind==='words'?B:Object.values(AUDIO).map(a=>a.url);
        for (const i of [0, Math.floor(clips.length/2),clips.length-1]){
          const src=clips[i];
          const response=await fetch(src);
          const data=await response.arrayBuffer();
          const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
          if(!src.includes(hash.slice(2,22)))throw Error('wrong recording '+src);
          const part=await fetch(src,{headers:{Range:'bytes=0-1'}});
          if(part.status!==206 || part.headers.get('Content-Range')!=='bytes 0-1/'+data.byteLength || (await part.arrayBuffer()).byteLength!==2)throw Error('bad range');
        }
        return clips.length;
      },kind);
      await play(p,kind);
      if(kind==='words'){
        await extended(p);
        await compose(p);
        await p.fill('#note-editor','离线测试');
        await p.click('#note-form [type=submit]');
        await p.reload();
        assert.equal(await p.locator('.note-item .source-text').textContent(),await p.locator('.banner h2').textContent());
        assert.equal(await p.locator('.note-item p').textContent(),'离线测试');
      }else{
        await p.click('#mini [data-do=open]');
        await p.click('#deck [data-do=know]');
        await p.reload();
        assert.ok(await p.evaluate(()=>Study.read('kk').known.includes('14')));
      }
      console.log(kind,'fresh offline navigation, playback, audio ranges and progress OK',media);
      const file=await ctx.newPage();
      // Playwright's temporary downloads have no extension.
      const copy=files[kind]+'.html';
      fs.copyFileSync(files[kind],copy);
      try {
        await file.goto(pathToFileURL(copy).href,{timeout:120000});
        assert.equal(await file.locator('[data-sync]').count(),0);
        await play(file,kind);
        if(kind==='words')await extended(file);
        console.log(kind,'downloaded HTML opens and plays offline');
      } finally {await file.close();fs.unlinkSync(copy)}
    }
    await p.click('.offline-open');
    p.once('dialog',d=>d.accept());
    await p.click('.offline-delete');
    await p.waitForFunction(()=>document.querySelector('.offline-delete').hidden);
    assert.ok(await p.evaluate(()=>Study.read('kk').known.includes('14')));
    await p.goto(url+'words/');
    assert.equal(await p.locator('.note-item p').textContent(),'离线测试');
    assert.deepEqual(errors,[]);
  } finally {await b.close()}
})().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>server.close());
