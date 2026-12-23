'use strict';
// Item revisions remain independent of aggregate device counters.
const Workspace=(()=>{
 const lines={solid:'────────────',dash:'------------------------',label:'— हिंदी —'};
 const defaults={goal:100,display:'',brand:'sail',separator:'solid',provider:'openai'};
 const fresh=()=>({items:{},pending:{},conflicts:{}});
 function edit(state,slot,entry){
  const prior=state.pending[slot],version=Core.random();
  const base=prior?prior.base:(state.items[slot]?.version||null);
  state.items[slot]={version,entry};
  state.pending[slot]={slot,entry,base,version};
  delete state.conflicts[slot];
 }
 const entries=(state,kind)=>Object.entries(state.items).filter(([k,v])=>k.startsWith(kind+'-')&&v.entry).map(([slot,v])=>({slot,...v.entry}));
 function receive(state,sent,reply){
   if(reply.protocol!==3||!Array.isArray(reply.items)||!Array.isArray(reply.accepted)||!Array.isArray(reply.others))throw Error('Update the account service before syncing.');
   const cloud={},accepted=new Set(reply.accepted),prior={};
   for(const x of sent)prior[x.slot]=x;
   for(const x of reply.items)if(/^(prefs|signature|placement|(draft|term)-[0-9a-f]{32})$/.test(x.slot))cloud[x.slot]={version:x.version,entry:x.entry};
   for(const [slot,change] of Object.entries(state.pending)){
     const sent=prior[slot],latest=cloud[slot];
     if(sent&&accepted.has(sent.version)){
       if(change.version===sent.version){delete state.pending[slot];delete state.conflicts[slot];continue;}
       change.base=sent.version;
     }else if(latest?.version===change.version){
       delete state.pending[slot];delete state.conflicts[slot];continue;
     }else if(sent&&JSON.stringify(latest?.entry??null)!==JSON.stringify(change.entry)){
       state.conflicts[slot]=latest||{version:null,entry:null};
     }else if(sent){delete state.pending[slot];delete state.conflicts[slot];continue;}
     else if(state.conflicts[slot]&&latest)state.conflicts[slot]=latest;
     cloud[slot]={version:change.version,entry:change.entry};
   }
   state.items=cloud;return state;
 }
 function resolve(state,slot,mine){
   const other=state.conflicts[slot];if(!other)return;
   delete state.conflicts[slot];
   if(mine){state.pending[slot].base=other.version;return;}
   state.items[slot]=other;delete state.pending[slot];
 }
 function achievements(days,now,goal){
   const log=new Map(days.filter(d=>d.words>0).map(d=>[d.date,d.words]));
   let date=log.has(now)?now:Core.shift(now,-1),streak=0;
   while(log.has(date)){streak++;date=Core.shift(date,-1);}
   return {streak,total:days.reduce((n,d)=>n+d.words,0),goals:days.filter(d=>d.words>=goal).length,days:log.size};
 }
 return {defaults,lines,edit,entries,resolve,receive,achievements,fresh};
})();
if(typeof module!=='undefined')module.exports=Workspace;
