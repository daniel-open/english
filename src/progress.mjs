import {catalog} from './catalog.mjs';

// Only the fields used by the lessons are eligible for synchronization.
export const courses = ['kk','words'];
export const legacy = {kk:'kk.private.lai.1', words:'american3000.v1'};
const listFields = {kk:['known','saved','missed'], words:['star']};
const empty = {
  kk:{speed:1,last:'3',known:[],saved:[],missed:[]},
  words:{v:1,at:0,h:{},star:[],goal:20,speed:1,sentenceSpeed:1,repeat:1,hidden:false,cover:'',guides:true}
};
const validKK = v => typeof v==='string' && /^(?:[3-9]|1\d|2[0-5]|24a|2[789]|[34]\d|50)$/.test(v);
const index = (i,n)=> Number.isInteger(i) && i>=0 && i<n;
const bool = v=>typeof v==='boolean';
const settings = {
  kk:{speed:v=>[.65,.8,1,1.15].includes(v),last:validKK},
  words:{
    at:v=>index(v,catalog.words),goal:v=>[10,20,30,50].includes(v),
    speed:v=>[.7,.85,1,1.15].includes(v),
    sentenceSpeed:v=>typeof v==='number' && v>=.5 && v<=1.25 && Math.round(v*20)/20===v,
    repeat:v=>[1,3].includes(v),hidden:bool,cover:v=>['','def','en','zh'].includes(v),guides:bool
  }
};
const isItem = (key,id)=>key==='star'?index(id,catalog.words):key==='missed'?index(id,144):validKK(id);
// Only explicitly rated meanings get a mark. Never infer that a legacy
// whole-word rating covers every new definition.
const validScores = s=>typeof s==='string' && /^[kmn-]{1,256}$/.test(s);
const validMark = m=>m && ['k','m','n'].includes(m.s) && index(m.lv,7)
  && Number.isSafeInteger(m.d) && Number.isSafeInteger(m.due);
// Notes use one cell per entry. Alphabetic keys and tuples also round-trip
// through the older clients' key filter and canonical comparison.
// Optional source = [section key, text offset, excerpt, sense, verb form].
// The excerpt is separate from the editable text and travels in the same cell.
function isSource(a){
  return Array.isArray(a) && a.length===5 && typeof a[0]==='string' &&
    /^[a-z]{2,12}(:[0-9]{1,6}){0,2}$/.test(a[0]) && index(a[1],100000) &&
    typeof a[2]==='string' && a[2].length<=2000 && !!a[2].trim() && !a[2].includes('\0') &&
    index(a[3],100) && (a[4]===-1 || index(a[4],8));
}
function isNote(key,value){
  return /^note[a-z]{20}$/.test(key) && Array.isArray(value) &&
    (value.length===3 || (value.length===4 && isSource(value[3]))) &&
    index(value[0],catalog.words) && Number.isSafeInteger(value[1]) && value[1]>0 &&
    value[1]<=8640000000000000 && typeof value[2]==='string' && value[2].length<=2000 &&
    value[2].trim()!=='' && !value[2].includes('\0');
}
// JSONB may reorder the properties of a review record on every round trip.
const canonical = v=>JSON.stringify(v,['s','d','lv','due']);
const same = (a,b)=>a===b || canonical(a)===canonical(b);
export function unpack(course,cells) {
  const snapshot = {...empty[course]};
  for(const name of listFields[course])snapshot[name]=[];
  if(course==='words')snapshot.h={};
  for(const [key,pair] of Object.entries(cells)) {
    const value=pair[1];
    if(value===null)continue;
    if(Object.hasOwn(settings[course],key) && settings[course][key](value)){
      snapshot[key]=value;
      continue;
    }
    if(course==='words' && isNote(key,value)){
      (snapshot.notes??={})[key]=value;
      continue;
    }
    const [field,i]=key.split('.');
    if(course==='words' && field==='sense' && index(+i,catalog.words) && validScores(value)){
      (snapshot.senses??={})[+i]=value;
      continue;
    }
    if(course==='words' && field==='h' && index(+i,catalog.words) && validMark(value)){
      const {s,d,lv,due}=value;
      snapshot.h[+i]={s,d,lv,due};
    }else if(listFields[course].includes(field) && value===true){
      const id=(field==='star'||field==='missed') ? +i : i;
      if(isItem(field,id))snapshot[field].push(id);
    }
  }
  return snapshot;
}

export function flatten(course,data) {
  const out={};
  if(!data)return out;
  if(course==='words'){
    if(data.hidden===true && data.cover===undefined)out.cover='def';
    if(data.sentenceSpeed===undefined && settings.words.speed(data.speed))out.sentenceSpeed=data.speed;
  }
  for(const [field,validate] of Object.entries(settings[course])){
    if(validate(data[field]))out[field]=data[field];
  }
  for(const name of listFields[course]){
    if(!Array.isArray(data[name]))continue;
    for(const id of data[name])if(isItem(name,id))out[name+'.'+id]=true;
  }
  if(course==='words'){
    for(const [key,scores] of Object.entries(data.senses||{})){
      if(index(+key,catalog.words) && String(+key)===key && validScores(scores))out['sense.'+key]=scores;
    }
    for(const [key,note] of Object.entries(data.notes||{})){
      if(isNote(key,note))out[key]=note;
    }
    for(const [key,mark] of Object.entries(data.h||{})){
      if(!index(+key,catalog.words) || String(+key)!==key || !validMark(mark))continue;
      const {s,d,lv,due}=mark;
      out['h.'+key]={s,d,lv,due};
    }
  }
  return out;
}

// A cell holds [edit time, value]. Null is an intentional removal, such as
// un-starring a word. Merely opening a second device never edits its cells.
export function edit(course,existing,previous,next,now=Date.now()){
  const before=previous || flatten(course,empty[course]),after=flatten(course,next);
  const cells={...existing};
  let changed=false;
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
    if(same(before[key],after[key]))continue;
    const value=after[key]??null;
    if(same(cells[key]?.[1],value))continue;
    cells[key]=[Math.max(now,(cells[key]?.[0]||0)+1),value];
    changed=true;
  }
  return changed?cells:existing;
}

export function combine(left,right){
  const merged={...left};
  for(const [key,pair] of Object.entries(right)){
    if(!Array.isArray(pair)||pair.length!==2||!Number.isSafeInteger(pair[0])||pair[0]<0||
       !/^[a-zA-Z]+(?:\.[0-9]{1,4}a?)?$/.test(key) || key==='constructor')throw Error('Invalid progress');
    const old=merged[key];
    if(!old||pair[0]>old[0]||(pair[0]===old[0] && canonical(pair[1])>canonical(old[1])))merged[key]=pair;
  }
  return merged;
}
export function equivalent(a,b){
  return Object.keys(a).length===Object.keys(b).length && Object.keys(a).every(k=>same(a[k],b[k]));
}

// Legacy browser data has no timestamps. Union the records and keep the newer
// review day for the same word. Cloud settings/position win when already set.
export function adopt(course,existing,guest,now=Date.now()){
  if(!guest)return existing;
  const incoming=flatten(course,guest),merged={...existing};
  for(const [k,v] of Object.entries(incoming)){
    const old=merged[k];
    if(!old || (k.startsWith('h.')&&v.d>(old[1]?.d??Infinity))
       || (old[1]===null&&(v===true||k.startsWith('h.')))){
      merged[k]=[Math.max(now,(old?.[0]||0)+1),v];
    }
  }
  return merged;
}
export function hasProgress(course,snapshot){
  if(!snapshot)return false;
  const a=flatten(course,snapshot),b=flatten(course,empty[course]);
  return Object.keys(a).some(k=>!same(a[k],b[k]));
}
export function storageKey(owner,kind){
  return 'english.v2.account.'+owner+'.'+kind;
}
export const guestSlot='english.v2.guestSlot';
export function guestKey(slot,kind){
  return slot?'english.v2.guest.'+slot+'.'+kind:legacy[kind];
}
export function readCache(storage,owner,kind){
  const row=JSON.parse(storage.getItem(storageKey(owner,kind))||'null');
  if(!row)return {version:0,cells:{},dirty:false};
  if(row.owner!==owner || !Number.isInteger(row.version) || !row.cells)throw Error('Wrong local owner');
  return row;
}
export function writeCache(storage,owner,kind,row){
  storage.setItem(storageKey(owner,kind),JSON.stringify({...row,owner}));
}

// A successful write acknowledges exactly the sent data. Re-read the local
// journal after every await, including when a second tab edits while syncing.
export async function exchange({kind,read,write,fetchRow,putRow,check}){
  for(let tries=0; tries<5; tries++){
    check();
    const remote=await fetchRow(kind);
    check();
    let local=read(kind);
    if(local.version>(remote?.version||0)){
      if(tries===4)throw Error('Stale remote version');
      continue;
    }
    const combined=combine(local.cells,remote?.payload||{});
    const version=remote?.version||0;
    const dirty=!equivalent(combined,remote?.payload||{});
    write(kind,{version,cells:combined,dirty});
    if(!dirty)return;
    const committed=await putRow(kind,version,combined);
    check();
    if(!committed)continue;
    local=read(kind);
    if(local.version>version+1)continue;
    const cells=combine(combined,local.cells);
    const pending=!equivalent(cells,combined);
    write(kind,{version:version+1,cells,dirty:pending});
    if(!pending)return;
  }
  throw Error('Retry sync');
}
