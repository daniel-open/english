// Download a standalone file, or keep the same site's player and account
// storage available when the network is down. Neither carries user data.
const base = new URL('./', document.currentScript.src).href;
const prefix = 'english-offline-v1:' + base;
const size = n => (n / 1048576).toFixed(n < 32 * 1048576 ? 1 : 0) + ' MB';
const folder = kind => base + kind + '/offline/';
const snapshot = (name, hash) => base + name + '?saved=' + hash;
const sum = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  byte => byte.toString(16).padStart(2,'0')).join('');

async function request(url, signal) {
  const response = await fetch(url,{signal, credentials:'omit',cache:'no-store'});
  if (!response.ok) throw Error('HTTP ' + response.status);
  return response;
}
async function verified(url, expected, signal, compressed=false) {
  for (let attempt=0; ; attempt++) {
    try {
      const file = await request(url,signal);
      const body = compressed ? file.body.pipeThrough(new DecompressionStream('gzip')) : file.body;
      const bytes = await new Response(body).arrayBuffer();
      if (!(await sum(bytes)).startsWith(expected)) throw Error('File changed');
      return new Blob([bytes], {type:compressed ? 'application/octet-stream' : file.headers.get('Content-Type')});
    } catch (e) {
      if (attempt || signal.aborted || !navigator.onLine) throw e;
    }
  }
}
async function saved(kind) {
  if (!window.caches || !await caches.has(prefix + kind)) return {};
  const cache = await caches.open(prefix + kind);
  const marker = await cache.match(folder(kind) + 'active');
  return {cache, manifest:await marker?.json()};
}

async function prepare(kind, install, signal, progress) {
  const root = folder(kind);
  let {cache, manifest:previous} = await saved(kind).catch(() => ({}));
  let manifest;
  if (!install && previous && !navigator.onLine) manifest=previous;
  else {
    try { manifest=await (await request(root + 'manifest.json',signal)).json(); }
    catch (e) {
      if (install || !previous || signal.aborted) throw e;
      manifest=previous;
    }
  }
  if (install) {
    const registration = await navigator.serviceWorker.register(base + 'offline-worker.js',{scope:base});
    await navigator.serviceWorker.ready;
    if (!registration.active) throw Error('Worker not active');
    cache ||= await caches.open(prefix + kind);
  }
  const keys = new Set([root+'active']);
  const output = [];
  let done=0;
  async function part(url, key, hash, compressed=false) {
    if (signal.aborted) throw signal.reason;
    keys.add(key);
    const hit = await cache?.match(key);
    if (hit) return await hit.blob();
    const file = await verified(url,hash,signal,compressed);
    if (signal.aborted) throw signal.reason;
    if (install) await cache.put(key,new Response(file));
    return file;
  }
  const total=manifest.blocks.length + (install ? 1 + Object.keys(manifest.shell).length : 0);
  progress(0,total);
  // A small fixed batch limits memory use on phones and keeps file order.
  for (let i=0; i<manifest.blocks.length; i+=3) {
    const batch=manifest.blocks.slice(i,i+3);
    const files=await Promise.all(batch.map(async ([hash,length])=>{
      const file=await part(root + hash.slice(0,24) + '.bin',root + hash,hash,true);
      if (file.size !== length) throw Error('Incomplete file');
      return file;
    }));
    if (!install) output.push(...files);
    done+=batch.length;
    progress(done,total);
  }
  if (!install) {
    const html = new Blob(output,{type:'text/html;charset=utf-8'});
    if (html.size !== manifest.size) throw Error('Incomplete HTML');
    return html;
  }
  await part(root+manifest.index,root+manifest.index,manifest.index.slice(6,22));
  progress(++done,total);
  for (const [path,hash] of Object.entries(manifest.shell)) {
    await part(base+path+'?v='+hash.slice(0,12),snapshot(path,hash),hash);
    progress(++done,total);
  }
  // Publish last so a failed update leaves the last working version intact.
  if (signal.aborted) throw signal.reason;
  await cache.put(root+'active',new Response(JSON.stringify(manifest)));
  for (const key of await cache.keys()) if (!keys.has(key.url)) await cache.delete(key);
}

export function offlineMenu(mount,course,catalog) {
  const launch = document.createElement('button');
  launch.type='button';
  launch.className='offline-open';
  launch.title='离线学习';
  launch.setAttribute('aria-label','离线学习');
  launch.setAttribute('aria-haspopup','dialog');
  launch.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/></svg><span>离线</span>';
  mount.before(launch);
  launch.onclick=()=>{
    const dialog=document.createElement('dialog');
    dialog.className='sync-dialog offline-dialog';
    dialog.setAttribute('aria-labelledby','offline-title');
    dialog.innerHTML=`
      <div class="sync-bar"><h2 id="offline-title" tabindex="-1" autofocus>离线学习</h2><button class="sync-btn sync-close" aria-label="关闭离线学习">×</button></div>
      <div class="offline-tabs"><button data-lesson="words">词汇 ${catalog.words}</button><button data-lesson="kk">KK 音标</button></div>
      <div class="sync-body">
        <p class="offline-state" role="status"></p>
        <section>
          <h3>在这台设备上学</h3>
          <p>首次保存请保持联网。完成后，用同一浏览器打开原网址就能听录音、做练习。已登录的进度和笔记会在联网后同步。</p>
          <button class="sync-btn sync-primary offline-install">保存到本机</button>
        </section>
        <section>
          <h3>传到另一台设备</h3>
          <p>单个 HTML 文件包含课程和录音。可用隔空投送或数据线传到手机，用支持脚本的浏览器打开。文件版的进度单独保存在本机。</p>
          <button class="sync-btn offline-file">下载 HTML</button>
          <a class="offline-link" hidden>保存 HTML 文件</a>
        </section>
        <progress value="0" max="1" hidden aria-label="离线文件准备进度"></progress>
        <button class="sync-btn offline-cancel" hidden>取消</button>
        <button class="offline-delete" hidden>移除离线课程</button>
      </div>`;
    const q=s=>dialog.querySelector(s), tabs=[...dialog.querySelectorAll('[data-lesson]')];
    const message=q('.offline-state'), bar=q('progress'), save=q('.offline-install'), file=q('.offline-file');
    const cancel=q('.offline-cancel'), remove=q('.offline-delete'), link=q('.offline-link');
    const canCache=!!(navigator.serviceWorker && window.caches);
    let kind=course==='kk'?'kk':'words', running, number=0;
    function clearLink() {
      if(link.href) URL.revokeObjectURL(link.href);
      link.removeAttribute('href');
      link.hidden=true;
    }
    function busy(value) {
      bar.hidden=cancel.hidden=!value;
      for(const button of [file,remove,...tabs]) button.disabled=value;
      save.disabled=value || !canCache;
    }
    async function select(selected) {
      const id=++number;
      kind=selected;
      message.classList.remove('sync-error');
      clearLink();
      for(const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.lesson===kind));
      busy(false);
      save.textContent='保存到本机';
      remove.hidden=true;
      file.textContent='下载 HTML';
      message.textContent='含整套录音，建议使用 Wi-Fi。';
      const {cache,manifest}=await saved(kind).catch(()=>({}));
      if (id!==number || running) return;
      remove.hidden=!cache;
      if(manifest) {
        save.textContent='更新离线课程';
        message.textContent='已保存，可离线学习。清除网站数据后需重新保存。';
      } else if(!canCache) message.textContent='此浏览器无法保存网页，可下载 HTML 文件。';
      else if(cache) message.textContent='上次保存未完成，点「保存到本机」继续。';
      let meta=manifest;
      if(navigator.onLine) {
        try{meta=await (await request(folder(kind)+'manifest.json')).json()}catch{}
      }
      if(id!==number || running || !meta) return;
      file.textContent='下载 HTML · '+size(meta.size);
      if(!manifest && !cache && canCache) {
        message.textContent='含整套录音，下载约 '+size(meta.blocks.reduce((n,b)=>n+b[2],0))+'，建议使用 Wi-Fi。';
      }
      if(manifest && meta.version!==manifest.version) message.textContent='本机已有离线课程，可更新到新版。';
    }
    async function start(install) {
      if(running) return;
      ++number;
      clearLink();
      running=new AbortController();
      message.classList.remove('sync-error');
      busy(true);
      bar.value=0;
      message.textContent='正在准备，请保持页面打开…';
      try {
        const html=await prepare(kind,install,running.signal,(done,total)=>{
          bar.max=total;bar.value=done;
          message.textContent=(install?'保存课程':'准备 HTML')+' · '+Math.floor(100*done/total)+'%';
        });
        if(install) {
          message.textContent='已保存，可离线学习。请用这个浏览器打开原网址。';
          save.textContent='更新离线课程';
          remove.hidden=false;
        } else {
          link.download=(kind==='words'?'美式英语'+catalog.words+'词':'KK音标')+'-离线版.html';
          link.href=URL.createObjectURL(html);
          link.hidden=false;
          message.textContent='文件已准备好。若未自动下载，请点「保存 HTML 文件」。';
          link.click();
        }
      } catch(e) {
        if(running.signal.aborted) message.textContent='已取消。';
        else if(e.name==='QuotaExceededError') message.textContent='本机空间不足，腾出空间后再试。';
        else if(!window.DecompressionStream) message.textContent='当前浏览器无法解压课程，请换用新版浏览器。';
        else message.textContent='未完成。请检查网络和可用空间后重试，已保存的内容会保留。';
        if(!running.signal.aborted) message.classList.add('sync-error');
        running.abort();
        if(install && canCache) remove.hidden=!(await caches.has(prefix+kind).catch(()=>false));
      } finally {
        running=null;
        busy(false);
      }
    }
    save.onclick=()=>start(true);
    file.onclick=()=>start(false);
    cancel.onclick=()=>running?.abort();
    remove.onclick=async()=>{
      if (!confirm('移除这门课的离线文件？保留学习进度和笔记。')) return;
      await caches.delete(prefix+kind);
      await select(kind);
    };
    q('.sync-close').onclick=()=>dialog.close();
    for(const tab of tabs) tab.onclick=()=>select(tab.dataset.lesson);
    dialog.onclose=()=>{
      ++number;
      running?.abort();
      // Let the browser finish opening the blob even if the user closes immediately.
      setTimeout(clearLink,30000);
      dialog.remove();
    };
    document.body.append(dialog);
    dialog.showModal();
    select(kind);
  };
}
