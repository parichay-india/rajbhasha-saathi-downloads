'use strict';
// Client-side SentencePiece unigram tokenizer and length-normalised beam search.
// All model and vocabulary data is local. No fetch or remote dependencies.
const Paar=(()=>{
  const raw=globalThis.PaarData;
  const words=raw.pieces,scores=raw.scores,dict=new Map();
  let maxLen=0,e,logs,inp,loading;
  const error=()=>Error('The offline model could not start. Update the system browser or reinstall the complete package.');
  const bin=s=>{const x=atob(s),v=new Uint8Array(x.length);for(let i=0;i<x.length;i++)v[i]=x.charCodeAt(i);return v;};
  async function load(){
    if(e)return;
    if(!globalThis.WebAssembly)throw error();
    const simd=bin(raw.simd),module=WebAssembly.validate(simd)?simd:bin(raw.scalar);
    const {instance}=await WebAssembly.instantiate(module,{env:{expf:Math.exp}});
    const w=instance.exports,mem=new Uint8Array(w.memory.buffer,w.data(),raw.bytes);
    let off=0;
    for(let i=0;i<raw.chunks.length;i++){
      const block=bin(raw.chunks[i]);mem.set(block,off);off+=block.length;
      if(i%12===0)await pause();
    }
    if(off!==raw.bytes||w.init()!==off)throw error();
    inp=new Int32Array(w.memory.buffer,w.ids(),128);
    logs=new Float32Array(w.memory.buffer,w.result(),32000);
    e=w;raw.chunks=[];raw.simd=raw.scalar='';
  }
  function tokenize(text){
    if(!dict.size)for(let i=3;i<words.length;i++){dict.set(words[i],i);maxLen=Math.max(maxLen,words[i].length);}
    const s='▁'+text.normalize('NFKC').trim().replace(/\s+/gu,'▁');
    const cost=new Float64Array(s.length+1).fill(-Infinity),prev=new Int32Array(s.length+1),piece=new Int32Array(s.length+1);
    cost[0]=0;
    for(let i=0;i<s.length;i++){
      if(!Number.isFinite(cost[i]))continue;
      const min=i+(s.codePointAt(i)>65535?2:1),max=Math.min(s.length,i+maxLen);
      for(let j=min;j<=max;j++){
        const token=dict.get(s.slice(i,j));if(!token&&j!==min)continue;
        const c=cost[i]+(token?scores[token]:-45);
        if(c>cost[j]){cost[j]=c;piece[j]=token||1;prev[j]=i;}
      }
    }
    const path=[0];for(let i=s.length;i>0;i=prev[i])if(piece[i]!==1||path[path.length-1]!==1)path.push(piece[i]);
    return path.reverse();
  }
  const pause=()=>new Promise(r=>setTimeout(r,0));
  function top(ids,width){
    logs[2]=-Infinity;logs[1]=-Infinity;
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
    await (loading??=load());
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
        if(choice.last===0){
          if(k<width&&pos>0&&(!best||adjusted(choice.sum,pos+1)>adjusted(best.sum,best.ids.length)))best=choice;
        }else if(paths.length<width)paths.push(choice);
      }
      if(!paths.length||best&&(width===1||pos>=best.ids.length+4||adjusted(paths[0].sum,pos+5)<=adjusted(best.sum,best.ids.length)))break;
      if(Date.now()-lastYield>48){await pause();cancel();lastYield=Date.now();}
    }
    if(!best)throw Error('One sentence did not finish translating. Please split the sentence and try again.');
    return best.ids.slice(0,-1).map(i=>words[i]).join('').replace(/▁/g,' ').trim();
  }
  return {tokenize,infer};
})();
if(typeof module!=='undefined')module.exports=Paar;
