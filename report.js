'use strict';
// A small uncompressed ZIP writer for an OOXML workbook. No external libraries or network.
const Reports=(()=>{
  const encode=s=>new TextEncoder().encode(s);
  function crc(bytes){let c=-1;for(let v of bytes){c^=v;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^-1)>>>0;}
  function zip(files){
    let out=[],dir=[];
    const w=n=>[n&255,n>>>8&255],d=n=>[...w(n),...w(n>>>16)];
    for(let [name,xml] of Object.entries(files)){
      const ns=encode(name),data=encode(xml),i=out.length;
      const h=[...w(20),...w(0),...w(0),...w(0),...w(33),...d(crc(data)),...d(data.length),...d(data.length),...w(ns.length),0,0];
      out.push(...d(0x04034b50),...h,...ns);for(let b of data)out.push(b);
      dir.push(...d(0x02014b50),...w(20),...h,...w(0),...w(0),...w(0),...d(0),...d(i),...ns);
    }
    const n=Object.keys(files).length,i=out.length;
    out.push(...dir,...d(0x06054b50),...d(0),...w(n),...w(n),...d(dir.length),...d(i),...w(0));
    return new Uint8Array(out);
  }
  const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const data=r=>[r.words,r.chars,r.uses];
  const headers=['Date (IST)','Hindi words','Characters','Uses'];
  function workbook(r,scope){
    let ns='http://schemas.openxmlformats.org/',book=ns+'spreadsheetml/2006/main',doc=ns+'officeDocument/2006/relationships';
    const rels=paths=>'<Relationships xmlns="'+ns+'package/2006/relationships">'+paths.map(([k,t],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+doc+'/'+k+'" Target="'+t+'"/>').join('')+'</Relationships>';
    const rows=[['Rajbhasha Saathi   /   Hindi usage  ·  Selected translations'],[r.start+'   to   '+r.end+'   ·   '+scope],headers,
      ...r.rows.map(x=>[x.date,...data(x)]),['Total',...data(r.totals)]];
    const cell=(v,ref,style)=>'<c r="'+ref+'" s="'+style+'" '+(typeof v==='number'?'><v>'+v+'</v>':'t="inlineStr"><is><t>'+esc(v)+'</t></is>')+'</c>';
    const xml=rows.map((line,i)=>'<row r="'+(i+1)+'" ht="'+(i===0?30:22)+'" customHeight="1">'+line.map((v,j)=>cell(v,'ABCD'[j]+(i+1),i===0||i===2?1:i===rows.length-1?2:0)).join('')+'</row>').join('');
    return zip({
      '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+[['workbook','sheet.main'],['worksheets/sheet1','worksheet'],['styles','styles']].map(([f,t])=>'<Override PartName="/xl/'+f+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+t+'+xml"/>').join('')+'</Types>',
      '_rels/.rels':rels([['officeDocument','xl/workbook.xml']]),
      'xl/_rels/workbook.xml.rels':rels([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]),
      'xl/workbook.xml':'<workbook xmlns="'+book+'" xmlns:r="'+doc+'"><sheets><sheet name="Hindi usage" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/styles.xml':'<styleSheet xmlns="'+book+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+['FF13325C','FFDDEAFF'].map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+'</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3">'+[[0,0],[1,2],[0,3]].map(([f,b])=>'<xf numFmtId="0" fontId="'+f+'" fillId="'+b+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" indent="1"/></xf>').join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+book+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="4" width="22" customWidth="1"/></cols><sheetData>'+xml+'</sheetData><mergeCells count="2"><mergeCell ref="A1:D1"/><mergeCell ref="A2:D2"/></mergeCells><pageSetup orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>'
    });
  }
  function table(r){
    const line=(vals,tag='td')=>'<tr>'+vals.map(x=>'<'+tag+'>'+esc(typeof x==='number'?x.toLocaleString('en-IN'):x)+'</'+tag+'>').join('')+'</tr>';
    return '<table><thead>'+line(headers,'th')+'</thead><tbody>'+r.rows.slice().reverse().map(x=>line([x.date,...data(x)])).join('')+'</tbody><tfoot>'+line(['Total',...data(r.totals)])+'</tfoot></table>';
  }
  function printReport(r,scope){
    return '<h1>Rajbhasha Saathi</h1><h2>Hindi usage report</h2><p>'+esc(scope)+' · '+r.start+' to '+r.end+' · IST</p><p>'+r.totals.words+' Hindi words &nbsp; / &nbsp; '+r.totals.chars+' characters &nbsp; / &nbsp; '+r.totals.uses+' uses</p>'+table(r)+'<p>Active days only. Characters include Devanagari letters and marks. Only selected entries count. Each English text counts once, on its first day of use.</p>';
  }
  return {workbook,table,printReport};
})();
if(typeof module!=='undefined')module.exports=Reports;
