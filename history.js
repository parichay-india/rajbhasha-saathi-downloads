'use strict';
// The English source is reduced to an account-specific fingerprint on the device.
// Persist just the receipt. Optional previews are stored locally and never serialized to sync.
const SaathiHistory=(()=>{
 const fields=['id','first_ms','words','chars','mail','extra','via','included','marked'];
 const printable=s=>String(s).normalize('NFC').trim().replace(/\s+/gu,' ');
 const fingerprint=(uid,en,hi='')=>sha256(JSON.stringify(['saathi-count-1',uid,printable(en)?'en':'hi',printable(en)||printable(hi)]));
 const wire=r=>Object.fromEntries(fields.map(k=>[k,r[k]]));
 const date=r=>Core.today(r.first_ms);
 const label=r=>r.id.slice(0,8).toUpperCase();
 const clock=r=>new Date(r.first_ms+19800000).toISOString().slice(11,16);
 function receipt(uid,en,hi,usage,mail,via,at=Date.now()){
  return {id:fingerprint(uid,en,hi),first_ms:at,words:usage.words,chars:usage.chars,mail,extra:usage.extra.words,via,included:true,marked:0};
 }
 function merge(local,remote){
  if(!local)return {...wire(remote),rev:remote.rev,dirty:false};
  const origin=remote.first_ms<=local.first_ms?remote:local;
  const decision=remote.marked>local.marked||(remote.marked===local.marked&&!remote.included)?remote:local;
  const out={...wire(origin),included:decision.included,marked:decision.marked,rev:remote.rev};
  out.dirty=fields.some(k=>out[k]!==remote[k]);
  if(local.preview)out.preview=local.preview;
  return out;
 }
 function daily(rows){
  const m=new Map();
  for(const r of rows)if(r.included){
   const d=date(r),t=m.get(d)||{date:d,words:0,chars:0,uses:0};
   t.words+=r.words;t.chars+=r.chars;t.uses++;m.set(d,t);
  }
  return [...m.values()].sort((a,b)=>a.date.localeCompare(b.date));
 }
 let opening=null;
 function database(){
  if(!opening)opening=new Promise((resolve,reject)=>{
   const p=indexedDB.open('saathi-counts-431',1);
   p.onupgradeneeded=()=>{p.result.createObjectStore('usage');};
   p.onsuccess=()=>{p.result.onversionchange=()=>{p.result.close();opening=null};resolve(p.result);};
   p.onerror=()=>reject(p.error);
  }).catch(e=>{opening=null;throw e;});
  return opening;
 }
 // All writes for one account, including receipt acknowledgements and cursor, are atomic.
 async function edit(uid,fn){
  if(!uid)throw Error('Please sign in.');
  const db=await database();
  return new Promise((ok,fail)=>{
   const t=db.transaction('usage',fn?'readwrite':'readonly'),store=t.objectStore('usage');
   const p=store.get(uid);let cache,answer,error;
   p.onsuccess=()=>{
    cache=p.result||{rows:new Map(),cursor:0};
    if(fn)try{answer=fn(cache);if(answer!==false)store.put(cache,uid);}catch(e){error=e;t.abort();}
   };
   t.oncomplete=()=>ok({cache,answer});t.onabort=()=>fail(error||t.error||Error('History storage unavailable.'));
  });
 }
 const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('saathi-activity-notice'):null;
 function scope(uid,notify,valid){
  let data={rows:new Map(),cursor:0},refreshNo=0;
  const previews=new Map();
  const preference='saathi-preview-'+uid;
  function show(){return localStorage.getItem(preference)==='yes';}
  async function read(fn=null){
   const n=++refreshNo;
   const {cache,answer}=await edit(uid,fn);
   if(valid()&&n===refreshNo){data=cache;notify();}
   if(fn&&answer!==false)channel?.postMessage(uid);
   return answer;
  }
  function rows(){return [...data.rows.values()];}
  const hydrate=()=>read();
  async function add(en,hi,counts,mail,via){
   const r=receipt(uid,en,hi,counts,mail,via);
   const preview=Array.from(printable(en)||printable(hi)).slice(0,82).join('');
   previews.set(r.id,preview);
   let found;
   await read(c=>{
    const prev=c.rows.get(r.id);
    if(prev){found=prev;return false;}
    if(show())r.preview=preview;
    c.rows.set(r.id,{...r,dirty:true});
   });
   return {entry:found||r,duplicate:!!found};
  }
  async function toggle(ids,on,day){
   return read(c=>{
    let changed=0;
    for(const id of ids){
     const r=c.rows.get(id);
     if(r&&date(r)===day&&r.included!==on){
      r.included=on;r.marked=Math.max(Date.now(),r.marked+1);r.dirty=true;changed++;
     }
    }
    return changed||false;
   });
  }
  async function choosePreview(on){
   localStorage.setItem(preference,on?'yes':'no');
   if(!on){previews.clear();await read(c=>{for(const r of c.rows.values())delete r.preview;});}
  }
  async function exchange(send){
   let more=true;
   while(more&&valid()){
    const batch=rows().filter(r=>r.dirty).slice(0,120).map(wire);
    const after=data.cursor;
    const reply=await send({protocol:4,after,batch});
    if(!valid())return;
    if(reply.protocol!==4||!Array.isArray(reply.rows)||!Array.isArray(reply.ack)||!Number.isSafeInteger(reply.cursor)||reply.cursor<after||
       reply.ack.length!==batch.length||batch.some(r=>!reply.ack.some(x=>x.id===r.id)))throw Error('History sync incomplete. Retry sync.');
    if(!reply.rows.length&&!batch.length&&!reply.more)return;
    if(reply.more&&reply.cursor===after)throw Error('History sync interrupted. Retry sync.');
    await read(c=>{
     for(const remote of [...reply.rows,...reply.ack]){
      const local=c.rows.get(remote.id);
      if((local?.rev||0)>remote.rev)continue;
      const merged=merge(local,remote);
      c.rows.set(remote.id,merged);
     }
     c.cursor=Math.max(c.cursor,reply.cursor);
    });
    more=reply.more||rows().some(x=>x.dirty);
   }
  }
  return {uid,hydrate,rows,add,toggle,exchange,show,choosePreview,find:id=>data.rows.get(id),
   preview:r=>previews.get(r.id)||r.preview||'',days:()=>daily(data.rows.values())};
 }
 return {scope,date,clock,label,daily,receipt,wire,merge,fingerprint,channel};
})();
if(typeof module!=='undefined')module.exports=SaathiHistory;
