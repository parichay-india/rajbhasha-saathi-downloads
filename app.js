'use strict';
const $=id=>document.getElementById(id);
const get=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d;}catch{return d;}};
const put=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
const fmt=n=>n.toLocaleString('en-IN');
let account=get('account',null),period='week',current,attachment=null;
let revision=0,used=-1,running=false,toastTimer,task=null,localSync='';
const approved=window.SAATHI_SITE.server;
let quick=false,customTerms=[],flagged=false,onlineMode=false,cached=false,connected=false,savedRevision=-1;
const cfg={api:'supabase1',url:approved,sync:true};
const validEmail=x=>typeof x==='string'&&x.length<=72&&/^[a-z0-9_+%'-]+(?:\.[a-z0-9_+%'-]+)*@sail\.in$/.test(x);
const validAccount=a=>a?.server===approved&&a.uid&&a.token&&a.refreshToken&&validEmail(a.email);
if(!validAccount(account)){account=null;localStorage.removeItem('account');}
try{localStorage.removeItem('connection');}catch{}
let pendingSelection=null,otpAddress='',retryAt=0,busyLogin=false;
$('fastMode').hidden=!(Bridge.windows||Bridge.extension);
// Read the real assignment, including user changes or a conflict with another extension.
let chromeKey='';
const chromeCapture=()=>chromeKey?'press '+chromeKey+' or click the Saathi icon':'click the pinned Saathi icon';
function shortcutInfo(){
 const label=$('captureHint');
 label.textContent=Bridge.extension?'Select English in a multiline field, then '+chromeCapture()+'. Set the key at chrome://extensions/shortcuts.':
   Bridge.windows?'Select text in Office and press Ctrl + Alt + J. Ctrl + Shift + H is also available when registered.':
   Bridge.android?'Select English in an editable field and choose Saathi from the text menu. Sharing opens a copy-only draft.':
   'Paste English here, then use Copy both to return the reviewed result to the destination.';
}
async function readShortcut(){
 if(!Bridge.extension||!globalThis.chrome?.commands?.getAll)return;
 try{
   const all=await chrome.commands.getAll();
   const assigned=all.find(c=>c.name==='_execute_action')?.shortcut||'';
   if(assigned===chromeKey)return;
   chromeKey=assigned;shortcutInfo();status();refreshDraft();
 }catch{/* The pinned action stays available even without an assignment. */}
}
const owner=()=>account?.uid||'guest';
const workKey=()=> 'saathi3-'+owner();
function state(){
 const s=get(workKey(),null);if(s)return s;
 const fresh=Workspace.fresh();
 if(!account){
  const old=get('office-phrases',[]);
  const separator=Object.keys(Workspace.lines).find(k=>Workspace.lines[k]===get('rule',''))||'solid';
  fresh.items.prefs={version:Core.random(),entry:{...Workspace.defaults,brand:get('brand',window.SAATHI_SITE.edition),separator}};
  if(Array.isArray(old))for(const [en,hi] of old.slice(0,200))fresh.items['term-'+Core.random()]={version:Core.random(),entry:{en,hi}};
 }
 put(workKey(),fresh);return fresh;
}
const prefs=()=>({...Workspace.defaults,...state().items.prefs?.entry});
const list=k=>Workspace.entries(state(),k);
const signature=()=>state().items.signature?.entry?.text||'';
const placement=()=>state().items.placement?.entry?.position==='above'?'above':'below';
let signatureBase='',signatureDirty=false,positionOverride=null,recorded=null;
const position=()=>positionOverride||placement();
function signatureEditor(force=false){
 const saved=signature();
 if(force||!signatureDirty){
   signatureBase=saved;$('signatureText').value=saved;signatureDirty=false;
 }
 const text=$('signatureText').value,c=Core.count(text);
 $('signatureCount').textContent=fmt(c.words)+' Hindi '+(c.words===1?'word':'words')+' · '+fmt(c.chars)+' characters';
 $('sigLength').textContent=fmt(text.length)+' / 4,000';
 $('removeSignature').hidden=!saved;
 $('reloadSignature').hidden=$('sigChanged').hidden=!signatureDirty||signatureBase===saved;
}
$('signatureText').oninput=()=>{signatureDirty=$('signatureText').value!==signatureBase;signatureEditor();};
function refreshComposition(){
 const above=position()==='above', checked=$('isEmail').checked,hasBeenUsed=revision===used&&recorded;
 const sig=signature(), c=Core.count(sig),u=hasBeenUsed?recorded:Core.usage($('hi').value,sig,checked);
 $('above').setAttribute('aria-pressed',String(above));$('below').setAttribute('aria-pressed',String(!above));
 $('firstLang').textContent=above?'हिंदी':'English';$('lastLang').textContent=above?'English':'हिंदी';
 const sep=Core.separator(Workspace.lines[prefs().separator],position());
 $('sepDemo').textContent=prefs().separator==='label'?sep:sep.slice(0,7);
 const live=!!attachment?.canInsert, direction=above?'above':'below',arrow=above?' ↑':' ↓';
 const target=(attachment?.label||'editor').split(' · ')[0];
 $('insert').textContent=(delivering&&live?'Working…':'Insert Hindi'+arrow);
 $('insert').title=live?'Insert Hindi '+direction+' the original English':'Connect an editable selection first';
 const help=$('insertInfo');
 help.className=live?'linked':attachment?.stale?'stale':'';
 help.textContent=live?
    (Bridge.android?'Insert Hindi returns both languages to the original editor.':target+' connected · Hindi will go '+direction+' the selected English.')+
    (attachment.message?' '+attachment.message:''):
    attachment?.stale||attachment?.message||(Bridge.windows?'Select English in your document and press Ctrl + Alt + J to connect it.':
    Bridge.extension?'Select text in an editable box and '+chromeCapture()+'. Use Copy both for read-only pages.':
    Bridge.android?'Select editable text and choose Saathi from the text menu to enable insertion. For shared text, use Copy both.':
    'Use Copy both here. Direct insertion needs a selection from the Windows app, Chrome extension or Android text menu.');
 for(const id of ['above','below','clear'])$(id).disabled=delivering;
 $('isEmail').disabled=!!hasBeenUsed||delivering;
 $('editSignature').textContent=sig?'Signature · '+fmt(c.words)+' '+(c.words===1?'word':'words'):'Set signature';
 $('signatureNote').hidden=!checked&&!hasBeenUsed;
 let msg='';
 if(hasBeenUsed){
   const receipt=activity?.find(u.entry.id)||u.entry;
   msg=(receipt.included?(u.duplicate?'Already counted':'Counted once'):'Excluded from totals')+' · '+HistoryLog.date(receipt)+' · '+fmt(receipt.words)+' Hindi words'+(receipt.extra?' including '+receipt.extra+' from the signature':'')+'. Manage in My Hindi.';
 }
 else if(checked){
  if(!sig)msg='No signature saved. Only the message will count. Choose Set signature to add one.';
  else if(!c.words)msg='The saved signature contains no Hindi words. Only the message will count.';
  else if(u.present)msg='The signature is already in your Hindi draft. It will count once.';
  else msg=(u.body.words?fmt(u.body.words)+' body + '+fmt(u.extra.words)+' signature = '+fmt(u.words)+' Hindi words · '+fmt(u.chars)+' characters. ':'The signature adds '+fmt(c.words)+' Hindi words. ')+'Your mail app adds the signature.';
 }
 $('signatureNote').textContent=msg;
}
function freshMail(){ $('isEmail').checked=false;recorded=null;positionOverride=null; }

function write(slot,entry){
 const s=state();
 if(s.conflicts[slot])throw Error('Resolve the sync conflict in My account first.');
 Workspace.edit(s,slot,entry);if(!account)delete s.pending[slot];
 put(workKey(),s);if(account)queueSync();
}
function ask(title,body,ok='Continue'){
 const d=$('confirm'),id=owner();
 if(d.open)return Promise.resolve(false);
 $('askTitle').textContent=title;$('askBody').textContent=body;$('agree').textContent=ok;
 return new Promise(done=>{
   d.onclose=()=>done(d.returnValue==='yes'&&id===owner());
   $('decline').onclick=()=>d.close('no');$('agree').onclick=()=>d.close('yes');d.returnValue='no';d.showModal();
 });
}
const sample='OFFICE ORDER\n\nAll employees are requested to attend the meeting on time.\n1. Please send the report by Friday.\n2. The office will remain closed on Monday.';
const key=()=>account?'totals-'+account.uid:'totals-local';
function ledger(){
  let l=get(key(),null);if(!l){l={device:Core.random()};put(key(),l);}return l;
}
let activity=null,activityReady=Promise.resolve(),activityLimit=30,matched='',lastDay=Core.today();
const HistoryLog=SaathiHistory;
function attachHistory(){
 activity=null;matched='';activityLimit=30;
 $('historyDay').value=lastDay=Core.today();$('historyDay').max=lastDay;
 $('entryRows').replaceChildren();$('lookupText').value='';$('selectedTotal').textContent='';
 $('showSnippets').checked=false;
 if(!account){activityReady=Promise.resolve();return;}
 const uid=owner();
 const log=HistoryLog.scope(uid,()=>{if(activity===log)updateScore();},()=>owner()===uid&&log===activity);
 activity=log;$('showSnippets').checked=log.show();
 activityReady=log.hydrate().catch(()=>{if(log===activity)toast('Cannot open history. Check device storage and reopen Saathi.',true);});
}
if(HistoryLog.channel)HistoryLog.channel.onmessage=e=>{if(activity&&e.data===owner())activity.hydrate().catch(()=>{});};
function allDays(){return activity?.days()||[];}
function receiptSource(){
 return Bridge.platform==='Web'?(location.protocol==='file:'?'Portable':/iPhone|iPad|iPod/.test(navigator.userAgent)?'iPhone':'Web'):Bridge.platform;
}
function changeDay(day,selectReport=true){
 if(!day||day>Core.today())return;
 $('historyDay').value=day;activityLimit=30;matched='';
 if(selectReport){period=day===Core.today()?'day':'custom';$('from').value=$('through').value=day;}
 renderReport();
}
function historyRows(){return (activity?.rows()||[]).filter(x=>HistoryLog.date(x)===$('historyDay').value).sort((a,b)=>b.first_ms-a.first_ms||a.id.localeCompare(b.id));}
async function markEntries(rows,on,day){
 const live=activity;if(!live||!rows.length)return;
 try{
  const changed=await live.toggle(rows.map(x=>x.id),on,day);
  if(live!==activity)return;
  if(changed){queueSync();toast((on?'Included ':'Excluded ')+changed+(changed===1?' entry':' entries')+' · '+day);}
 }catch(e){toast('Could not save selection. Check local storage.',true);}
 finally{if(live===activity){updateScore();refreshDraft();}}
}
async function setDayIncluded(on){
 const live=activity,day=$('historyDay').value;if(!day||!live)return;
 if(navigator.onLine)try{await sync();}catch{}
 if(live!==activity||day!==$('historyDay').value)return;
 const rows=historyRows().filter(r=>r.included!==on);if(!rows.length)return;
 const words=rows.reduce((n,r)=>n+r.words,0);
 if(!await ask(on?'Include all for '+day+'?':'Reset counts for '+day+'?',
   (on?'Restore ':'Exclude ')+fmt(words)+' words from '+rows.length+(rows.length===1?' translation':' translations')+' on this date only. You can change the selection again at any time.'+
   (localSync.startsWith('Synced')?'':' Only entries on this device are available until the next sync.'),on?'Include all':'Reset day'))return;
 if(live===activity)await markEntries(rows,on,day);
}
function renderHistory(){
 if(!activity)return;
 const dt=Core.today();$('historyDay').max=dt;
 if(lastDay!==dt&&$('historyDay').value===lastDay)$('historyDay').value=dt;
 lastDay=dt;const day=$('historyDay').value;
 const container=$('entryRows'),rows=historyRows(),active=rows.filter(r=>r.included);
 const words=active.reduce((n,r)=>n+r.words,0);
 $('selectedTotal').textContent=active.length+' of '+rows.length+' included · '+fmt(words)+' words';
 $('resetDay').disabled=!active.length;$('restoreDay').disabled=rows.length===active.length;
 const dates=[...new Set(activity.rows().map(HistoryLog.date))].sort();
 const prev=dates.filter(d=>d<day).pop(),next=dates.find(d=>d>day);
 $('olderDay').disabled=!prev;$('olderDay').onclick=()=>changeDay(prev);
 $('newerDay').disabled=!next;$('newerDay').onclick=()=>changeDay(next);
 $('moreHistory').hidden=rows.length<=activityLimit;
 const focusId=container.contains(document.activeElement)?document.activeElement?.dataset.key:null;
 container.replaceChildren();
 if(!rows.length){
  const msg=el('div',day?'No translations recorded on this day.':'Choose a date to review translations.','emptyHistory');
  if(dates.length)msg.append(action('View latest day',()=>changeDay(dates[dates.length-1])));
  container.append(msg);return;
 }
 for(const r of rows.slice(0,activityLimit)){
  const label=el('label','','receipt'+(r.included?'':' off')+(matched===r.id?' matching':''));
  const box=document.createElement('input');box.type='checkbox';box.checked=r.included;box.dataset.key=r.id;
  const main=el('span','','recMain'),hint=activity.preview(r);
  main.append(el('strong',hint||'Translation · '+HistoryLog.label(r)),
    el('small',HistoryLog.clock(r)+' IST · '+r.via+(r.mail?' · Email · '+r.extra+' signature words':'')+(r.dirty?' · Pending':'')));
  const total=el('span','','recSum');total.append(el('strong',fmt(r.words)+(r.words===1?' word':' words')),el('small',r.included?fmt(r.chars)+' characters':'Excluded'));
  box.onchange=()=>{box.disabled=true;void markEntries([r],box.checked,day);};
  label.append(box,main,total);container.append(label);
  if(focusId===r.id)box.focus({preventScroll:true});
 }
}
$('historyDay').onchange=e=>changeDay(e.target.value);
$('historyToday').onclick=()=>changeDay(Core.today());
$('moreHistory').onclick=()=>{activityLimit+=30;renderHistory();};
$('resetDay').onclick=()=>setDayIncluded(false);
$('restoreDay').onclick=()=>setDayIncluded(true);
$('showSnippets').onchange=run(async()=>{
 const on=$('showSnippets').checked;
 if(on&&!await ask('Keep short previews here?','Saathi will save up to 82 characters of each new source on this device. Avoid this on shared computers or for sensitive material.','Allow previews')){$('showSnippets').checked=false;return;}
 if(activity)await activity.choosePreview(on);
});
on('lookupEntry',async()=>{
 const text=$('lookupText').value;if(!text.trim())throw Error('Paste the original English first.');
 const r=activity?.find(HistoryLog.fingerprint(owner(),text));$('lookupText').value='';
 if(!r)throw Error('No matching entry. Sync then check spelling and punctuation.');
 changeDay(HistoryLog.date(r));matched=r.id;activityLimit=Math.max(activityLimit,historyRows().findIndex(x=>x.id===matched)+1);
 renderHistory();$('entryRows').querySelector('.matching')?.scrollIntoView({block:'center'});
});

function scope(){return account?account.email+' · '+(localSync||'cached'):'This device';}
function toast(m,bad=false){
  clearTimeout(toastTimer);$('toast').textContent=m;$('toast').hidden=false;$('toast').classList.toggle('bad',bad);
  toastTimer=setTimeout(()=>$('toast').hidden=true,bad?8500:4300);
}
function run(fn){return async e=>{let b=e?.currentTarget;if(b?.tagName==='BUTTON')b.disabled=true;
  try{await fn(e);}catch(err){toast(err.message||'Please try again.',true);}
  finally{if(b?.tagName==='BUTTON')b.disabled=false;refreshDraft();}};}
function on(id,fn){$(id).onclick=run(fn);}
for(const pos of ['above','below'])on(pos,()=>{
 if(!account||delivering)return;
 if(placement()!==pos)write('placement',{position:pos});
 positionOverride=pos;refreshDraft();
});
$('isEmail').onchange=refreshDraft;
on('reloadSignature',()=>signatureEditor(true));
async function saveSignature(remove){
 if(!account)return;
 const text=remove?'':$('signatureText').value.trim();
 if(!remove&&!text)throw Error('Enter a signature, or use Remove to clear a saved one.');
 if(text.length>4000||text.includes('\u0000'))throw Error('Use up to 4,000 characters of plain text.');
 const previous=signature();
 if(remove&&!await ask('Remove your signature?','This clears the signature on your signed-in devices after sync. Earlier totals will stay the same.','Remove'))return;
 if(!remove&&signatureBase!==previous&&!await ask('Keep this signature?','Another device changed the saved signature. Replace that version with your current edit?','Replace'))return;
 if(previous!==signature())throw Error('The signature changed again. Reload it and check before saving.');
 if(text!==previous)write('signature',{text});
 signatureEditor(true);refreshDraft();
 toast(remove?'Signature removed. Earlier usage is unchanged.':'Signature saved. Select This is an email in Write to count it.');
}
on('saveSignature',()=>saveSignature(false));
on('removeSignature',()=>saveSignature(true));
function page(id){
  if(!account)id='account';
  for(const p of document.querySelectorAll('.page'))p.hidden=p.id!==id;
  for(const b of document.querySelectorAll('nav button')){
    if(b.dataset.page===id)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  }
  if(id==='usage'){if(period==='day')$('historyDay').value=Core.today();renderReport();if(account)sync().catch(()=>{});}if(id==='setup')settings();if(id==='account')accountView();if(id==='library')shelf();
  if(id!=='setup')$('secret').value='';if(id!=='usage')$('lookupText').value='';
  window.scrollTo(0,0);
}
for(const b of document.querySelectorAll('[data-page]'))b.onclick=()=>page(b.dataset.page);
$('today').onclick=()=>{period='day';page('usage');};
function refreshDraft(){
  const n=Core.count($('hi').value),ok=!!n.words&&!running;
  $('length').textContent=fmt($('en').value.length)+' / 12,000';
  $('count').textContent=fmt(n.words)+' words · '+fmt(n.chars)+' characters';
  $('copyHi').disabled=$('copyBoth').disabled=$('insert').disabled=!ok;
  $('translate').disabled=running||!$('en').value.trim();
  $('translate').textContent=running?'Translating…':onlineMode?'Review send →':'Translate →';
  $('cancel').hidden=$('workbar').hidden=!running;$('translate').hidden=running;
  $('flag').hidden=!ok||!flagged;
  $('examples').hidden=!!attachment||!!$('en').value;
  $('save').disabled=!ok||revision===savedRevision;
  $('insert').disabled=!ok||!attachment?.canInsert||delivering;
  if(delivering){for(const id of ['save','copyBoth','copyHi','translate'])$(id).disabled=true;}
  refreshComposition();
  const issues=ok?Core.warnings($('en').value,$('hi').value):'';
  $('checks').hidden=!issues;$('checks').textContent=issues;
  $('copyBoth').className=attachment?.canInsert?'':'primary';
  $('mode').textContent=attachment?.label||'BILINGUAL WORKSPACE';
  $('en').readOnly=!!attachment||running||delivering;
  $('hi').readOnly=!$('hi').dataset.ready||running||delivering;

}
function invalidate(){
  revision++;flagged=false;$('hi').value='';delete $('hi').dataset.ready;
  $('resultTag').textContent='Review before use';refreshDraft();
}
function reset(){
  task?.abort();task=null;attachment=null;running=false;$('en').value='';freshMail();invalidate();
}
let expiryTimer;
function detach(reason){
 if(!attachment)return;
 attachment.canInsert=false;attachment.stale=reason;refreshDraft();
}
function accept(v){
 if(delivering)return;
  if(v.error){toast(v.error,true);return;}
  if(!v.text){if(v.message)toast(v.message);return;}
  if(v.text.length>12000){toast('Select up to 12,000 characters.',true);return;}
  if(!account){pendingSelection=v;page('account');return;}
  clearTimeout(expiryTimer);
  if((Bridge.extension||Bridge.windows)&&v.canInsert){
    expiryTimer=setTimeout(()=>{if(attachment===v&&!delivering)detach('Selection expired. Select the English again, or use Copy both.');},Math.max(0,(v.expiresAt||Date.now()+900000)-Date.now()));
  }
  if(Bridge.windows&&v.canInsert&&$('hi').value&&$('en').value===v.text&&!running){
    attachment=v;page('write');refreshDraft();toast('Selection reconnected. Your Hindi edits are ready.');return;
  }
  reset();attachment=v;$('en').value=v.text;page('write');refreshDraft();
  if(v.message)toast(v.message);
  if(!onlineMode&&quick&&v.canInsert&&(Bridge.windows||Bridge.extension)&&!v.label?.startsWith('TEXT EDITOR')){
    translateDraft(true).catch(e=>toast(e.message,true));
  }
}
window.addEventListener('selection-ready',e=>accept(e.detail));
$('en').oninput=e=>{
 if(!$('en').value.trim()||revision===used||($('hi').value&&e.inputType==='insertFromPaste'))freshMail();
 invalidate();
};$('hi').oninput=()=>{revision++;refreshDraft();};
for(const [id,value] of Object.entries({sample,meeting:'MEETING NOTICE\n\nThe monthly review meeting will be held on Monday.\nPlease bring the progress report.',circular:'CIRCULAR\n\nPlease submit all applications by 31 December 2026.\nLate submissions will not be accepted.'}))on(id,()=>{if($('en').value||$('hi').value)freshMail();$('en').value=value;invalidate();$('en').focus();});
on('clear',async()=>{if(attachment)await Bridge.call('discard').catch(()=>{});reset();$('en').focus();});
function endpoint(s){
  let u;try{u=new URL(s.trim());}catch{throw Error('Enter the complete server address provided by IT.');}
  if(u.protocol!=='https:'||!/^[a-z0-9]{20}\.supabase\.co$/.test(u.hostname)||u.port||u.username||u.password||u.pathname!=='/'||u.hash||u.search)
    throw Error('Enter the Supabase project URL supplied by IT, without any path.');
  return u.origin;
}
async function request(op,body={},c=cfg,controller=new AbortController(),session=null){
  if(!c||approved&&c.url!==approved)throw Error('Connect to the approved server in Setup.');
  if(!['status','otp','verify','sync','logout','refresh'].includes(op))throw Error('Only sign-in and usage sync are allowed.');
  if(Bridge.native){
    const result=await Bridge.call('request',{url:endpoint(c.url),route:op,body,session:session||''});
    if(result.error)throw Error(result.error);
    return result;
  }
  const headers={'Content-Type':'application/json'};
  if(session)headers['X-Saathi-Session']=session;
  const timeout=setTimeout(()=>controller.abort(),18000);
  let response,result;
  try{
    response=await fetch(endpoint(c.url)+'/functions/v1/saathi/v1/'+op,{method:'POST',mode:'cors',headers,redirect:'error',cache:'no-store',
      credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,body:JSON.stringify(body)});
    result=await response.json();
  }catch{throw Error('Server unreachable or timed out. Check the address, network and trusted certificate.');}
  finally{clearTimeout(timeout);}
  if(!response.ok)throw Object.assign(Error(result.error||'Server request failed.'),{status:response.status});
  return result;
}
async function translateDraft(automatic=false){
  if(!account){page('account');return;}
  if(running)return;
  const text=$('en').value;
  if(!text.trim()||text.length>12000)throw Error('Use 1 to 12,000 characters.');
  const mode=onlineMode,quality=$('model').value==='quality';
  if(mode){
    if(!Providers.active){tab('api');throw Error('Enter your own key to use online translation.');}
    if(!await ask('Send English to '+Providers.labels[Providers.active]+'?',text.length.toLocaleString('en-IN')+' characters will go directly to '+Providers.label+'. Charges may apply. Only send approved material. A new response will replace the Hindi draft.','Send & translate'))return;
  }else if($('hi').value&&!await ask('Replace this draft?','Your edits in Hindi will be replaced. Save a copy first if you need them.','Replace'))return;
  if($('en').value!==text||running)return;
  running=true;const controller=task=new AbortController();refreshDraft();
  try{
    $('progress').style.width='4%';$('resultTag').textContent='Translating on this device…';
    if(mode)$('resultTag').textContent='Waiting for '+Providers.labels[Providers.active]+'…';
    const v=mode?await Providers.translate(text,controller):await Offline.translate(text,{quality,signal:controller.signal,terms:customTerms,progress:(n,total)=>{
      if(task!==controller)return;
      $('progress').style.width=(100*n/total)+'%';$('resultTag').textContent='Line '+n+' of '+total;
    }});
    if(task!==controller||controller.signal.aborted)return;
    $('hi').value=v.hindi;$('hi').dataset.ready='yes';revision++;flagged=v.flagged;
    $('resultTag').textContent=v.remote?v.remote+' · review':v.matched?v.matched+' office '+(v.matched===1?'phrase':'phrases')+' · edit to refine':'Offline draft · edit to refine';
    if(innerWidth<751)$('hi').scrollIntoView({block:'center',behavior:'smooth'});
  }catch(e){
    if(task!==controller||controller.signal.aborted)return;
    $('resultTag').textContent='Review before use';throw e;
  }finally{if(task===controller){running=false;task=null;refreshDraft();}}
  if(automatic&&!controller.signal.aborted&&attachment)toast('Review the draft, choose the order and mark email if needed.');
}
on('translate',()=>translateDraft());
on('cancel',()=>{task?.abort();task=null;running=false;$('resultTag').textContent='Translation cancelled';refreshDraft();});
function shortcutTranslate(){
 if(account&&!$('write').hidden&&!$('confirm').open&&!running&&!delivering)$('translate').click();
}
window.addEventListener('saathi-translate',shortcutTranslate);
document.addEventListener('keydown',e=>{
 const h=e.code==='KeyH'||e.key?.toLowerCase()==='h';
 const shortcut=!e.altKey&&((h&&e.shiftKey&&e.ctrlKey&&!e.metaKey)||(e.key==='Enter'&&!e.shiftKey&&e.ctrlKey!==e.metaKey));
 if(!shortcut||e.defaultPrevented||e.repeat||e.isComposing||$('write').hidden||$('confirm').open)return;
 e.preventDefault();shortcutTranslate();
});
async function locked(fn){
  if(navigator.locks)return navigator.locks.request('saathi-usage',fn);
  return fn();
}
async function record(counts,rev,en,hi,mail){
  if(rev===used||!activity)return;
  const log=activity;
  try{
    await activityReady;
    if(log!==activity)return;
    const before=allDays().find(x=>x.date===Core.today())?.words||0;
    const {entry,duplicate}=await log.add(en,hi,counts,mail,receiptSource());
    if(log!==activity)return;
    used=rev;recorded={...counts,entry,duplicate};
    if(!duplicate&&before<prefs().goal&&before+counts.words>=prefs().goal)celebrate();
    if(duplicate)toast((entry.included?'Already counted':'Excluded in My Hindi')+' · '+HistoryLog.date(entry)+' · 0 added');
    updateScore();if(account)queueSync();
  }catch{
    if(log===activity){used=-1;recorded=null;toast('Output delivered, but the count could not be stored. Check device storage.',true);}
  }
}
let delivering=false;
async function deliver(what){
  if(delivering||running||(what==='insert'&&!attachment?.canInsert))return;
  const hi=$('hi').value,en=$('en').value,pos=position(),rev=revision,recipient=owner();
  if(!account||!Core.count(hi).words)return;
  const sep=Core.separator(Workspace.lines[prefs().separator],pos),both=Core.combine(en,hi,sep,pos);
  const mail=$('isEmail').checked,counts=Core.usage(hi,signature(),mail);
  if(what==='insert'&&(flagged||Core.warnings(en,hi))&&!await ask('Ready to insert?','Confirm that the names, numbers and instructions match the English text.',pos==='above'?'Add Above':'Add Below'))return;
  if(rev!==revision||owner()!==recipient||delivering)return;
  delivering=true;refreshDraft();
  try{
    if(what==='insert'){
      try{await Bridge.call('insert',{hi,en,sep,both,position:pos,selectionId:attachment.selectionId});}
      catch(e){
        if(!/cancelled/i.test(e.message))detach(e.message+' Check the original editor before retrying. Your draft is still here.');
        throw e;
      }
      attachment=null;
    }else await Bridge.copy(what==='hi'?hi:both);
    toast(what==='insert'?'Sent to the editor. Check the result.':'Copied to clipboard.');
    if(owner()!==recipient)return;
    await record(counts,rev,en,hi,mail);
    if(owner()!==recipient)return;
    if(what==='insert'&&navigator.onLine&&(Bridge.android||Bridge.extension)){
      clearTimeout(syncTimer);
      await Promise.race([sync().catch(()=>{}),new Promise(r=>setTimeout(r,2000))]);
    }
    if(what==='insert'){
      if(Bridge.android||Bridge.windows)await Bridge.call('finish');
      if(Bridge.extension)window.close();
      reset();
    }
  }finally{delivering=false;refreshDraft();}
}
on('copyBoth',()=>deliver('both'));on('copyHi',()=>deliver('hi'));on('insert',()=>deliver('insert'));
function updateScore(){
  const r=allDays().find(x=>x.date===Core.today())||Core.empty();
  $('todayWords').textContent=fmt(r.words);$('todayChars').textContent=fmt(r.chars)+' characters';
  const a=Workspace.achievements(allDays(),Core.today(),prefs().goal),pct=Math.min(100,Math.floor(100*r.words/prefs().goal));
  $('target').textContent='/ '+fmt(prefs().goal)+' words';$('percent').textContent=pct+'%';$('ring').style.setProperty('--turn',pct+'%');$('streak').textContent=a.streak;
  $('best').textContent=fmt(a.total)+' words across '+fmt(a.days)+' active days · Goal met on '+fmt(a.goals)+' days at your current target.';
  $('badges').innerHTML=[[a.total>0,'First step','Use your first Hindi draft'],[a.streak>=3,'Three in a row','3 consecutive days'],[a.total>=1000,'Wordsmith','1,000 Hindi words']].map(([ok,n,info])=>'<div class="'+(ok?'earned':'')+'"><b>'+(ok?'✓ ':'')+n+'</b><small>'+info+'</small></div>').join('');
  if(!$('usage').hidden)renderReport();
}
function status(){
  $('route').textContent=onlineMode?'Sends to '+Providers.labels[Providers.active]+' after approval':(cached?'Saved offline':'Text stays on this device')+(quick&&(Bridge.windows||Bridge.extension)?' · Translate on capture':'');
  $('device').setAttribute('aria-pressed',String(!onlineMode));$('byok').setAttribute('aria-pressed',String(onlineMode));
  $('connection').classList.toggle('external',onlineMode);
  $('model').hidden=onlineMode;$('onlineChoice').hidden=!onlineMode;$('onlineChoice').textContent=Providers.label;
  $('introText').textContent=prefs().display?'नमस्ते, '+prefs().display+'! Ready to write?':'Write once. Share in both languages.';
  $('accountName').textContent=account?(prefs().display||account.email.split('@')[0]):'Sign in';
  $('writeAccount').textContent=account?(localSync||'My account'):'Sign in';
  $('help').textContent=({Windows:'Select text in Word or PowerPoint, or one text cell in Excel. Press Ctrl + Alt + J to bring it here.',
    Chrome:'Select text in a multiline field or rich editor, then '+chromeCapture()+'. For other pages, use Copy both.',
    Android:'Select text in another app and choose Saathi, or share text here. Use Copy both when the app cannot accept a return.'})[Bridge.platform]||'Paste English, then tap Translate or press Ctrl + Enter (⌘ + Enter on Mac).';
  $('help').textContent+=' Check names, dates and meaning before issuing any official text.';
  $('footerMode').textContent=(prefs().brand==='sail'?'SAIL':'Neutral edition')+' · '+Bridge.platform+' · 4.3.1';
  $('branding').hidden=prefs().brand!=='sail';
  $('syncNow').hidden=!account;
}

function celebrate(){
 toast('शाबाश! You reached your Hindi goal for today.');
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(let i=0;i<25;i++){
  const node=document.createElement('i');node.className='confetti';node.style.background=['#fc9e36','#017667','#36b597','#f05243'][i%4];
  node.style.setProperty('--x',(Math.random()*80-40)+'vw');node.style.setProperty('--y',(Math.random()*62-10)+'vh');
  document.body.appendChild(node);setTimeout(()=>node.remove(),1400);
 }
}
function modelView(){
 const installed=SaathiPack.available;
 $('modelInfo').textContent=installed?'Quality is ready on this device':'Quick is ready. Add Quality for larger-model translation.';
 $('fileZone').hidden=SaathiPack.embedded||installed;$('useQuality').disabled=!installed;
 $('packInfo').textContent=installed?'Both offline models are ready.':'Quick is ready. You can add the Quality pack under Offline models.';
 $('model').options[0].textContent=installed?'Quality · IndicTrans2':'Add Quality…';
}
function choose(mode){
 if(mode==='quality'&&!SaathiPack.available){$('model').value='quick';tab('weights');return;}
 onlineMode=false;$('model').value=mode;put('local-model',mode);status();refreshDraft();
}
function offline(){onlineMode=false;status();refreshDraft();page('write');}
function tab(id){
 if(id!=='api')$('secret').value='';
 for(const el of document.querySelectorAll('.tab'))el.hidden=el.id!==id;
 for(const b of document.querySelectorAll('.tabs button'))b.setAttribute('aria-pressed',String(b.dataset.tab===id));
 page('setup');
}
for(const b of document.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
$('model').onchange=()=>choose($('model').value);
$('device').onclick=$('backOffline').onclick=offline;
$('byok').onclick=()=>{if(!Providers.active){tab('api');return;}onlineMode=true;status();refreshDraft();};
$('useFast').onclick=()=>{choose('quick');page('write');};
$('useQuality').onclick=()=>{choose('quality');page('write');};
$('importPack').onchange=async e=>{
 const f=e.target.files?.[0];if(!f)return;
 e.target.disabled=true;
 try{
   await SaathiPack.install(f,(a,b)=>$('modelInfo').textContent='Verifying and saving '+Math.floor(100*a/b)+'%');
   choose('quality');toast('Quality is ready for offline use.');page('write');
 }catch(ex){toast(ex.name==='QuotaExceededError'?'Storage full. Free space and try again.':ex.message||'Could not store the pack.',true);}
 finally{e.target.value='';e.target.disabled=false;modelView();}
};
window.addEventListener('quality-progress',e=>{if(running)$('resultTag').textContent='Loading Quality · '+Math.round(100*e.detail)+'%';});
function providerInputs(){
 const id=$('provider').value;
 const custom=['openwebui','ollama'].includes(id);
 $('hostLabel').hidden=!custom;$('providerHost').value='';
 $('keyLabel').textContent=id==='ollama'?'API key · optional for local Ollama':'Personal API key';
 $('providerTip').textContent=({openwebui:'Enter the approved Open WebUI base URL and the exact model ID. Use an Open WebUI API key.',ollama:'Use the Ollama server address. On a PC, local Ollama normally uses http://localhost:11434. On a phone use an approved HTTPS address.',claude:'Use an Anthropic API key and a Claude model ID enabled for your account.',openai:'Use an OpenAI Platform API key and a chat model ID. API billing is separate from ChatGPT.',gemini:'Use a Gemini API key and a model ID from Google AI Studio.',azure:'Use an Azure Translator resource key.'})[id];
 $('modelLabel').textContent=id==='azure'?'Region · leave blank for global':'Model ID from your account';
 $('modelId').placeholder=id==='azure'?'centralindia':id==='ollama'||id==='openwebui'?'e.g. gemma3:12b':'Exact model ID';
 $('modelId').value='';$('secret').value='';
}
function providerStatus(){
 $('forget').hidden=!Providers.active;
 $('providerStatus').textContent=Providers.active?Providers.label+' · Ready for this session. Checked on first use.':'No session key. Enter your own provider credentials.';
}
$('provider').onchange=providerInputs;
on('enableProvider',async()=>{
 const p=$('provider').value;
 const host=$('providerHost').value;
 const addr=Providers.endpoint(p,host);
 if(addr&&Bridge.android&&addr.startsWith('http:'))throw Error('Use an approved HTTPS server on Android.');
 if(addr&&Bridge.native&&addr.startsWith('http:'))throw Error('Use an approved HTTPS server on iPhone.');
 if(Bridge.extension){
   const u=new URL(addr||({openai:'https://api.openai.com',claude:'https://api.anthropic.com',gemini:'https://generativelanguage.googleapis.com',azure:'https://api.cognitive.microsofttranslator.com'})[p]);
   if(!await chrome.permissions.request({origins:[u.protocol+'//'+u.hostname+'/*']}))throw Error('Allow access to the selected server or use Offline.');
 }
 Providers.enable(p,$('modelId').value,$('secret').value,host);
 $('secret').value='';onlineMode=true;providerStatus();
 if(prefs().provider!==p)write('prefs',{...prefs(),provider:p});
 status();page('write');refreshDraft();toast('Ready for this session. Each request needs your approval.');
});
function clearProvider(){Providers.forget();$('providerHost').value='';onlineMode=false;$('secret').value='';providerStatus();status();refreshDraft();}
on('forget',clearProvider);
function settings(){
 signatureEditor();
 const v=prefs();$('goal').value=v.goal;$('display').value=v.display;$('brand').value=v.brand;$('rule').value=Workspace.lines[v.separator];
 $('quick').value=quick?'fast':'review';
 if($('provider').value!==v.provider){$('provider').value=v.provider;providerInputs();}
 modelView();providerStatus();
}
function applyState(){
 customTerms=list('term').map(x=>[x.en,x.hi]);
 if($('setup').hidden||!$('setup').contains(document.activeElement))settings();else signatureEditor();
 if(!$('library').hidden)shelf();
 accountView();status();updateScore();refreshDraft();
}
on('savePrefs',()=>{
 const goal=Number($('goal').value);
 if(!Number.isInteger(goal)||goal<1||goal>99999)throw Error('Choose a whole number from 1 to 99,999.');
 const separator=Object.keys(Workspace.lines).find(k=>Workspace.lines[k]===$('rule').value);
 write('prefs',{...prefs(),display:$('display').value.trim(),goal,brand:$('brand').value,separator});
 applyState();toast('Preferences saved.');
});
$('quick').onchange=async()=>{
 quick=$('quick').value==='fast';
 put('offline-quick-'+owner(),quick);status();settings();
};
function el(tag,text,cl=''){const b=document.createElement(tag);b.textContent=text;b.className=cl;return b;}
function action(title,fn){const b=el('button',title);b.onclick=run(fn);return b;}
function shelf(){
 $('libraryNote').textContent=account?'Saved to your private account. Avoid confidential content.':'Guest items stay on this device. Sign in to carry them across devices.';
 const filter=$('search').value.trim().toLowerCase();
 for(const kind of ['term','draft']){
   const dest=$(kind==='term'?'terms':'drafts');dest.replaceChildren();
   for(const item of list(kind).reverse()){
    const {slot,en,hi}=item;
    if(kind==='draft'&&filter&&!(en+' '+hi).toLowerCase().includes(filter))continue;
    const block=el('div','','item'),controls=el('div','','actions');
    controls.append(action('Open',async()=>{
     if($('en').value&&!await ask('Open this saved text?','The current editor contents will be replaced.','Open'))return;
     if(attachment)await Bridge.call('discard').catch(()=>{});
     reset();$('en').value=en;$('hi').value=hi;$('hi').dataset.ready='yes';$('resultTag').textContent='Saved text · editable';savedRevision=revision;page('write');refreshDraft();
    }),action('Remove',async()=>{
     if(!await ask('Remove saved '+(kind==='term'?'phrase':'draft')+'?',account?'This will remove it from your signed-in devices when they sync.':'This removes it from the current profile.','Remove'))return;
     write(slot,null);applyState();
    }));
    block.append(el('h3',en),el('p',hi),controls);dest.append(block);
   }
   if(!dest.childElementCount)dest.append(el('p',kind==='term'?'No custom phrases yet.':filter?'No matching drafts.':'Your saved bilingual drafts will appear here.'));
 }
}
$('search').oninput=shelf;
on('save',async()=>{
 const en=$('en').value,hi=$('hi').value,rev=revision;
 if(!hi.trim()||!en.trim()||en.length>5000||hi.length>12000)throw Error('Save a draft with up to 5,000 English and 12,000 Hindi characters.');
 if(list('draft').length>=12)throw Error('Remove a draft to make room. You can keep up to 12.');
 if(account&&!await ask('Save both languages to your account?','The English and Hindi will be stored in Supabase and available on your signed-in devices. Only save material approved for cloud storage.','Save to account'))return;
 if(rev!==revision)return;
 write('draft-'+Core.random(),{en,hi});savedRevision=rev;toast(account?'Draft saved. Sync queued.':'Draft saved on this device.');
});
on('addTerm',async()=>{
 const en=$('term').value.trim(),hi=$('meaning').value.trim();
 if(!/[a-z]/i.test(en)||!Core.count(hi).words)throw Error('Enter both the English and its Hindi equivalent.');
 const old=list('term').find(it=>it.en.toLowerCase()===en.toLowerCase());
 if(!old&&list('term').length>=200)throw Error('You can save up to 200 phrases.');
 if(account&&!await ask('Save this phrase to your account?','Both versions of this phrase will sync through Supabase. Only save approved text.','Save phrase'))return;
 write(old?.slot||'term-'+Core.random(),{en,hi});$('term').value=$('meaning').value='';applyState();toast('Office phrase saved.');
});
function accountView(){
 document.body.classList.toggle('signedOut',!account);
 $('accountHero').textContent=account?'My account':'Welcome to Saathi';
 $('accountTitle').textContent=account?'Connected account':otpAddress?'Check your inbox':'Sign in with SAIL email';
 $('accountInfo').textContent=account?account.email:otpAddress?'Enter the code sent to '+otpAddress+'.':'Verify once in this app. Saathi will remember you on this device.';
 $('signIn').hidden=!!account;$('signed').hidden=!account;
 $('mailStep').hidden=!!otpAddress;$('verifyArea').hidden=!otpAddress;
 $('conflicts').replaceChildren();
 if(!account)return;
 const s=state();for(const [k,remote] of Object.entries(s.conflicts)){
  const row=el('div','','item');
  const describe=x=>!x?'Removed':k==='signature'?'Signature · '+(x.text||'Removed'):k==='placement'?'Hindi '+x.position:x.en?x.en.slice(0,80)+' / '+x.hi.slice(0,80):x.display+' · '+x.goal+' words · '+x.brand+' · '+x.separator+' · '+x.provider;
  row.append(el('h3','Changes on two devices'),el('p','Here — '+describe(s.items[k]?.entry)),el('p','Account — '+describe(remote.entry)));
  for(const [title,mine] of [['Keep mine',true],['Use account',false]])row.append(action(title,()=>{const now=state();Workspace.resolve(now,k,mine);put(workKey(),now);if(k==='placement')positionOverride=null;if(k==='signature')signatureEditor(true);applyState();queueSync();}));
  $('conflicts').append(row);
 }
}
function switchIdentity(a){
 task?.abort();if($('confirm').open)$('confirm').close('no');
 signatureBase='';signatureDirty=false;$('signatureText').value='';
 syncSeq++;clearTimeout(syncTimer);localSync='';account=a;attachHistory();otpAddress='';retryAt=0;used=-1;savedRevision=-1;
 quick=get('offline-quick-'+owner(),false);$('syncStatus').textContent='';$('verifyArea').hidden=true;
 for(const k of ['code','email','providerHost','term','meaning','search','secret','display','modelId'])$(k).value='';
 if(attachment)Bridge.call('discard').catch(()=>{});reset();clearProvider();current=null;for(const id of ['terms','drafts','print','table','period','stats','chart'])$(id).replaceChildren();
 settings();applyState();page(a?'write':'account');loginHint();
}
function loginHint(msg,bad=false){
 $('loginHint').textContent=msg||(otpAddress?'The OTP is valid for 10 minutes. Check your spam folder too.':'Use your own @sail.in address. Internet access is needed for first-time verification.');
 $('loginHint').classList.toggle('bad',bad);
}
function loginAction(work){return async()=>{
 if(busyLogin||account)return;
 busyLogin=true;for(const k of ['email','code','editAddress','sendCode','verify','resend','haveCode'])$(k).disabled=true;
 try{await work();}catch(e){loginHint(e.message,true);}
 finally{busyLogin=false;for(const k of ['email','code','editAddress','sendCode','verify','resend','haveCode'])$(k).disabled=false;
  cooldown();if(!account)$(otpAddress?'code':'email').focus();}
};}
function cooldown(){
 const wait=Math.max(0,Math.ceil((retryAt-Date.now())/1000));
 $('resend').textContent=wait?'Resend in '+wait+'s':'Resend OTP';
 $('resend').disabled=busyLogin||wait>0;
 $('sendCode').disabled=busyLogin||wait>0;
 $('sendCode').textContent=wait?'Try again in '+wait+'s':'Send OTP →';
}
retryAt=Number(get('saathi-otp-retry',0))||0;
function pauseMail(){retryAt=Date.now()+60000;try{put('saathi-otp-retry',retryAt);}catch{}}
cooldown();setInterval(()=>{if(!account)cooldown();},1000);
$('haveCode').onclick=loginAction(async()=>{
 const email=$('email').value.trim().toLowerCase();
 if(!validEmail(email))throw Error('Enter the @sail.in address that received the code.');
 otpAddress=email;$('code').value='';accountView();loginHint();
});
const sendOtp=loginAction(async()=>{
 const email=otpAddress||$('email').value.trim().toLowerCase();
 if(!validEmail(email))throw Error('Enter your full work address ending in @sail.in.');
 if(Date.now()<retryAt)return;
 loginHint('Requesting your OTP…');
 try{await request('otp',{email});}
 catch(e){
   if(e.status===429||/quota|rate limit|too many|please wait|email limit/i.test(e.message)){
     pauseMail();
     throw Error(/quota|email limit|hourly/i.test(e.message)?'The sign-in service has reached its email limit. Use a recent code if you have one, or try later. Existing sessions still work.':'Please wait a minute before requesting another code. Check your inbox and spam folder.');
   }
   throw e;
 }
 if(account)return;
 otpAddress=email;pauseMail();$('code').value='';
 accountView();loginHint();
});
$('sendCode').onclick=$('resend').onclick=sendOtp;
$('editAddress').onclick=()=>{otpAddress='';$('code').value='';accountView();loginHint();$('email').focus();};
$('email').onkeydown=e=>{if(e.key==='Enter')$('sendCode').click();};
$('code').onkeydown=e=>{if(e.key==='Enter')$('verify').click();};
$('verify').onclick=loginAction(async()=>{
 const code=$('code').value.trim(),email=otpAddress;
 if(!validEmail(email)||!/^\d{6}$/.test(code))throw Error('Enter the six digits from your most recent email.');
 loginHint('Verifying your email…');
 const r=await request('verify',{email,code});
 if(account)return;
 if(!r.uid||!r.token||!r.refreshToken||r.email!==email)throw Error('The verified account did not match this address.');
 const a={email,uid:r.uid,token:r.token,refreshToken:r.refreshToken,expiresAt:r.expiresAt,server:cfg.url};
 put('account',a);switchIdentity(a);
 const selection=pendingSelection;pendingSelection=null;if(selection)accept(selection);
 try{await sync();if(account===a)toast('Welcome! Your workspace is ready.');}
 catch{if(account===a)toast('Signed in. Sync will retry when the service is available.',true);}
});
on('logout',async()=>{
 const old=account;if(!old)return;
 let clean=false;try{await sync();clean=!Object.keys(state().pending).length&&localSync.startsWith('Synced');}catch{}
 if(!clean&&!await ask('Sign out with changes pending?','Offline items will remain cached in this local profile. Sign back into this account to sync them.','Sign out locally'))return;
 if(old!==account)return;
 if(clean)localStorage.removeItem(workKey());
 put('account',null);switchIdentity(null);
 try{await request('logout',{},cfg,undefined,old.token);toast('Signed out.');}
 catch{toast('Signed out on this device. The remote session will expire.');}
});
async function renew(a){
  if(a.expiresAt>Date.now()+90000)return;
  await locked(async()=>{
    const saved=get('account',null);
    if(a!==account||!saved||saved.uid!==a.uid||saved.server!==a.server)throw Error('Please sign in again.');
    if(saved.expiresAt>Date.now()+90000){Object.assign(a,saved);return;}
    const r=await request('refresh',{refreshToken:saved.refreshToken},cfg);
    if(a!==account||r.uid!==a.uid||r.email!==a.email||get('account',null)?.refreshToken!==saved.refreshToken)throw Error('Sign-in changed. Retry.');
    Object.assign(a,{token:r.token,refreshToken:r.refreshToken,expiresAt:r.expiresAt});put('account',a);
  });
}

let syncSeq=0,syncTimer,inFlight=null,again=false;
function queueSync(){
 if(!account)return;
 localSync='sync pending';$('syncStatus').textContent='Saved locally · waiting to sync';status();clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>sync().catch(()=>{}),380);
}
async function sync(){
 const a=account;if(!a||a.server!==cfg?.url)return;
 if(inFlight?.a===a){again=true;await inFlight.job;if(a===account&&again){again=false;return sync();}return;}
 const seq=++syncSeq;
 const work=async()=>{
  $('syncStatus').textContent='Syncing…';
  try{
    await renew(a);if(a!==account||seq!==syncSeq)return;
    await activityReady;
    if(a!==account||seq!==syncSeq||!activity)return;
    const active=activity;
    await active.exchange(payload=>request('sync',payload,cfg,undefined,a.token));
    if(a!==account||seq!==syncSeq||active!==activity)return;
    const l=ledger(),s=state(),sent=Object.values(s.pending).filter(x=>!s.conflicts[x.slot]).slice(0,220);
    const v=await request('sync',{protocol:3,device:l.device,days:[],changes:sent},cfg,undefined,a.token);
    if(a!==account||seq!==syncSeq||get('account',null)?.uid!==a.uid)return;
    await locked(()=>{
      if(a!==account||seq!==syncSeq)return;
      const next=Workspace.receive(state(),sent,v);
      put(workKey(),next);
      const conflict=Object.keys(next.conflicts).length;
      localSync=conflict?'Review conflicts':'Synced '+new Date().toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit'})+' IST';
      $('syncStatus').textContent=localSync;applyState();
      if(Object.keys(next.pending).length>conflict||activity.rows().some(x=>x.dirty))queueSync();
    });
  }catch(e){
    if(a===account&&(e.status===401||/^Sign in again/.test(e.message))){
      if(get('account',null)?.refreshToken===a.refreshToken){
        put('account',null);switchIdentity(null);loginHint('Session expired. Verify your SAIL email again to reconnect.',true);
      }
    }
    if(a===account){localSync='Sync pending';$('syncStatus').textContent='Saved locally. '+e.message;status();updateScore();}
    throw e;
  }finally{if(inFlight?.a===a)inFlight=null;}
 };
 const job=work();inFlight={job,a};await job;
}
on('syncNow',sync);on('accountSync',sync);

function renderReport(){
  renderHistory();
  document.querySelectorAll('[data-range]').forEach(b=>{if(b.dataset.range===period)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
  $('custom').hidden=period!=='custom';
  let bounds;
  try{bounds=Core.period(period,Core.today(),$('from').value,$('through').value);}
  catch(e){$('period').textContent=e.message;current=null;$('xlsx').disabled=$('pdf').disabled=true;$('stats').textContent=$('table').textContent=$('chart').textContent='';return;}
  $('xlsx').disabled=$('pdf').disabled=false;
  const r=current=Core.report(allDays(),...bounds);
  $('period').textContent=r.start+' to '+r.end+'  ·  IST  ·  '+scope();
  $('stats').innerHTML=['Hindi words','Characters','Uses'].map((x,i)=>'<div><small>'+x+'</small><b>'+fmt([r.totals.words,r.totals.chars,r.totals.uses][i])+'</b></div>').join('');
  $('table').innerHTML=Reports.table(r);
  const bars=r.rows.slice(innerWidth<520?-6:-12);const peak=Math.max(1,...bars.map(x=>x.words));
  $('chart').replaceChildren();
  if(!bars.length){$('chart').innerHTML='<p>No Hindi used in this period yet. Copy or insert your first draft to see it here.</p>';return;}
  if(!bars.length)return;
  for(const row of bars){
    const col=document.createElement('div');col.className='col';col.title=row.date+' · '+row.words+' Hindi words';
    const bar=document.createElement('i');bar.style.height=Math.round(row.words*75/peak)+'px';
    const title=document.createElement('span');title.textContent=row.date.slice(5);
    col.append(bar,title);$('chart').append(col);
  }
}
for(const b of document.querySelectorAll('[data-range]'))b.onclick=()=>{period=b.dataset.range;if(period==='day')$('historyDay').value=Core.today();renderReport();};
$('from').value=Core.shift(Core.today(),-29);$('through').value=Core.today();
$('from').onchange=$('through').onchange=renderReport;
function filename(){return 'Hindi-usage-'+current.start+'_'+current.end;}
on('xlsx',()=>Bridge.excel(Reports.workbook(current,scope()),filename()));
on('pdf',async()=>{
  if(Bridge.pdf)return Bridge.pdf(iosUsagePdf(current,scope()),filename());
  $('print').innerHTML=Reports.printReport(current,scope());
  if(Bridge.windows||Bridge.android)await Bridge.call('pdf',{name:filename()});else window.print();
});

window.addEventListener('storage',e=>{
 if(e.key==='account'||e.key===null){
  const saved=get('account',null),next=validAccount(saved)?saved:null;
  if(account?.uid!==next?.uid)switchIdentity(next);else if(account&&next)Object.assign(account,next);
  accountView();status();
 }else if(e.key===workKey()||e.key===key())applyState();
});
attachHistory();freshMail();
$('model').value=SaathiPack.embedded?'quality':'quick';
SaathiPack.ready.then(installed=>{modelView();$('model').value=installed?get('local-model','quality'):'quick';});
quick=get('offline-quick-'+owner(),false);
applyState();providerInputs();modelView();if(!account){page('account');loginHint();}Bridge.call('ready').then(accept).catch(e=>toast(e.message,true));
shortcutInfo();readShortcut();if(Bridge.extension)window.addEventListener('focus',readShortcut);
function resume(){if(account)sync().catch(()=>{});else updateScore();}
if(account)resume();window.addEventListener('online',resume);window.addEventListener('focus',resume);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)resume();});
setInterval(()=>{if(account&&!document.hidden&&navigator.onLine)resume();else if(!document.hidden)updateScore();},120000);
window.addEventListener('pagehide',()=>{Providers.forget();$('secret').value='';onlineMode=false;});
window.addEventListener('pageshow',()=>{providerStatus();status();refreshDraft();});

if(Bridge.platform==='Web'&&globalThis.isSecureContext&&document.querySelector('link[rel=manifest]')&&'serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{cached=true;status();}).catch(()=>toast('Web caching unavailable. Keep this tab open or use an installed package.',true));
}
