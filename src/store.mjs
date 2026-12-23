import {
  courses, flatten, edit, equivalent, unpack, adopt, hasProgress,
  readCache, writeCache, guestKey, guestSlot, storageKey
} from './progress.mjs';

// Each tab is bound to the identity that opened it. An account change causes
// a full remount; an old view must never write under a new user's identity.
export function createStore(storage, owner, guard, onEdit){
  const slot=storage?.getItem(guestSlot)||'';
  const guest=kind=>JSON.parse(storage?.getItem(guestKey(slot,kind))||'null');
  const read=kind=>readCache(storage,owner,kind);
  const subscribers=new Map();
  const seen=new Map();
  function current(kind){
    if(!storage)return null;
    return owner?unpack(kind,read(kind).cells):guest(kind);
  }
  function remember(kind){
    const value=current(kind);
    seen.set(kind,flatten(kind,value||unpack(kind,{})));
    return value;
  }
  function notify(){
    guard();
    for(const [kind,callback] of subscribers){
      const value=current(kind),next=flatten(kind,value||unpack(kind,{}));
      if(equivalent(next,seen.get(kind)||{}))continue;
      seen.set(kind,next);
      callback(value);
    }
  }
  function save(kind,value){
    guard();
    if(!storage)throw Error('Storage disabled');
    if(!owner){
      if((storage.getItem(guestSlot)||'')!==slot)throw Error('Guest changed');
      storage.setItem(guestKey(slot,kind),JSON.stringify(value));
      seen.set(kind,flatten(kind,value));
      return;
    }
    const row=read(kind);
    const cells=edit(kind,row.cells,seen.get(kind),value);
    if(cells!==row.cells){
      writeCache(storage,owner,kind,{...row,cells,dirty:true});
      onEdit();
    }
    seen.set(kind,flatten(kind,value));
  }
  function guestInfo(){
    if(!storage || slot!==(storage.getItem(guestSlot)||''))return null;
    const records={};
    for(const kind of courses){
      const data=guest(kind);
      if(hasProgress(kind,data))records[kind]=data;
    }
    return Object.keys(records).length?records:null;
  }
  const backupKey='english.v2.original.'+owner+'.';
  function mergeGuest(){
    guard();
    const records=guestInfo();
    if(!owner || !records)throw Error('No guest');
    const before={};
    const next={};
    for(const kind of Object.keys(records)){
      const row=read(kind);
      before[kind]=unpack(kind,row.cells);
      next[kind]={...row,cells:adopt(kind,row.cells,records[kind]),dirty:true};
    }
    // Preserve both inputs before changing either target. In case of a full
    // storage quota the guest slot is not advanced and import can be retried.
    storage.setItem(backupKey+Date.now(),JSON.stringify({records,before}));
    for(const [kind,row] of Object.entries(next))writeCache(storage,owner,kind,row);
    storage.setItem(guestSlot,crypto.randomUUID());
    onEdit();
    notify();
  }
  function backup(){
    if(!owner)return null;
    const key=Object.keys(storage).filter(k=>k.startsWith(backupKey)).sort().pop();
    return key?JSON.parse(storage.getItem(key)):null;
  }
  return {
    slot,save,current,read:remember,notify,mergeGuest,guestInfo,backup,
    listen(kind,callback){subscribers.set(kind,callback)},
    relevant(key){return courses.some(k=>key===(owner?storageKey(owner,k):guestKey(slot,k)))},
    dirty(){return !!owner && courses.some(kind=>read(kind).dirty)}
  };
}
