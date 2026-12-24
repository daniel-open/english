import {catalog} from '../src/catalog.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {adopt,combine,edit,equivalent,exchange,flatten,guestSlot,legacy,readCache,storageKey,unpack} from '../src/progress.mjs';
import {createStore} from '../src/store.mjs';
const mark=(s='k',d=20300)=>({s,d,lv:s==='k'?1:0,due:d+1});
const blank=k=>unpack(k,{});
const noop=()=>{};
function memory(){
  return {
    setItem(key,value){this[key]=value},
    getItem(key){return this[key]??null},
    removeItem(key){delete this[key]}
  };
}
const kk={...blank('kk'),known:['4','24a','50'],saved:['17'],missed:[0,143],last:'24a',speed:.8};
const words={...blank('words'),star:[11,2999],h:{3:mark(),11:mark('m')},at:14,sentenceSpeed:.65,cover:'en'};

test('both old lesson formats round trip, including review dates and playback controls',()=>{
  for(const [kind,s] of Object.entries({kk,words})){
    assert.deepEqual(unpack(kind,adopt(kind,{},s)),s);
  }
  for(let n=10;n<=25;n++){
    const s={...words,sentenceSpeed:n/20};
    assert.deepEqual(unpack('words',adopt('words',{},s)),s);
  }
  const old=unpack('words',adopt('words',{},{...words,sentenceSpeed:undefined,speed:.85,hidden:true,cover:undefined}));
  assert.equal(old.sentenceSpeed,.85);
  assert.equal(old.cover,'def');
});

test('one claim only, backup before migration, no automatic guest upload or cross-account reads',()=>{
  const storage=memory();
  let edits=0;
  storage.setItem(legacy.words,JSON.stringify(words));
  storage.setItem(legacy.kk,JSON.stringify(kk));
  const a=createStore(storage,'alice',noop,()=>edits++);
  assert.deepEqual(a.read('words'),blank('words'));
  assert.deepEqual(a.guestInfo(),{kk,words});
  assert.equal(edits,0);
  a.mergeGuest();
  assert.equal(edits,1);
  assert.ok(storage[guestSlot]);
  assert.deepEqual(a.backup().records,{kk,words});
  assert.equal(storage[legacy.words],JSON.stringify(words));
  assert.equal(storage[legacy.kk],JSON.stringify(kk));
  assert.throws(()=>a.mergeGuest());
  assert.equal(createStore(storage,null,noop,noop).read('kk'),null);
  const b=createStore(storage,'bob',noop,noop);
  assert.equal(b.backup(),null);
  assert.equal(b.guestInfo(),null);
  assert.deepEqual(b.read('kk'),blank('kk'));
  b.save('kk',{...blank('kk'),known:['7']});
  assert.deepEqual(a.read('kk'),kk);
  assert.deepEqual(a.read('words'),words);
  storage[storageKey('bob','kk')]=storage[storageKey('alice','kk')];
  assert.throws(()=>b.read('kk'),/owner/);
});

test('failed backup and revoked tab cannot consume or change a guest record',()=>{
  const storage=memory();
  storage.setItem(legacy.words,JSON.stringify(words));
  const full=createStore(storage,'alice',noop,noop);
  storage.setItem=()=>{throw Error('Storage quota')};
  assert.throws(()=>full.mergeGuest(),/quota/);
  assert.deepEqual(full.guestInfo(),{words});
  assert.equal(storage[guestSlot],undefined);
  assert.equal(full.dirty(),false);
  const old=createStore(storage,'old',()=>{throw Error('Signed out')},noop);
  assert.throws(()=>old.save('words',words),/Signed out/);
  assert.equal(old.dirty(),false);
});

test('guest migration keeps cloud progress and uses later review days',()=>{
  const before=adopt('words',{},words,10);
  const data=adopt('words',before,{...words,star:[7],at:3,h:{3:mark('n',19001),11:mark('k',20301),7:mark()}},20);
  const after=unpack('words',data);
  assert.deepEqual(after.star,[11,2999,7]);
  assert.deepEqual(after.h,{3:mark(),7:mark(),11:mark('k',20301)});
  assert.equal(after.at,14);
});

test('concurrent changes commute, removal survives an old snapshot, clock ties converge',()=>{
  const base=adopt('words',{},words,1);
  const a=edit('words',base,flatten('words',words),{...words,h:{...words.h,99:mark()},star:[11]},2);
  const b=edit('words',base,flatten('words',words),{...words,h:{...words.h,205:mark()},star:[11,2999,25]},2);
  const result=combine(a,b);
  assert.deepEqual(combine(b,a),result);
  assert.deepEqual(combine(result,base),result);
  const s=unpack('words',result);
  assert.deepEqual(s.star,[11,25]);
  assert.deepEqual(s.h,{...words.h,99:mark(),205:mark()});
  const first={'h.12':[5,mark('n')]},second={'h.12':[5,mark('k')]};
  assert.deepEqual(combine(first,second),combine(second,first));
});

test('JSONB property order does not produce an endless write loop',()=>{
  const {s,d,lv,due}=mark();
  const a={'h.3':[8,{s,d,lv,due}]},b={'h.3':[8,{d,s,lv,due}]};
  assert.ok(equivalent(a,b));
  assert.ok(!equivalent(a,{'h.3':[8,mark('n')]}));
});

test('stale tab changing a setting cannot undo another tab’s review',()=>{
  const storage=memory();
  const a=createStore(storage,'me',noop,noop);
  const b=createStore(storage,'me',noop,noop);
  const old=b.read('words');
  a.save('words',words);
  b.save('words',{...old,goal:50});
  assert.deepEqual(a.read('words'),{...words,goal:50});
});

test('write conflict and a new local edit during upload both survive',async()=>{
  let local={version:0,cells:{'known.3':[1,true]},dirty:true},remote=null;
  let count=0;
  await exchange({kind:'kk',read:()=>local,write:(_,v)=>local=v,check:noop,fetchRow:async()=>remote,
    putRow:async(_,version,payload)=>{
      count++;
      if(count===1){remote={version:1,payload:{'known.17':[1,true]}};return false}
      assert.equal(remote.version,version);
      if(count===2)local={...local,dirty:true,cells:{...local.cells,'known.24a':[3,true]}};
      remote={version:version+1,payload};
      return true;
    }});
  assert.equal(count,3);
  assert.equal(local.dirty,false);
  assert.equal(local.version,remote.version);
  assert.deepEqual(local.cells,remote.payload);
  assert.deepEqual(unpack('kk',local.cells).known,['3','17','24a']);
});

test('an account change while downloading prevents any writes',async()=>{
  let active=true;
  await assert.rejects(exchange({kind:'kk',read:()=>assert.fail(),write:()=>assert.fail(),
    fetchRow:async()=>{active=false;return {version:10,payload:{}}},
    check:()=>{if(!active)throw Error('Switched')},putRow:()=>assert.fail()}),/Switched/);
});

test('all vocabulary reviews and favorites fit below the database limit, audio is excluded',()=>{
  const star=Array.from({length:catalog.words},(_,i)=>i);
  const h=Object.fromEntries(star.map(i=>[i,mark()]));
  const cells=adopt('words',{},{...words,star,h,recording:'private',token:'secret'});
  assert.equal(Object.keys(unpack('words',cells).h).length,catalog.words);
  const data=JSON.stringify(cells);
  const spacedSize=Buffer.byteLength(data)+(data.match(/[:,]/g)||[]).length;
  assert.ok(spacedSize<800000);
  assert.ok(!/private|secret/.test(data));
  assert.equal(readCache(memory(),'new','kk').dirty,false);
});

test('lookup expansion keeps the old records and accepts the current final card',()=>{
  const last=catalog.words-1;
  const more={...words,star:[...words.star,last],at:last,h:{...words.h,[last]:mark('n')}};
  const cells=adopt('words',{},more);
  assert.deepEqual(unpack('words',cells),more);
  assert.deepEqual(unpack('words',{...cells,['h.'+catalog.words]:[3,mark()],['star.'+catalog.words]:[4,true]}),more);
});

test('independent notes on the same word survive merges, edits, deletion and pre-note backups',()=>{
  const a='note'+'a'.repeat(20), b='note'+'b'.repeat(20);
  const x=[735,100,'social events'], y=[735,101,'两个词\n换一行'];
  const first=adopt('words',{}, {...words,notes:{[a]:x}},110);
  const other=adopt('words',{}, {...words,notes:{[b]:y}},111);
  const union=combine(first,other);
  const both={...words,notes:{[a]:x,[b]:y}};
  assert.deepEqual(unpack('words',union),both);
  assert.deepEqual(unpack('words',adopt('words',union,words)),both);
  assert.deepEqual(unpack('kk',union).notes,undefined);
  const next={...words,notes:{[a]:[735,100,'updated']}};
  const cells=edit('words',union,flatten('words',both),next,112);
  assert.equal(cells[b][1],null);
  assert.deepEqual(unpack('words',combine(cells,union)),next);
  assert.deepEqual(unpack('words',combine(union,cells)),next);
  const invalid={bad:x,[a]:[0,101,{}],[b]:[catalog.words,101,'out of range']};
  assert.deepEqual(flatten('words',{notes:invalid}),{});
  assert.deepEqual(unpack('words',{[b]:[99,[1,0,'bad']]}),blank('words'));
});

test('one selected passage can have independent comments alongside unlinked notes',()=>{
  const [a,b,c]=['a','b','c'].map(k=>'note'+k.repeat(20));
  const pos=['en:156:0',5,'someone on our staff',0,-1];
  const old=[25,100,'原笔记'], first=[25,101,'**staff**',pos], next=[25,102,'另一条',pos];
  const initial=adopt('words',{}, {notes:{[a]:old,[b]:first}},101);
  const merged=combine(initial,adopt('words',{}, {notes:{[c]:next}},102));
  const data=unpack('words',JSON.parse(JSON.stringify(merged)));
  assert.deepEqual(data.notes,{[a]:old,[b]:first,[c]:next});
  const revised={...data,notes:{[a]:old,[b]:[25,101,'修改',pos]}};
  const edits=edit('words',merged,flatten('words',data),revised,103);
  assert.deepEqual(unpack('words',combine(edits,initial)),revised);
  for(const invalid of [null,{},[],['<img>',0,'en',0,-1],['en',-1,'a',0,-1],['en',0,'',0,1],['en',0,'a',0,99]]){
    assert.deepEqual(flatten('words',{notes:{[b]:[25,101,'a',invalid]}}),{});
  }
});

test('a guest with only notes must opt in before any account receives them',()=>{
  const storage=memory(), key='note'+'x'.repeat(20);
  const local={...blank('words'),notes:{[key]:[736,100,'during my college years']}};
  storage.setItem(legacy.words,JSON.stringify(local));
  const owner=createStore(storage,'owner',noop,noop);
  assert.deepEqual(owner.current('words'),blank('words'));
  assert.deepEqual(owner.guestInfo(),{words:local});
  owner.mergeGuest();
  assert.deepEqual(owner.current('words'),local);
  assert.deepEqual(owner.backup().records.words,local);
  const next=createStore(storage,'second',noop,noop);
  assert.equal(next.guestInfo(),null);
  assert.deepEqual(next.current('words'),blank('words'));
});
test('ratings on new meanings coexist with previous review dates and annotated texts',()=>{
  const id='note'+'a'.repeat(20);
  const old={...words,at:770,notes:{[id]:[770,1789645000,'原来的留言',['en:8057:0',0,'The',0,-1]]}};
  const existing=adopt('words',{},old,10);
  assert.deepEqual(unpack('words',existing),old);
  const after={...old,senses:{770:'--m--',3:'k-n'}};
  const cells=edit('words',existing,flatten('words',old),after,20);
  assert.deepEqual(Object.keys(cells).filter(k=>!(k in existing)).sort(),['sense.3','sense.770']);
  assert.deepEqual(unpack('words',cells),after);
  const other=edit('words',existing,flatten('words',old),{...old,star:[...old.star,17]},30);
  const merged=unpack('words',combine(cells,other));
  assert.deepEqual(merged.notes,old.notes);
  assert.deepEqual(merged.h,old.h);
  assert.deepEqual(merged.senses,after.senses);
  assert.ok(merged.star.includes(17));
  assert.deepEqual(unpack('words',edit('words',cells,flatten('words',after),old,40)),old);
  assert.deepEqual(unpack('words',{'sense.0':[1,'x'],'sense.4354':[3,'mn']}),blank('words'));
  assert.equal(unpack('kk',cells).senses,undefined);
});
