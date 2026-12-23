'use strict';
const Core=(()=>{
  const today=(when=Date.now())=>new Date(+when+19800000).toISOString().slice(0,10);
  const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  function period(key,now=today(),from,to){
    if(key==='custom'){
      if(!from||!to||from>to)throw Error('Choose valid dates with From on or before Through.');
      return [from,to];
    }
    const dow=new Date(now+'T00:00:00Z').getUTCDay();
    return [{day:now,week:shift(now,-((dow+6)%7)),month:now.slice(0,7)+'-01',year:now.slice(0,4)+'-01-01'}[key],now];
  }
  function count(s){
    let chars=0,words=0,inside=false;
    for(const ch of s.normalize('NFC')){
      const dev=/[\u0900-\u097f\uA8E0-\uA8FF]/u.test(ch);
      if(dev&&/\p{L}/u.test(ch)){chars++;if(!inside)words++;inside=true;}
      else if(dev&&/\p{M}/u.test(ch)){chars++;}
      else if(ch!=='\u200d'&&ch!=='\u200c')inside=false;
    }
    return {words,chars};
  }
  const empty=()=>({words:0,chars:0,uses:0});
  function plus(a,b){return {words:a.words+b.words,chars:a.chars+b.chars,uses:a.uses+b.uses};}
  function merge(...sets){
    const m={};for(const rows of sets)for(const r of rows)
      m[r.date]={date:r.date,...plus(m[r.date]||empty(),r)};
    return Object.values(m).sort((a,b)=>a.date.localeCompare(b.date));
  }
  function report(days,start,end){
    const rows=days.filter(x=>x.date>=start&&x.date<=end);
    return {start,end,rows,totals:rows.reduce(plus,empty())};
  }
  const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  function warnings(en,hi){
    const items=s=>(s.match(/\d+(?:[./:,-]\d+)*/g)||[]).sort().join(' ');
    const checks=[];
    if(items(en)!==items(hi))checks.push('Numbers, dates or times differ.');
    if(/\b(by|before|after|not|no|unless|shall|must|except|only|within)\b/i.test(en))checks.push('Check deadlines, obligations and exceptions.');
    if(/₹|\b(?:INR|Rs\.?|rupees?)\b/i.test(en))checks.push(/डॉलर|यूरो|पाउंड|\$|€|£/.test(hi)||!/(₹|रुप|रू[.०]|INR|Rs\.)/i.test(hi)?'Currency may have changed. Correct it before use.':'Verify the rupee amount and unit.');
    if(/[$€£%]|\b(lakh|crore|tonne|kg|million|billion|percent|am|pm)\b/i.test(en))checks.push('Verify amounts, units and times.');
    if(/\b(never|without|prohibited|cannot|mandatory|required|forbidden|avoid|may|should|cannot|must|no|not|shall|only|unless)\b/i.test(en)&&!checks.length)checks.push('Check the instruction and any restrictions.');
    if(hi.split('\n').length!==en.split('\n').length)checks.push('Line counts differ. Office formatting may change.');
    const codes=en.match(/\b[A-Z][A-Z0-9/-]{1,}\b/g)||[];
    if(codes.some(c=>!hi.includes(c)&&!['NOTICE','OFFICE','ORDER','CIRCULAR','SUBJECT','DATE','TO','FROM'].includes(c)))checks.push('Check abbreviations and reference codes.');
    return checks.join(' ');
  }
  function combine(en,hi,sep,position='below'){
    const [first,second]=position==='above'?[hi,en]:[en,hi];
    return first+(first.endsWith('\n')?'':'\n')+sep+'\n'+second;
  }
  function separator(line,position){
    return position==='above'&&line==='— हिंदी —'?'— English —':line;
  }
  // The mail client adds the signature. Never add it to the provider request or the clipboard.
  function usage(hi,signature='',email=false){
    const body=count(hi), sig=signature.trim();
    const normalizeLines=t=>t.normalize('NFC').trim().replace(/\s+/gu,' ');
    const suffix=normalizeLines(sig), output=normalizeLines(hi);
    const present=!!email&&!!suffix&&(output===suffix||output.endsWith(' '+suffix));
    const extra=email&&body.words&&!present?count(sig):{words:0,chars:0};
    return {body,extra,present,words:body.words+extra.words,chars:body.chars+extra.chars};
  }
  return {today,shift,period,count,empty,plus,merge,report,random,warnings,combine,usage,separator};
})();
if(typeof module!=='undefined')module.exports=Core;
