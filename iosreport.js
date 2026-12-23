'use strict';
// Produce paginated PDF text pages from counters only. No English or Hindi draft is read here.
function iosUsagePdf(report,scope) {
  const esc = t=>String(t).replace(/[^\x20-\x7e]/g,' ').replace(/[()\\]/g,'\\$&');
  const objects=['','<< /Type /Catalog /Pages 2 0 R >>','',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
  const pages=[];
  const count=Math.max(1,Math.ceil(report.rows.length/29));
  const vals=r=>[r.words,r.chars,r.uses];
  for(let i=0;i<count;i++){
    let content='0.06 0.18 0.32 rg\n';
    const line=(x,y,t,s=11,b=false)=>{content+='BT /'+(b?'B':'A')+' '+s+' Tf '+x+' '+y+' Td ('+esc(t)+') Tj ET\n';};
    const row=(y,title,fields,b)=>{line(44,y,title,11,b);fields.forEach((v,j)=>line([205,345,472][j],y,v,11,b));};
    line(44,786,'Rajbhasha Saathi',23,true);
    line(44,758,'Hindi usage report   /   '+report.start+' to '+report.end+' IST',14);
    line(44,735,scope,10);
    content+='0.92 0.95 1 rg 36 683 523 32 re f 0.06 0.18 0.32 rg\n';
    row(694,'Date (IST)',['Hindi words','Characters','Uses'],true);
    const active=report.rows.slice(i*29,i*29+29);
    active.forEach((v,j)=>row(667-j*18,v.date,vals(v),false));
    if(i===count-1)row(667-active.length*18-10,'Period total',vals(report.totals),true);
    line(44,74,'Selected entries only. Each unique English text counts on its first day of use.',9);
    line(44,58,'Characters include Devanagari letters and marks. Digits and spaces are excluded.',9);
    line(490,38,(i+1)+' / '+count,10);
    const stream=objects.length;objects.push('<< /Length '+content.length+' >>\nstream\n'+content+'endstream');
    pages.push(objects.length+' 0 R');
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /A 3 0 R /B 4 0 R >> >> /Contents '+stream+' 0 R >>');
  }
  objects[2]='<< /Type /Pages /Kids ['+pages.join(' ')+'] /Count '+count+' >>';
  let doc='%PDF-1.4\n',xref='xref\n0 '+objects.length+'\n0000000000 65535 f \n';
  for(let i=1;i<objects.length;i++){
    xref+=String(doc.length).padStart(10,'0')+' 00000 n \n';
    doc+=i+' 0 obj\n'+objects[i]+'\nendobj\n';
  }
  doc+=xref+'trailer\n<< /Root 1 0 R /Size '+objects.length+' >>\nstartxref\n'+doc.length+'\n%%EOF\n';
  return new TextEncoder().encode(doc);
}
