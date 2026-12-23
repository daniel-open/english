import {AuthClient} from '@supabase/auth-js';
import {exchange,readCache,writeCache} from './progress.mjs';

// This key only identifies the public client. The database requires the
// signed user's JWT and applies ownership policies independently of the UI.
const site='https://daniel-open.github.io/english/';
const project='https://zfqfzudwssdpuahmwuas.supabase.co';
const key='sb_publishable_RYw3iY0QH-YUOCxzIrCQfA__WMxEfkl';
export const authKey='english.v2.auth';
export const loginReturn='english.v2.return';
const userKey=authKey+'-code-verifier';
export const session=()=>{
  try{return JSON.parse(localStorage.getItem(authKey)||'null')}catch{return null}
};
// Current auth-js also uses one verifier slot per flow. Keep every slot
// local to the tab that initiated the redirect.
const authStorage=k=>k.startsWith(authKey)&&k.endsWith('-code-verifier')?sessionStorage:localStorage;
const authStore={
  getItem(k){return authStorage(k).getItem(k)},
  setItem(k,v){
    if(authStorage(k)===sessionStorage){sessionStorage.setItem(k,v);return}
    if(k===authKey){
      const s=JSON.parse(v);
      // The app never calls the GitHub API on the user's behalf.
      delete s.provider_token;
      delete s.provider_refresh_token;
      v=JSON.stringify(s);
    }
    localStorage.setItem(k,v);
  },
  removeItem(k){authStorage(k).removeItem(k)}
};
let client;
function auth(){
  return client??=new AuthClient({
    url:project+'/auth/v1',headers:{apikey:key},storage:authStore,storageKey:authKey,
    flowType:'pkce',autoRefreshToken:true,persistSession:true,detectSessionInUrl:false
  });
}
export async function login(course){
  sessionStorage.setItem(loginReturn, course);
  const {error}=await auth().signInWithOAuth({
    provider:'github',options:{redirectTo:site,scopes:'user:email'}
  });
  if(error)throw error;
}

export async function finishLogin(code){
  const destination=sessionStorage.getItem(loginReturn);
  if(!destination || !code || !sessionStorage.getItem(userKey))throw Error('Missing login request');
  const {data,error}=await auth().exchangeCodeForSession(code);
  if(error||!data.user?.id)throw error||Error('Login failed');
  sessionStorage.removeItem(loginReturn);
  sessionStorage.setItem('english.v2.arrived',data.user.id);
  return ['kk','words'].includes(destination)?'./'+destination+'/':'./';
}
export async function logout(owner){
  if(session()?.user?.id!==owner)return;
  try{
    await Promise.race([
      auth().signOut({scope:'local'}),
      new Promise(resolve=>setTimeout(resolve,3500))
    ]);
  }finally{
    // Sign out the current browser even if the device has gone offline.
    if(session()?.user?.id===owner)localStorage.removeItem(authKey);
    sessionStorage.removeItem(loginReturn);
    for(const k of Object.keys(sessionStorage)){
      if(authStorage(k)===sessionStorage)sessionStorage.removeItem(k);
    }
    sessionStorage.removeItem('english.v2.arrived');
  }
}

export function endpoint(owner,check){
  const read=kind=>readCache(localStorage,owner,kind);
  function write(kind,row){check();writeCache(localStorage,owner,kind,row)}
  async function query(filter,method='GET',body){
    check();
    const {data,error}=await auth().getSession();
    const user=data.session?.user;
    if(error || !user || user.id!==owner)throw Error('Session changed');
    check();
    const timeout=new AbortController();
    const timer=setTimeout(()=>timeout.abort(),12000);
    try{
      const response=await fetch(project+'/rest/v1/learning_progress?'+filter,{
        method,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
        keepalive:!!body && document.hidden && JSON.stringify(body).length<60000,
        headers:{apikey:key,Authorization:'Bearer '+data.session.access_token,
          ...(body?{'Content-Type':'application/json',Prefer:'return=representation'}:{})},
        body:body?JSON.stringify(body):undefined,signal:timeout.signal
      });
      check();
      if(response.status===409 && method==='POST')return [];
      if(!response.ok)throw Error('Progress service '+response.status);
      const rows=await response.json();
      check();
      if(!Array.isArray(rows))throw Error('Invalid response');
      return rows;
    }finally{clearTimeout(timer)}
  }
  const mine='owner_id=eq.'+encodeURIComponent(owner);
  const filter=kind=>mine+'&course=eq.'+kind;
  async function putRow(kind,version,cells){
    const body={version:version+1,payload:cells};
    const rows=version===0
      ?await query('select=version','POST',{owner_id:owner,course:kind,...body})
      :await query(filter(kind)+'&version=eq.'+version+'&select=version','PATCH',body);
    return rows.length===1 && rows[0].version===body.version;
  }
  return async function synchronize(pull){
    const versions=pull?await query(mine+'&select=course,version'):null;
    await Promise.all(['kk','words'].map(async kind=>{
      const local=read(kind);
      const version=versions?.find(v=>v.course===kind)?.version||0;
      if(!local.dirty && (!pull||local.version===version))return;
      // Try the cached revision for a local edit. A conflicting update
      // affects zero rows, so exchange re-reads both snapshots and retries.
      let first=true;
      const fetchRow=async()=>{
        if(first && local.dirty && (!pull || local.version===version)){
          first=false;
          if(local.version>0){
            const committed=await putRow(kind,local.version,local.cells);
            if(committed)return {version:local.version+1,payload:local.cells};
          }else if(!version){
            const committed=await putRow(kind,0,local.cells);
            if(committed)return {version:1,payload:local.cells};
          }
        }
        first=false;
        const [row]=await query(filter(kind)+'&select=version,payload');
        return row;
      };
      await exchange({kind,fetchRow,putRow,read,write,check});
    }));
  };
}
