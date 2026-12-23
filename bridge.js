'use strict';
const EditorBridge=(()=>{
  const windows=!!window.chrome?.webview;
  const android=!!window.SaathiAndroid;
  const extension=location.protocol==='chrome-extension:';
  const platform=windows?'Windows':android?'Android':extension?'Chrome':'Browser';
  const pending=new Map();let num=0;
  function receive(m){
    if(m.event==='translate'){window.dispatchEvent(new Event('saathi-translate'));return;}
    if(m.event==='selection'){window.dispatchEvent(new CustomEvent('selection-ready',{detail:m}));return;}
    const waiter=pending.get(m.id);if(!waiter)return;
    pending.delete(m.id);clearTimeout(waiter.timer);
    if(m.error)waiter.reject(Error(m.error));else waiter.resolve(m);
  }
  if(windows)chrome.webview.addEventListener('message',e=>receive(e.data));
  if(android)window.androidResponse=receive;
  if(extension)chrome.runtime.onMessage.addListener((m,sender)=>{
    if(sender.id===chrome.runtime.id&&m?.op==='translate-here'&&m.url===location.href)
      window.dispatchEvent(new Event('saathi-translate'));
  });
  const ticket=location.hash.slice(1);
  async function call(op,body={}){
    if(extension){
      if(!ticket&&op==='ready')return {};
      const r=await chrome.runtime.sendMessage({op,ticket,...body});
      if(!r||r.error)throw Error(r?.error||'The original editor has closed. Copy both instead.');
      if(op==='insert'&&r.ok!==true)throw Error('The original editor did not confirm insertion. Check it before retrying.');
      return r;
    }
    if(!windows&&!android)return {};
    return new Promise((resolve,reject)=>{
      const id=++num,msg=JSON.stringify({id,op,...body});
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('No response. Check the destination before retrying.'));},op==='xlsx'||op==='pdf'||op==='insert'?180000:18000);
      pending.set(id,{resolve,reject,timer});
      if(windows)chrome.webview.postMessage(msg);else SaathiAndroid.post(msg);
    });
  }
  async function copy(text){
    if(android||windows)return call('copy',{text});
    try{await navigator.clipboard.writeText(text);}
    catch{
      const previous=document.activeElement,temp=document.createElement('textarea');temp.value=text;
      temp.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(temp);temp.focus();temp.select();
      let ok=false;try{ok=document.execCommand('copy');}finally{temp.remove();previous?.focus();}
      if(!ok)throw Error('Allow clipboard access and retry.');
    }
  }
  async function excel(bytes,name){
    if(android||windows){
      let s='';for(let i=0;i<bytes.length;i+=16000)s+=String.fromCharCode(...bytes.slice(i,i+16000));
      return call('xlsx',{base64:btoa(s),name});
    }
    const a=document.createElement('a');a.download=name+'.xlsx';
    a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  return {call,copy,excel,platform,android,windows,extension};
})();

'use strict';
const MobileBridge=(()=>{
  const channel=window.webkit?.messageHandlers?.saathi;
  const native=!!channel;
  const platform=native?'iPhone':'Web';
  let seq=0;const promises=new Map();
  if(native)window.saathiReceive=m=>{
    const x=promises.get(m.id);if(!x)return;
    clearTimeout(x.expiry);promises.delete(m.id);
    if(m.error)x.reject(Error(m.error));else x.resolve(m.value||{});
  };
  async function call(op,data={}){
    if(!native||op==='ready')return {};
    return new Promise((resolve,reject)=>{
      const id=++seq;
      const expiry=setTimeout(()=>{promises.delete(id);reject(Error('The request timed out. Please retry.'));},115000);
      promises.set(id,{resolve,reject,expiry});
      // The earlier unsigned iOS shell requires a non-empty routing field. It has no access value.
      if(op==='request')data={...data,pair:'email-otp'};
      channel.postMessage({op,id,...data});
    });
  }
  async function copy(text){
    if(native)return call('copy',{text});
    try{await navigator.clipboard.writeText(text);}
    catch{
      const el=document.createElement('textarea');el.value=text;document.body.append(el);
      el.focus();el.select();el.setSelectionRange(0,text.length);
      const ok=document.execCommand('copy');el.remove();
      if(!ok)throw Error('Allow clipboard access in Safari and tap Copy again.');
    }
  }
  async function save(bytes,base,format){
    const name=base+'.'+format;
    if(native){
      let data='';for(let i=0;i<bytes.length;i+=16000)data+=String.fromCharCode(...bytes.slice(i,i+16000));
      return call('save',{name,base64:btoa(data)});
    }
    const type=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const file=new File([bytes],name,{type});
    if(navigator.canShare?.({files:[file]})){
      try{await navigator.share({files:[file]});return;}catch(e){if(e.name==='AbortError')return;}
    }
    const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=name;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  return {native,platform,copy,call,excel:(bytes,name)=>save(bytes,name,'xlsx'),pdf:(bytes,name)=>save(bytes,name,'pdf')};
})();

const Bridge=MobileBridge.native||!(EditorBridge.windows||EditorBridge.extension||EditorBridge.android)?MobileBridge:EditorBridge;
