const {compose}=require('./comment-helper.cjs');
// Fresh browser contexts, in-memory OAuth and REST fixtures. No live accounts.
const path=require('node:path');
const root=path.resolve(__dirname,'../docs');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
// Some Chromium versions follow a 302 outside the original intercepted
// request. Serve the same local fixture at that callback as well.
const {createServer}=require('node:http');
const {readFileSync}=require('node:fs');
const callback=createServer((req,res)=>{
 if(req.method!=='GET'||!/^\/english\/\?code=mock[01]$/.test(req.url))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(readFileSync(path.join(root,'index.html')));
});
let host;
const cloud='https://zfqfzudwssdpuahmwuas.supabase.co';
const rows={},errors=[],events=[];
const accounts=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
function session(who){
 return {user:{id:accounts[who],aud:'authenticated',role:'authenticated',app_metadata:{provider:'github'},user_metadata:{user_name:'sample'+who}},access_token:'testtoken'+who,provider_token:'not-for-local-storage',refresh_token:'no-secret',expires_at:Math.floor(Date.now()/1000)+3600, token_type:'bearer',expires_in:3600}
}
const oldKK={known:['3','4'],saved:['4'],last:'4',speed:.8,missed:[0,143]};
const oldW={v:1,h:{12:{s:'k',lv:2,d:20000,due:20003}},at:11,star:[0,12],speed:1,sentenceSpeed:.65,repeat:3,goal:30,cover:'en',hidden:false,guides:true};
const css='.sync-pill';
const sync=async p=>{await p.waitForSelector('.sync-pill[data-phase="done"]');await p.waitForTimeout(100)};
const act=async (p,t)=>p.getByText(t,{exact:true}).click();
const load=async(p,path='')=>{await p.goto(host+path);await sync(p)};
const summary=async p=>p.locator('.course strong').allTextContents();
const get=async (p,k)=>p.evaluate(kind=>Study.read(kind),k);
async function device(browser,w,who=0){
 const ctx=await browser.newContext({viewport:{width:w,height:850}});
 let id=who;
 await ctx.route('**/*',async route=>{
  const url=route.request().url();
  if(!url.startsWith(host))return route.abort();
  const pathname=new URL(url).pathname.slice('/english/'.length);
  const target=path.resolve(root,pathname||'.',pathname===''||pathname.endsWith('/')?'index.html':'');
  if(!target.startsWith(root+path.sep))return route.abort();
  return route.fulfill({path:target});
 });
 await ctx.route(cloud+'/**',async route=>{
  try{
   const req=route.request(),u=new URL(req.url()),q=u.searchParams,path=u.pathname;
   const reply=(obj,status=200)=>route.fulfill({status,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(obj)});
   if(path==='/auth/v1/authorize'){
    assert.equal(q.get('provider'),'github');
    assert.equal(q.get('redirect_to'),'https://daniel-open.github.io/english/');
    assert.equal(q.get('code_challenge_method').toLowerCase(),'s256');
    assert.ok(q.get('code_challenge')?.length>20);
    assert.equal(q.get('scopes'),'user:email');
    return route.fulfill({status:302,headers:{location:host+'?code=mock'+id},body:''})
   }
   if(path==='/auth/v1/token'){
    const b=req.postDataJSON();assert.equal(b.auth_code,'mock'+id);
    assert.ok(b.code_verifier.length>30);
    return reply(session(id));
   }
   if(path==='/auth/v1/logout')return reply({});
   assert.equal(path,'/rest/v1/learning_progress');
   const who=accounts[['Bearer testtoken0','Bearer testtoken1'].indexOf(req.headers()['authorization'])];
   assert.ok(who);events.push(req.method());
   const all=rows[who]??={};
   if(req.method()!=='POST')assert.equal(q.get('owner_id'),'eq.'+who);
   if(req.method()==='GET'){
    const k=q.get('course')?.slice(3);
    return reply(k?(all[k]?[all[k]]:[]):Object.entries(all).map(([course,r])=>({course,version:r.version})));
   }
   const b=req.postDataJSON();
   const k=b.course||q.get('course')?.slice(3);
   if(req.method()==='POST'){
    assert.equal(b.owner_id,who);if(all[k])return reply({message:'already exists'},409)
   }else{
    assert.equal(req.method(),'PATCH');
    if(+q.get('version').slice(3)!==all[k]?.version)return reply([]);
   }
   assert.equal(b.version,(all[k]?.version||0)+1);
   for(const [key,pair] of Object.entries(b.payload)){
    if(key.startsWith('h.')&&pair[1]){const {d,s,due,lv}=pair[1];pair[1]={d,s,lv,due}}
   }
   all[k]={version:b.version,payload:b.payload};
   return reply([{version:b.version}],req.method()==='POST'?201:200)
  }catch(e){errors.push(e.message);await route.abort()}
 });
 const page=async()=>{
  const p=await ctx.newPage();p.setDefaultTimeout(6200);p.on('pageerror',err=>errors.push(err.message));
  return p;
 };
 return {ctx,page,p:await page(),switchTo:n=>id=n}
}
async function sign(p,who){
 await p.click(css);await act(p,'用 GitHub 继续');
 await p.waitForSelector('.sync-pill[data-phase=done] span',{state:'attached'});
 await p.waitForFunction(user=>document.querySelector('.sync-pill span')?.textContent===user,'sample'+who);
 await sync(p);
 assert.ok(await p.evaluate(()=>!localStorage.getItem('english.v2.auth').includes('provider_token')&&!Object.keys(localStorage).some(k=>k.endsWith('-code-verifier'))));
}
(async()=>{
 await new Promise((ok,fail)=>callback.once('error',fail).listen(0,'127.0.0.1',ok));
 host='http://127.0.0.1:'+callback.address().port+'/english/';
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 try{
 const a=await device(browser,1300),b=await device(browser,390);const p=a.p,m=b.p;
 await load(p);
 await p.evaluate(([kk,words])=>{localStorage.setItem('kk.private.lai.1',JSON.stringify(kk));localStorage.setItem('american3000.v1',JSON.stringify(words))},[oldKK,oldW]);
 await load(p);
 assert.deepEqual(await summary(p),['2','1']);
 assert.equal(events.length,0);
 await sign(p,0);
 console.log('PKCE and legacy guest',await summary(p),await p.locator('.sync-dialog h2').textContent());
 assert.deepEqual(rows[accounts[0]],{});
 await act(p,'暂不合并');assert.deepEqual(await summary(p),['0','0']);
 await p.click(css);await act(p,'合并本机进度');
 await act(p,'合并到当前账号');await sync(p);
 assert.deepEqual(await summary(p),['2','1']);
 assert.equal(rows[accounts[0]].kk.version,1);assert.equal(rows[accounts[0]].words.version,1);
 assert.equal(rows[accounts[0]].words.payload.sentenceSpeed[1],.65);
 assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('american3000.v1')).at),11);
 await p.click('.sync-close');
 await load(m,'words/');await sign(m,0);assert.equal(new URL(m.url()).pathname,'/english/words/');
 assert.equal(await m.inputValue('#sentenceSpeed'),'0.65');
 assert.deepEqual(await get(m,'words'),oldW);assert.deepEqual(await get(m,'kk'),oldKK);
 await m.click('[data-x=rate][data-v=k]');await sync(m);
 assert.equal(rows[accounts[0]].words.version,2);
 assert.equal(rows[accounts[0]].words.payload['sense.11'][1][0],'k');
 await p.click(css);await act(p,'立即同步');await sync(p);await p.click('.sync-close');
 assert.deepEqual(await summary(p),['2','2']);
 assert.equal((await get(p,'words')).senses[11][0],'k');
 console.log('mobile reads .65×, updates word, desktop pulls OK');
 await load(p,'kk/');await p.click('button.tile[data-val="14"]');await p.click('#deck [data-do=know]');await sync(p);
 await load(m,'kk/');assert.ok((await get(m,'kk')).known.includes('14'));
 console.log('KK cross device OK');
 await load(p,'words/');await load(m,'words/');
 await b.ctx.setOffline(true);
 await m.click('[data-x=rate][data-v=m]');await m.waitForSelector('.sync-pill[data-phase=error]');
 await p.click('button[data-x=sel][data-v="15"]');await p.click('[data-x=rate][data-v=k]');await sync(p);
 await b.ctx.setOffline(false);await sync(m);
 await load(p);const sw=await get(p,'words');
 assert.ok(sw.h[12].s==='m' && sw.h[15].s==='k');assert.equal(Object.keys(sw.h).length,3);
 console.log('offline merge OK',await summary(p));
 // The two clients are on the same word. Changes are keyed by note, including
 // when the second client is offline and when one entry is removed later.
 await load(p,'words/');await load(m,'words/');
 const noteList=page=>page.locator('.note-item p').allTextContents();
 const addNote=async(page,text)=>{
   if(!await page.locator('#note-editor').count())await compose(page);
   assert.equal(await page.locator('.note-mode').textContent(),'随账号同步');
   await page.fill('#note-editor',text);await page.click('#note-form [type=submit]');
 };
 assert.equal(await p.locator('#note-editor').count(),0);
 await b.ctx.setOffline(true);
 await addNote(m,'手机离线');await m.waitForSelector('.sync-pill[data-phase=error]');
 await addNote(p,'电脑');await sync(p);
 await b.ctx.setOffline(false);await sync(m);
 await load(p,'words/');
 assert.deepEqual((await noteList(p)).sort(),['手机离线','电脑']);
 assert.deepEqual((await noteList(m)).sort(),['手机离线','电脑']);
 await p.locator('.note-item').filter({hasText:'电脑'}).locator('[data-note=edit]').click();
 await addNote(p,'电脑修改');await sync(p);
 await compose(m);
 await m.fill('#note-editor','未提交的草稿');
 await m.keyboard.press('Escape');
 await m.click(css);await act(m,'立即同步');await sync(m);await m.click('.sync-close');
 await compose(m);
 assert.equal(await m.inputValue('#note-editor'),'未提交的草稿');
 await m.keyboard.press('Escape');
 assert.equal(await m.locator('.note-item [data-note=locate]').count(),2);
 assert.deepEqual((await noteList(m)).sort(),['手机离线','电脑修改']);
 await m.locator('.note-item').filter({hasText:'手机离线'}).locator('[data-note=remove]').click();
 await m.getByRole('alertdialog').getByRole('button',{name:'删除',exact:true}).click();
 await m.locator('.note-confirm').waitFor({state:'detached'});await sync(m);
 await load(p,'words/');assert.deepEqual(await noteList(p),['电脑修改']);
 await load(p);
 console.log('Private note merge, edit, delete, unsaved draft and offline recovery OK');
 const tab=await a.page();await load(tab,'kk/');
 await p.click(css);await act(p,'退出登录');
 await p.waitForFunction(()=>document.querySelector('.sync-pill span')?.textContent==='GitHub 登录');
 await tab.waitForFunction(()=>document.querySelector('.sync-pill span')?.textContent==='GitHub 登录');
 assert.deepEqual(await summary(p),['0','0']);assert.equal(await get(tab,'kk'),null);
 a.switchTo(1);await sign(p,1);assert.deepEqual(await summary(p),['0','0']);assert.equal(await p.locator('.sync-dialog').isVisible(),false);
 await load(p,'words/');
 assert.deepEqual(await noteList(p),[]);assert.equal((await get(p,'words')).notes,undefined);
 await addNote(p,'仅第二个账号');await sync(p);
 await p.click('[data-x=rate][data-v=n]');await sync(p);
 assert.equal(rows[accounts[1]].words.payload['h.0'][1].s,'n');
 assert.equal(rows[accounts[1]].words.payload['sense.0'][1][0],'n');
 assert.equal(rows[accounts[1]].words.payload['sense.11'],undefined);
 assert.equal(rows[accounts[0]].words.payload['sense.0'],undefined);
 assert.equal(rows[accounts[0]].words.payload['h.0'],undefined);
 console.log('account switch/logout in two tabs OK');
 await load(p,'words/#progress');assert.ok(await p.isVisible('#modal'));
 const imp={...oldW,h:{1:{s:'m',lv:0,d:20000,due:20001}}};
 await p.locator('#importer').setInputFiles({name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(imp))});
 await act(p,'确认合并');await sync(p);assert.equal(Object.keys((await get(p,'words')).h).length,2);
 assert.deepEqual(Object.values((await get(p,'words')).notes).map(n=>n[2]),['仅第二个账号']);
 console.log('old JSON import union OK');
 await p.click(css);await act(p,'退出登录');
 await p.waitForFunction(()=>document.querySelector('.sync-pill span')?.textContent==='GitHub 登录');
 a.switchTo(0);await sign(p,0);assert.equal(Object.keys((await get(p,'words')).h).length,3);
 assert.deepEqual(errors,[]);
 console.log('relogin OK',events.length,'requests, errors',errors.length);
 await load(p,'words/');
 assert.deepEqual(await noteList(p),['电脑修改']);
 assert.deepEqual(Object.values((await get(p,'words')).notes).map(n=>n[2]),['电脑修改']);
 const last=await p.evaluate(()=>Study.catalog.words-1);
 await p.click('.list [data-x=groups]');
 await p.selectOption('#grange',await p.locator('#grange option').last().getAttribute('value'));
 await p.locator('.gp').last().click();
 await p.locator('.wlist .wbtn').last().click();
 await p.click('[data-x=rate][data-v=k]');await sync(p);
 await load(m,'words/');
 const expanded=await get(m,'words');
 assert.equal(expanded.h[last].s,'k');
 assert.equal(expanded.h[12].s,'m');
 assert.equal(expanded.h[15].s,'k');
 assert.equal(rows[accounts[1]].words.payload['h.'+last],undefined);
 assert.deepEqual(errors,[]);
 console.log('Expanded vocabulary and legacy marks synchronized without crossing accounts');
 }finally{await browser.close()}
})().catch(err=>{console.error(err.stack?.slice(0,800),'errors',errors.slice(0,4));process.exitCode=1}).finally(()=>callback.close());
