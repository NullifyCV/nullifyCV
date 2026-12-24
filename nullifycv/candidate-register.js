/* Local XLSX writer. No network, external relationships, formulas or persistent storage. */
(() => {
  'use strict';
  const ns = 'http://schemas.openxmlformats.org/';
  const main = ns + 'spreadsheetml/2006/main';
  const rel = ns + 'officeDocument/2006/relationships';
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const escape = value => String(value ?? '')
    .replace(/_x[0-9a-f]{4}_/gi, match => '_x005F_' + match.slice(1))
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '�')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\r','&#13;');
  function cell(col, row, value, style) {
    const start = '<c r="' + col + row + '" s="' + style + '"';
    if (Number.isSafeInteger(value)) return start + '><v>' + value + '</v></c>';
    return start + ' t="inlineStr"><is><t xml:space="preserve">' + escape(value) + '</t></is></c>';
  }
  function row(n, values, style, height=28) {
    return '<row r="'+n+'" ht="'+height+'" customHeight="1">' +
      values.map((v,i)=>cell('ABCDEFG'[i],n,v,i===3 && n>3 ? style : n<=3 ? style : n%2 ? 2 : 3)).join('') + '</row>';
  }
  function sheet(audit, ready) {
    const files = audit.files;
    const rows = [
      row(1,['INTERNAL ONLY   |   Candidate register   ·   '+audit.batch_id+'   ·   '+audit.timestamp.slice(0,10)],1,32),
      row(2,[ready ? 'Keep private. Match the batch ID on the ZIP before looking up a CV. Review each export before sharing.' :
        'Keep private. No customer ZIP available. No client filenames are assigned.'],5,32),
      row(3,['ID','Original filename','File in customer ZIP','Status','Detections','Unresolved','Action'],1)
    ];
    files.forEach((f,i)=>{
      const ok = ready && f.status==='redacted' && f.export_file;
      const failed = f.status==='error';
      const missing = f.status==='redacted' && !ok;
      const status = ok ? 'Redacted' : failed ? 'Failed' : missing ? 'ZIP unavailable' : 'Review required';
      const action = ok ? 'Check before sharing' : failed ? 'Check source and retry' : missing ? 'Retry batch' : 'Review manually';
      rows.push(row(i+4,[String(i+1).padStart(3,'0'),f.file,ok || '',status,
        f.pii_detected,f.unresolved_target_count,action],ok ? 4 : failed || missing ? 6 : 5,
        Math.min(380,Math.max(32,18*Math.ceil(f.file.length/29)))));
    });
    const widths=[10,46,34,25,17,18,29];
    return '<worksheet xmlns="'+main+'"><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+
      '<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+
      '</cols><sheetData>'+rows.join('')+'</sheetData><autoFilter ref="A3:G'+(files.length+3)+'"/>'+
      '<mergeCells count="2"><mergeCell ref="A1:G1"/><mergeCell ref="A2:G2"/></mergeCells></worksheet>';
  }
  function styles() {
    const colors=['194730','FFFFFF','F1F6F4','CEF1DF','FFF1C7','FFE1DF'];
    return '<styleSheet xmlns="'+main+'"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>'+
      '<fills count="8"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+
      colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/><bgColor indexed="64"/></patternFill></fill>').join('')+
      '</fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'+
      colors.map((_,i)=>'<xf numFmtId="0" fontId="'+(i===0?1:0)+'" fillId="'+(i+2)+'" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" horizontal="left" indent="1" wrapText="1"/></xf>').join('')+
      '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  }
  function build(audit,ready) {
    const book = new JSZip();
    const links = items => '<Relationships xmlns="'+ns+'package/2006/relationships">'+
      items.map(([kind,target],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/'+kind+'" Target="'+target+'"/>').join('')+'</Relationships>';
    book.file('[Content_Types].xml','<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      [['workbook.xml','sheet.main'],['styles.xml','styles'],['worksheets/sheet1.xml','worksheet']].map(([path,type])=>'<Override PartName="/xl/'+path+'" ContentType="'+mime+'.'+type+'+xml"/>').join('')+'</Types>');
    book.file('_rels/.rels',links([['officeDocument','xl/workbook.xml']]));
    book.file('xl/_rels/workbook.xml.rels',links([['worksheet','worksheets/sheet1.xml'],['styles','styles.xml']]));
    book.file('xl/workbook.xml','<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><sheets><sheet name="Internal register" sheetId="1" r:id="rId1"/></sheets></workbook>');
    book.file('xl/styles.xml',styles());
    book.file('xl/worksheets/sheet1.xml',sheet(audit,ready));
    return book.generateAsync({type:'blob',mimeType:mime+'.sheet',compression:'DEFLATE'});
  }
  function bind(audit,ready,download) {
    const button=document.getElementById('batch-register-btn');
    const info=document.getElementById('batch-register-status');
    if (!button || !info) return;
    button.hidden=false;
    button.disabled=false;
    info.textContent='Batch '+audit.batch_id+' · '+audit.files.length+' files';
    button.onclick=async function save() {
      if (button.disabled) return;
      button.disabled=true;
      try {
        const blob=await build(audit,ready);
        if (button.onclick===save) {
          download(blob,'NullifyCV_INTERNAL_'+audit.batch_id+'.xlsx');
          info.textContent='Batch '+audit.batch_id+' · Keep this register private.';
        }
      } catch {
        if (button.onclick===save) info.textContent='Excel unavailable. Use the internal JSON audit instead.';
      } finally {
        if (button.onclick===save) button.disabled=false;
      }
    };
  }
  window.ncvRegister={bind};
})();
