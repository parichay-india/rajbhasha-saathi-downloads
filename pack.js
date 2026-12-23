'use strict';
// Packaged weights are local. Portable installs import the identical binary, never code.
globalThis.SaathiPack=(()=>{
 const d=globalThis.IndicData,embedded=!!window.SAATHI_SITE.bundled;
 let dbPromise,available=embedded;
 const db=()=>dbPromise??=new Promise((ok,fail)=>{
   const req=indexedDB.open('saathi-local-weights',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('bytes');
   req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
 });
 async function store(cmd,key,value){
   const t=(await db()).transaction('bytes',cmd==='get'?'readonly':'readwrite');
   const bucket=t.objectStore('bytes'),r=cmd==='get'?bucket.get(key):cmd==='clear'?bucket.clear():bucket.put(value,key);
   return new Promise((ok,fail)=>{t.oncomplete=()=>ok(r.result);t.onabort=()=>fail(t.error);});
 }
 const invalid=()=>Error('Quality pack missing or damaged. Use the original Saathi-IndicTrans2.bin or choose Quick.');
 async function check(b,i){
   if(!b||b.byteLength!==Math.min(d.chunk,d.size-i*d.chunk))throw invalid();
   if(!crypto.subtle){if(embedded)return;throw invalid();}
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
   if(hash!==d.hashes[i])throw invalid();
 }
 const ready=embedded?Promise.resolve(true):store('get','signature').then(v=>available=v===d.hashes[0]).catch(()=>false);
 async function install(file,report){
   await ready;if(embedded)return;
   if(file.size!==d.size)throw invalid();
   available=false;await store('clear');
   try{
    for(let i=0;i<d.hashes.length;i++){
     const v=await file.slice(i*d.chunk,(i+1)*d.chunk).arrayBuffer();
     await check(v,i);await store('put',i,v);report(i+1,d.hashes.length);
    }
    await store('put','signature',d.hashes[0]);available=true;
   }catch(e){await store('clear').catch(()=>{});throw e;}
 }
 function asset(i){
   return new Promise((ok,fail)=>{
    const s=document.createElement('script');
    s.src='quality-'+i+'.js';
    s.onload=()=>{s.remove();const str=globalThis.saathiChunk;delete globalThis.saathiChunk;
      try{
        if(typeof str!=='string')throw invalid();
        if(Uint8Array.fromBase64)return ok(Uint8Array.fromBase64(str));
        const raw=atob(str),v=new Uint8Array(raw.length);
        for(let k=0;k<v.length;k++)v[k]=raw.charCodeAt(k);ok(v);
      }catch{fail(invalid());}
    };
    s.onerror=()=>{s.remove();fail(invalid());};document.head.appendChild(s);
   });
 }
 async function copy(out){
   await ready;
   if(!available)throw invalid();
   for(let i=0;i<d.hashes.length;i++){
     const b=embedded?await asset(i):new Uint8Array(await store('get',i));
     await check(b,i);out.set(b,i*d.chunk);
     window.dispatchEvent(new CustomEvent('quality-progress',{detail:(i+1)/d.hashes.length}));
   }
 }
 return {ready,copy,install,embedded,get available(){return available;}};
})();
