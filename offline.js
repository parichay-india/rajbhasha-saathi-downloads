'use strict';
// Paragraph framing and office vocabulary. Only the chosen segments reach the local model.
const Offline=(()=>{
 const labels=new Map(Object.entries({
   'office order':'कार्यालय आदेश','office orders':'कार्यालय आदेश','order':'आदेश','notice':'सूचना',
   'meeting notice':'बैठक की सूचना','notice of meeting':'बैठक की सूचना','review meeting':'समीक्षा बैठक',
   'progress report':'प्रगति प्रतिवेदन','monthly progress report':'मासिक प्रगति प्रतिवेदन','monthly review meeting':'मासिक समीक्षा बैठक',
   'please bring the progress report':'कृपया प्रगति प्रतिवेदन साथ लाएँ।','please attend the meeting on time':'कृपया समय पर बैठक में उपस्थित हों।',
   'steel authority of india limited':'स्टील अथॉरिटी ऑफ इंडिया लिमिटेड','digital transformation division':'डिजिटल परिवर्तन प्रभाग',
   'public notice':'सार्वजनिक सूचना','circular':'परिपत्र','office circular':'कार्यालय परिपत्र',
   'memorandum':'ज्ञापन','office memorandum':'कार्यालय ज्ञापन','notification':'अधिसूचना',
   'minutes of the meeting':'बैठक का कार्यवृत्त','minutes of meeting':'बैठक का कार्यवृत्त',
   'agenda':'कार्यसूची','agenda for the meeting':'बैठक की कार्यसूची','subject':'विषय','sub':'विषय',
   'date':'दिनांक','dated':'दिनांक','time':'समय','venue':'स्थान','reference':'संदर्भ',
   'reference no':'संदर्भ संख्या','ref':'संदर्भ','ref no':'संदर्भ संख्या','ref. no':'संदर्भ संख्या','letter no':'पत्र संख्या',
   'office order no':'कार्यालय आदेश संख्या','order no':'आदेश संख्या','circular no':'परिपत्र संख्या',
   'no':'संख्या','officer':'अधिकारी','to':'सेवा में','from':'प्रेषक','through':'माध्यम','copy to':'प्रतिलिपि',
   'copy forwarded to':'प्रतिलिपि प्रेषित','copy':'प्रतिलिपि','cc':'प्रतिलिपि',
   'enclosure':'संलग्नक','enclosures':'संलग्नक','encl':'संलग्नक','annexure':'अनुलग्नक',
   'department':'विभाग','division':'प्रभाग','name':'नाम','name of the employee':'कर्मचारी का नाम',
   'employee no':'कर्मचारी संख्या','designation':'पदनाम','signature':'हस्ताक्षर',
   'remarks':'टिप्पणी','sl. no':'क्र. सं.','serial no':'क्रम संख्या','s. no':'क्र. सं.',
   'description':'विवरण','quantity':'मात्रा','unit':'इकाई','rate':'दर','amount':'राशि','total':'कुल',
   'grand total':'कुल योग','status':'स्थिति','progress':'प्रगति','target':'लक्ष्य',
   'action taken':'की गई कार्रवाई','action taken report':'कार्रवाई रिपोर्ट',
   'responsibility':'उत्तरदायित्व','due date':'नियत तिथि','last date':'अंतिम तिथि',
   'dear sir':'महोदय','dear madam':'महोदया','sir':'महोदय','madam':'महोदया',
   'dear sir/madam':'महोदय/महोदया','sir/madam':'महोदय/महोदया','dear colleagues':'प्रिय सहकर्मियों',
   'yours faithfully':'भवदीय','yours sincerely':'भवदीय','regards':'सादर','best regards':'सादर',
   'thank you':'धन्यवाद','thanking you':'धन्यवाद','thanks':'धन्यवाद',
   'for information':'सूचनार्थ','for necessary action':'आवश्यक कार्रवाई हेतु',
   'for information and necessary action':'सूचनार्थ एवं आवश्यक कार्रवाई हेतु',
   'for approval':'अनुमोदनार्थ','for kind approval':'कृपया अनुमोदनार्थ','submitted for approval':'अनुमोदनार्थ प्रस्तुत',
   'confidential':'गोपनीय','strictly confidential':'अति गोपनीय','urgent':'अत्यावश्यक','important':'महत्त्वपूर्ण',
   'general manager':'महाप्रबंधक','chief general manager':'मुख्य महाप्रबंधक','senior manager':'वरिष्ठ प्रबंधक',
   'manager':'प्रबंधक','executive director':'कार्यपालक निदेशक','director':'निदेशक',
   'chairman':'अध्यक्ष','human resources':'मानव संसाधन','finance and accounts':'वित्त एवं लेखा',
   'digital transformation division':'डिजिटल परिवर्तन प्रभाग','government of india':'भारत सरकार',
   'ministry of steel':'इस्पात मंत्रालय','steel authority of india limited':'स्टील अथॉरिटी ऑफ इंडिया लिमिटेड',
   'bokaro steel plant':'बोकारो इस्पात संयंत्र','sail':'सेल (SAIL)','ranchi':'राँची',
   'registered office':'पंजीकृत कार्यालय','corporate office':'निगमित कार्यालय'
 }));
 const protectedRE=/(?:https?:\/\/|www\.)[^\s<>]*[\w/#=%+-]|[a-zA-Z0-9_.+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|\b(?=[A-Z0-9./_-]*[A-Z])(?:[A-Z0-9]+[\/_-]){1,}[A-Z0-9]+\b|\b(?:SAIL|SDTD|BSL|DSP|BSP|RSP|ISP|IISCO|CRM|HDGL|CIG|PPC|HR|CAG|SAP|GST|PAN|ITR|CPSE|ERP|SOP|NOC|PDF|XLSX|PPT|ISO|FY|INR)\b|\b[A-Z]{2,6}\d+[A-Z0-9]*\b/g;
 function split(s){
   const parts=[];let a=0;
   // Preserve spaces and newlines, abbreviated titles, decimals and dates.
   for(const m of s.matchAll(/[.!?।]+["'”’)]*(?=\s|$)/gu)){
     if(m[0]==='.'&&/(?:\b(?:Mr|Ms|Mrs|Dr|Prof|Sr|Jr|No|Ref|Rs|Dept|Ltd|Shri|Smt|Engg|approx|incl|e\.g|i\.e|etc|viz)|\b[A-Z])$/i.test(s.slice(a,m.index)))continue;
     const end=m.index+m[0].length;
     parts.push(s.slice(a,end));a=end;
   }
   if(a<s.length)parts.push(s.slice(a));return parts;
 }
 function casing(s){
   if(!/[a-z]/.test(s)&&/[A-Z]{4}/.test(s)){
     s=s.replace(/[A-Z]{2,}/g,w=>/^(SAIL|SDTD|BSL|RSP|DPS|BSP|GST|PDF|ERP|AM|PM|HR|IT|SAP|PPC|SOP)$/.test(w)?w:w.toLowerCase());
     s=s.replace(/^[a-z]/,c=>c.toUpperCase());
   }
   return s;
 }
 function tokeniseProtected(s){
   let seq=8721;const map=new Map();
   const safe=s.replace(protectedRE,t=>{
     while(s.includes(String(seq)))seq++;
     const key=String(seq++); map.set(key,t);return key;
   });
   return {safe,map};
 }
 function restore(hi,map){
   for(const [key,value] of map){
     const re=new RegExp('(^|[^0-9])'+key+'(?![0-9])','g');
     if((hi.match(re)||[]).length!==1)return null;
     hi=hi.replace(re,(_,prefix)=>prefix+value);
   }
   return hi;
 }
 let serial=Promise.resolve();
 async function boot(){
   if(typeof Paar==='undefined')throw Error('Missing offline engine. Extract the entire package.');
   return Paar;
 }
 async function draft(text,{signal,progress=()=>{},terms=[],quality=false}={}){
   if(!text.trim()||text.length>12000)throw Error('Use 1 to 12,000 characters.');
   if(!/[a-z]/i.test(text))throw Error('Include a sentence or heading in English.');
   const engine=quality?globalThis.Indic:await boot();
   if(!engine)throw Error("Choose Quick or install the Quality pack.");
   const glossary=new Map(terms.map(([a,b])=>[a.trim().toLowerCase(),b.trim()]));
   const check=()=>{if(signal?.aborted)throw Error('Cancelled');};
   const pieces=text.split(/(\r\n|[\n\t\r])/),cache=new Map();
   let matched=0,neural=0,flagged=false,done=0;
   const total=pieces.filter(s=>/[a-z]/i.test(s)).length;
   async function line(s,depth=0){
     check();
     if(!/[a-z]/i.test(s))return s;
     const raw=s,blank=s.match(/^\s*/)[0],trail=s.match(/\s*$/)[0];s=s.trim();
     if(blank||trail)return blank+await line(s,depth)+trail;
     if(depth>12)throw Error('Please split this section into shorter paragraphs.');
     if(cache.has(s))return cache.get(s);
     const bullet=s.match(/^(?:[•▪●◦*–—-]|\(?[0-9]{1,4}[.)]|\(?[a-zA-Z][)]|[a-zA-Z][.]|\(?[ivxIVX]{1,5}\))\s+/);
     if(bullet)return bullet[0]+await line(s.slice(bullet[0].length),depth+1);
     if(glossary.has(s.toLowerCase())){matched++;return glossary.get(s.toLowerCase());}
     const head=s.match(/^([A-Za-z][A-Za-z .&/]{0,55}?)(\.?\s*(?:[:：,]|[–—-](?=\s))\s*|\.?$)(.*)$/u);
     const refNo=s.match(/^(?:ref(?:erence)?\.?|office order|letter|order|circular)\s+no\.?(?:[ :]+)(.*)$/i);
     if(refNo){
       const label=s.match(/^([a-z. ]+?)\s+no\b/i)[1].toLowerCase().replace(/\./g,'');
       matched++;return (labels.get(label+' no')||'संदर्भ संख्या')+': '+await line(refNo[1],depth+1);
     }
     if(head){
       const key=head[1].toLowerCase().trim();
       const match=glossary.get(key)||labels.get(key);
       if(match&&!(key==='no'&&!head[3])){matched++;return match+head[2].replace(/^\./,'')+await line(head[3],depth+1);}
     }
     const parts=split(s);
     if(parts.length>1){let out='';for(const f of parts)out+=await line(f,depth+1);return out;}
     const cleaned=casing(s).replace(/₹\s*(?=\d)/g,'Rs. ').replace(/\bINR\s*(?=\d)/g,'Rs. ');
     const {safe,map}=tokeniseProtected(cleaned);
     if(!/[a-z]/i.test(safe))return raw;
     const ids=engine.tokenize(safe);
     if(ids.length>128){
       const gaps=Array.from(s.matchAll(/\s+/g),m=>m.index);
       if(!gaps.length)throw Error('Please split a long word or reference into shorter parts.');
       const mid=s.length/2,cut=gaps.reduce((a,b)=>Math.abs(a-mid)<Math.abs(b-mid)?a:b);
       flagged=true;
       return await line(s.slice(0,cut),depth+1)+await line(s.slice(cut),depth+1);
     }
     const translated=await engine.infer(ids,2,signal);
     check();neural++;
     let result=restore(translated,map);
     if(map.size)flagged=true;
     if(result)result=result.replace(/आपसे अनुरोध (है|किया जाता है) कि वे /g,'आपसे अनुरोध $1 कि आप ');
     if(!result&&map.size){
       // Fallback preserves every protected identifier even if the decoder changed a placeholder.
       flagged=true;result='';let off=0;
       for(const m of s.matchAll(protectedRE)){
         result+=await line(s.slice(off,m.index),depth+1)+m[0];off=m.index+m[0].length;
       }
       result+=await line(s.slice(off),depth+1);
     }
     if(!result||!/[\u0900-\u097f]/.test(result))flagged=true;
     if(ids.includes(quality?3:1)||s.includes('₹'))flagged=true;
     cache.set(raw,result||raw);return result||raw;
   }
   let hindi='',lastPaint=Date.now();
   for(const s of pieces){
     check();hindi+=await line(s);
     if(/[a-z]/i.test(s))progress(++done,total);
     if(Date.now()-lastPaint>35){await new Promise(resolve=>setTimeout(resolve,0));lastPaint=Date.now();check();}
   }
   if(!/[\u0900-\u097f]/.test(hindi))throw Error('Try a full English sentence. Identifiers and links are kept unchanged.');
   if(hindi.length>30000)throw Error('Select less text for this draft.');
   return {hindi,matched,neural,flagged};
 }
 function translate(text,opts){
   const t=serial.then(()=>draft(text,opts));serial=t.catch(()=>{});return t;
 }
 return {translate,words:labels.size};
})();
if(typeof module!=='undefined')module.exports=Offline;
