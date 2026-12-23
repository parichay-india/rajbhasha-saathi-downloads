'use strict';
globalThis.Indic=(()=>{
  const raw=globalThis.IndicData,words=raw.words;
  let e,logs,inp,dict,loading;
  const bin=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const error=()=>Error('Quality model unavailable. Choose Quick or add the IndicTrans2 pack again.');
  async function load(){
    if(e)return;
    const simd=bin(raw.simd),module=WebAssembly.validate(simd)?simd:bin(raw.scalar);
    const {instance}=await WebAssembly.instantiate(module,{env:{expf:Math.exp}});
    const w=instance.exports,mem=new Uint8Array(w.memory.buffer,w.data(),raw.size);
    if(w.init()!==raw.size)throw error();
    await globalThis.SaathiPack.copy(mem);
    logs=new Float32Array(w.memory.buffer,w.result(),words.length);
    inp=new Int32Array(w.memory.buffer,w.ids(),128);
    e=w;
  }
  // SentencePiece BPE with explicit language IDs and light English punctuation splitting.
  function tokenize(s){
    if(!dict)dict=new Map(raw.source.map((v,i)=>[v,i]));
    s=s.normalize('NFKC').replace(/[“”]/g,'"').replace(/[’]/g,"'").replace(/([,.:])(?=\s|$)|([!?;()%"])/g,' $& ').replace(/([A-Za-z])('(?:t|s|ll|re|ve|d|m))\b/gi,'$1 $2').trim();
    const ids=[4,15];
    for(const word of s.split(/\s+/)){
      const pieces=Array.from('▁'+word);
      for(;;){
        let best=-1,score=-99999;
        for(let i=0;i<pieces.length-1;i++){
          const k=dict.get(pieces[i]+pieces[i+1]);
          if(k!==undefined&&raw.scores[k]>score){score=raw.scores[k];best=i;}
        }
        if(best<0)break;
        pieces.splice(best,2,pieces[best]+pieces[best+1]);
      }
      for(const part of pieces)ids.push(dict.get(part)??3);
    }
    return ids.concat(2);
  }
  const pause=()=>new Promise(r=>setTimeout(r,0));
  function top(ids,width){
    logs[0]=-Infinity;logs[3]=-Infinity;logs[1]=-Infinity;
    const n=ids.length;
    if(n>=4)for(let i=2;i<n;i++)if(ids[i-2]===ids[n-2]&&ids[i-1]===ids[n-1])logs[ids[i]]=-Infinity;
    let p=-1,q=-1,r=-1,s=-1,a=-Infinity,b=-Infinity,c=-Infinity,d=-Infinity;
    for(let i=0;i<logs.length;i++){
      const v=logs[i];if(v<=d)continue;
      if(v>a){d=c;s=r;c=b;r=q;b=a;q=p;a=v;p=i;}
      else if(v>b){d=c;s=r;c=b;r=q;b=v;q=i;}
      else if(v>c){d=c;s=r;c=v;r=i;}
      else{d=v;s=i;}
    }
    if(width===1)return [[p,0]];
    let sum=0;for(let i=0;i<logs.length;i++)if(logs[i]>a-20)sum+=Math.exp(logs[i]-a);
    const norm=a+Math.log(sum);
    return [[p,a-norm],[q,b-norm],[r,c-norm],[s,d-norm]].slice(0,width+1);
  }
  async function infer(ids,width=2,signal){
    if(!ids.length||ids.length>128)throw Error('This sentence is too long. Please split it into two shorter sentences.');
    try{await (loading??=load());}catch{loading=null;throw error();}
    const cancel=()=>{if(signal?.aborted)throw Error('Cancelled');};
    cancel();inp.set(ids);if(!e.encode(ids.length))throw error();
    let paths=[{ids:[],last:2,from:0,sum:0}],best=null,lastYield=Date.now();
    const limit=Math.min(200,Math.max(22,ids.length*3+10));
    const adjusted=(sum,len)=>sum/Math.pow((5+len)/6,0.85);
    for(let pos=0;pos<limit;pos++){
      const choices=[];
      for(let i=0;i<paths.length;i++){
        const path=paths[i];if(!e.step(path.last,pos,path.from,i))throw error();
        for(const [id,score] of top(path.ids,width)){
          choices.push({last:id,from:i,ids:path.ids.concat(id),sum:path.sum+score});
        }
      }
      choices.sort((a,b)=>b.sum-a.sum);
      paths=[];
      for(let k=0;k<choices.length;k++){
        const choice=choices[k];
        if(choice.last===2){
          if(k<width&&pos>0&&(!best||adjusted(choice.sum,pos+1)>adjusted(best.sum,best.ids.length)))best=choice;
        }else if(paths.length<width)paths.push(choice);
      }
      if(!paths.length||best&&(width===1||pos>=best.ids.length+4||adjusted(paths[0].sum,pos+5)<=adjusted(best.sum,best.ids.length)))break;
      if(Date.now()-lastYield>48){await pause();cancel();lastYield=Date.now();}
    }
    if(!best)throw Error('One sentence did not finish translating. Please split the sentence and try again.');
    return best.ids.slice(0,-1).map(i=>words[i]).join('').replace(/▁/g,' ').replace(/\s+([।,?!;:%.)])/g,'$1').replace(/\(\s+/g,'(').trim();
  }
  return {tokenize,infer};
})();
if(typeof module!=='undefined')module.exports=Indic;
