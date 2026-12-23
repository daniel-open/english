import {offlineMenu} from './offline.mjs';
import {session,authKey,endpoint,login,logout,finishLogin,loginReturn} from './cloud.mjs';
import {createStore} from './store.mjs';
import {catalog} from './catalog.mjs';
import {guestSlot} from './progress.mjs';

const kind=document.body.dataset.course;
const active=session()?.user;
const owner=active?.id||null;
const username=String(active?.user_metadata?.user_name || active?.user_metadata?.preferred_username || 'GitHub').slice(0,40);
const mount=document.querySelector('[data-sync]');
let storage=null;
try{
  storage=localStorage;
  storage.getItem(guestSlot);
}catch{storage=null}
try{
  storage?.setItem('english.v2.check','1');
  storage?.removeItem('english.v2.check');
}catch{}
let leaving=false;
function remount(){
  if(leaving)return;
  leaving=true;
  document.documentElement.style.visibility='hidden';
  location.reload();
}
function guard(){
  if(leaving || (session()?.user?.id||null)!==owner ||
      (!owner && storage && (storage.getItem(guestSlot)||'')!==store.slot)){
    remount();
    throw Error('Account changed');
  }
}
let timer,running=null,refresh=false,ready=false,busy=false,message='',warning=false;
const store=createStore(storage,owner,guard,()=>schedule(500));
const synchronize=owner?endpoint(owner,guard):null;
window.Study={catalog,signedIn:!!owner,read:store.read,save:store.save,listen:store.listen};
const dialog=document.createElement('dialog');
dialog.className='sync-dialog';
dialog.setAttribute('aria-labelledby','sync-title');
document.body.append(dialog);
const github='<svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="currentColor"><path d="M12 .7a11.6 11.6 0 0 0-3.66 22.6c.58.1.79-.25.79-.56v-2.18c-3.22.7-3.9-1.37-3.9-1.37-.52-1.33-1.29-1.69-1.29-1.69-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.2 1.77 1.2 1.04 1.77 2.71 1.26 3.38.96.1-.75.4-1.26.74-1.55-2.57-.29-5.28-1.28-5.28-5.73 0-1.27.46-2.3 1.2-3.12-.12-.29-.52-1.48.12-3.08 0 0 .98-.31 3.19 1.19a11.1 11.1 0 0 1 5.82 0c2.21-1.5 3.18-1.19 3.18-1.19.64 1.6.24 2.79.12 3.08a4.49 4.49 0 0 1 1.2 3.12c0 4.46-2.7 5.43-5.29 5.72.42.36.79 1.07.79 2.16v3.19c0 .31.21.67.8.56A11.6 11.6 0 0 0 12 .7Z"/></svg>';
mount.innerHTML='<button class="sync-pill" type="button" aria-haspopup="dialog">'+github+'<span></span><i hidden></i></button>';
const trigger=mount.querySelector('button');
offlineMenu(mount,kind,catalog);
trigger.querySelector('span').textContent=owner?username:'GitHub 登录';
trigger.querySelector('i').hidden=!owner;
function status(text,problem=false){
  message=text;warning=problem;
  const title=(owner?'@'+username+' · ':'GitHub 登录 · ')+text;
  trigger.setAttribute('aria-label',title);
  trigger.title=title;
  trigger.dataset.phase=problem?'error':(busy||(owner&&!ready)||store.dirty()?'pending':'done');
  const line=dialog.querySelector('.sync-status');
  if(line){line.textContent=text;line.classList.toggle('sync-error',problem)}
}
function element(tag,text,cls=''){
  const el=document.createElement(tag);
  el.textContent=text;
  if(cls)el.className=cls;
  return el;
}
function action(label,fn,cls=''){
  const el=element('button',label,'sync-btn '+cls);
  el.type='button';
  el.onclick=async()=>{
    el.disabled=true;
    try{guard();await fn()}catch{status('操作没有完成，已保留本机记录。请重试。',true)}
    finally{el.disabled=false}
  };
  return el;
}
function summary(records){
  return 'KK 已掌握 '+(records?.kk?.known?.length||0)+' 个 · 词汇已学 '+Object.keys(records?.words?.h||{}).length+' 个 · 笔记 '+Object.keys(records?.words?.notes||{}).length+' 条';
}
function download(data,name){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
function display(mode='account'){
  const merge=mode==='merge',exit=mode==='exit',loginError=mode==='error';
  dialog.replaceChildren();
  const bar=element('div','','sync-bar');
  const header=element('h2',merge?'合并这台设备的进度？':exit?'退出当前账号？':owner?'学习账号':loginError?'登录未完成':'用 GitHub 登录');
  header.id='sync-title';
  header.tabIndex=-1;
  header.autofocus=true;
  const close=action('×',()=>dialog.close(),'sync-close');
  close.setAttribute('aria-label','关闭账号窗口');
  bar.append(header,close);
  const body=element('div','','sync-body');
  dialog.append(bar,body);
  const line=element('p',message,'sync-status'+(warning?' sync-error':''));
  line.setAttribute('role','status');
  if(owner){
    body.append(element('strong','@'+username,'sync-name'));
    if(merge){
      body.append(element('p','当前账号'),element('b',summary({kk:store.current('kk'),words:store.current('words')})),
        element('p','本机未登录时的记录'),element('b',summary(store.guestInfo())),
        element('p','只合并你自己的记录。已有的学习记录、笔记和收藏会保留，同一单词按较新的学习日期合并。合并前会在本机备份。'),line,
        action('合并到当前账号',async()=>{
          await sync(true);
          if(!ready||warning)return;
          guard();
          store.mergeGuest();
          display();
          await sync(false);
        },'sync-primary'),
        action('暂不合并',()=>dialog.close()));
    }else if(exit){
      body.append(element('p','还有未上传的进度。退出后会保留在这台设备上，下次用同一账号登录时再同步。'),
        action('继续学习',()=>display(),'sync-primary'),action('仍然退出',signOut));
    }else{
      body.append(element('b',summary({kk:store.current('kk'),words:store.current('words')})),line,
        action('立即同步',async()=>{await sync(true);if(dialog.open)display()},'sync-primary'));
      if(store.guestInfo())body.append(action('合并本机进度',()=>display('merge')));
      const backup=store.backup();
      if(backup?.records?.words)body.append(action('下载合并前的词汇备份',()=>download(backup.records.words,'美式英语'+catalog.words+'词-合并前')));
      if(backup?.records?.kk)body.append(action('下载合并前的音标备份',()=>download(backup.records.kk,'KK音标-合并前')));
      body.append(action('退出登录',async()=>{
        await sync(true);
        if(store.dirty())return display('exit');
        await signOut();
      },'sync-logout'));
    }
  }else{
    body.append(element('p','在手机和电脑上登录同一个 GitHub 账号，接着练音标、学单词。'),
      element('p','未登录时，进度只存在此浏览器。登录后可以选择是否合并旧记录。录音不会上传。'),line);
    if(storage)body.append(action('用 GitHub 继续',async()=>{
      status('正在前往 GitHub…');
      await login(kind);
    },'sync-primary'));
    body.append(action('继续在本机学习',()=>dialog.close()));
  }
  if(!dialog.open)dialog.showModal();
}
async function signOut(){
  guard();
  busy=true;
  try{await logout(owner)}finally{remount()}
}
trigger.addEventListener('click',()=>display());
dialog.addEventListener('click',e=>{
  if(e.target!==dialog)return;
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
});
let retry=3000;
function schedule(delay,pull=false){
  if(!owner||leaving)return;
  clearTimeout(timer);
  if(!pull)status('已保存到本机，等待同步');
  timer=setTimeout(()=>sync(pull),delay);
}
async function sync(pull=true){
  if(!owner||leaving)return;
  if(running){
    refresh=refresh||pull;
    return running;
  }
  clearTimeout(timer);
  busy=true;
  status('正在同步…');
  running=(async()=>{
    try{
      if(!navigator.onLine)throw Error('Offline');
      await synchronize(pull);
      guard();
      store.notify();
      ready=true;
      retry=3000;
      busy=false;
      status(store.dirty()?'已保存到本机，等待同步':'两套课程已同步');
      if(sessionStorage.getItem('english.v2.arrived')===owner){
        sessionStorage.removeItem('english.v2.arrived');
        if(store.guestInfo() && !document.querySelector('dialog[open]'))display('merge');
      }
    }catch{
      busy=false;
      if(leaving)return;
      if((session()?.user?.id||null)!==owner){remount();return}
      status(navigator.onLine?'暂时无法同步，已保留本机记录。稍后自动重试。':'当前离线，联网后会自动同步。',true);
      if(navigator.onLine){
        schedule(retry,true);
        retry=Math.min(retry*2,120000);
      }
    }
  })();
  try{await running}finally{
    running=null;
    if(refresh||(!warning && store.dirty()))schedule(150,refresh);
    refresh=false;
  }
}
window.addEventListener('storage',e=>{
  if(e.key===authKey || e.key===guestSlot || !e.key){
    if((session()?.user?.id||null)!==owner||(!owner && (storage?.getItem(guestSlot)||'')!==store.slot))remount();
  }else if(store.relevant(e.key)){
    store.notify();
    if(owner)store.dirty()?schedule(900):status('两套课程已同步');
  }
});
function resume(){if(!leaving){guard();if(owner)sync()}}
window.addEventListener('online',resume);
window.addEventListener('focus',()=>{if(!document.hidden && !running)resume()});
window.addEventListener('pageshow',e=>{if(e.persisted)resume()});
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden)resume();
  else if(owner && store.dirty())sync(false);
});
window.addEventListener('pagehide',()=>{if(owner && !leaving && store.dirty())sync(false)});
if(owner)setInterval(()=>{if(!document.hidden && navigator.onLine && !running)sync()},60000);

async function start(){
  const url=new URL(location.href);
  const code=url.searchParams.get('code');
  const loginFailed=url.searchParams.has('error')||location.hash.includes('error_description=');
  if(kind==='home'&&(code||loginFailed)){
    history.replaceState(null,'',url.pathname);
    if(sessionStorage.getItem(loginReturn)){
      try{
        status('正在登录…');
        const next=await finishLogin(code);
        leaving=true;
        location.replace(next);
        return;
      }catch{
        status('登录取消或已过期，本机进度仍然保留。',true);
        display('error');
        return;
      }
    }
  }
  if(owner)await sync();
  else status(storage?'当前使用本机进度':'浏览器未允许存储，请开启后再登录。',!storage);
}
start();
