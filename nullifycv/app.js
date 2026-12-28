/* ── NullifyCV · app.js v2.3.1 ───────────────────────────────────────────── */
/* PDF export rebuilds rendered pages with selected redactions in pixels.   */
/* mammoth.js handles DOCX → clean text output                                */
'use strict';

function initPdfJs() {
  if (typeof pdfjsLib !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc =
      '/vendor/pdfjs-6.5.438/pdf.worker.min.mjs';
  }
}

let currentFile=null,detectedPII=[],redactedText='',auditData=null;
let pdfPositions=[];  // stores {text, x, y, w, h, page} for PDF coordinate redaction
let currentMode='standard';  // tracks the active redaction mode (standard/bias/client/eeoc)

const MODES={
  standard:{name:1,contact:1,location:1,gradyear:1},
  bias:{name:1,contact:1,location:1,gradyear:1,school:1,pronouns:1,photos:1},
  client:{name:1,contact:1,urls:1,metadata:1,photos:1},
  eeoc:{name:1,contact:1,location:1,gradyear:1,school:1,pronouns:1,urls:1,metadata:1,photos:1},
};

const PII_PATTERNS=[
  {key:'contact',type:'EMAIL',label:'Email address',conf:'high',
   re:/(?<=(?:^|\n)[ \t]*(?:(?:[Cc]ontact|[Ee]-?mail)[ \t]*:[ \t]*)?)(?:[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+)*@[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?(?:\.[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?)*\.?[ \t]*\r?\n[ \t]*[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?(?:\.[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?)*\.[\p{L}\p{M}]{2,}(?![\p{L}\p{M}\p{N}_@-]|\.[\p{L}\p{M}\p{N}-])|[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+)*\.[ \t]*\r?\n[ \t]*[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+)*@[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?(?:\.[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?)*\.[\p{L}\p{M}]{2,}(?![\p{L}\p{M}\p{N}_@-]|\.[\p{L}\p{M}\p{N}-]))|(?<![\p{L}\p{M}\p{N}.!#$%&'*+/=?^_`{|}~@-])[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+(?:\.[\p{L}\p{M}\p{N}!#$%&'*+/=?^_`{|}~-]+)*(?:[ \t]*\r?\n[ \t]*)?@(?:[ \t]*\r?\n[ \t]*)?[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?(?:\.[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{M}\p{N}])?)*\.[\p{L}\p{M}]{2,}(?![\p{L}\p{M}\p{N}_@-]|\.[\p{L}\p{M}\p{N}-])/gu},
  // Explicit international prefixes and bounded national digit counts.
  {key:'contact',type:'PHONE',label:'Phone number',conf:'high',
   re:/(?<![\w+\d])(?:\+|00)(?:(?:31|33|34|41|32)[\s.-]*(?:\(0\)[\s.-]*)?(?:\d[\s.-]*){8}\d|44[\s.-]*(?:\(0\)[\s.-]*)?(?:\d[\s.-]*){9}\d|49[\s.-]*(?:\(0\)[\s.-]*)?(?:\d[\s.-]*){9,10}\d|1[\s.-]*(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4})(?![\w]|[\s.-]+\d)/g},
  {key:'contact',type:'PHONE',label:'Phone number',conf:'high',
   re:/(?<![\w+\d])(?:0(?:\d[\s.-]*){8}\d|(?:\(\d{3}\)|\d{3})[\s.-]*\d{3}[\s.-]*\d{4})(?![\w]|[\s.-]+\d)/g},
  {key:'location',type:'POSTCODE',label:'Postcode',conf:'high',
   re:/\b[1-9]\d{3}\s?[A-Z]{2}\b/g},
  {key:'location',type:'ZIP',label:'Zip code',conf:'high',
   re:/\b\d{5}(?:-\d{4})?\b/g},
  {key:'location',type:'CITY',label:'City',conf:'high',
   re:/\b(?:Amsterdam|Rotterdam|Den Haag|Utrecht|Eindhoven|Tilburg|Groningen|Almere|Breda|Nijmegen|Enschede|Haarlem|Arnhem|Zaanstad|Amersfoort|Apeldoorn|'s-Hertogenbosch|Hoofddorp|Maastricht|Leiden|Dordrecht|Zoetermeer|Zwolle|Deventer|Delft|Alkmaar|Heerlen|Venlo|Leeuwarden|Amstelveen|Hilversum|Purmerend|Roosendaal|Middelburg|Assen|Lelystad|Emmen|Helmond|Ede|Sittard|Gouda|Hengelo|Almelo|Zaandam|Vlaardingen|Schiedam)\b/g},
  {key:'location',type:'CITY_ST',label:'City, state',conf:'high',
   re:/\b[A-Z][a-z]+(?:\s[A-Z][a-z]+)?,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/g},
  {key:'contact',type:'ADDRESS',label:'Street address',conf:'high',
   re:/\b\d{1,5}\s+[A-Z][a-z]+(?:\s[A-Za-z]+){1,4}(?:\s(?:St|Ave|Blvd|Dr|Rd|Ln|Ct|Way|Pl|straat|laan|weg|plein|dreef|singel|kade|dijk|gracht)\.?)\b/gi},
  // Dutch address format: streetname (ending in straat/laan/weg/etc) + number, sometimes + addition
  {key:'contact',type:'ADDRESS',label:'Street address',conf:'high',
   re:/\b[A-Z][a-zA-Z\u00C0-\u024F]+(?:straat|laan|weg|plein|dreef|singel|kade|dijk|gracht|hof|park|baan|hoek|berg|ring|wal)\s+\d{1,5}(?:\s*[A-Z](?:\s+\d{1,4}\s*[A-Z]{0,2})?)?\b/g},
  // Graduation year — explicit graduation context only.
  // Matches: "Class of 2020", "Graduated: 2020", and English month+year forms
  // typical of US graduation conventions (May/June/December 2020).
  // Dutch month names are deliberately NOT included here: in Dutch CVs, work
  // history is commonly written as "januari 2020 - juni 2022", and recruiters
  // need that timeline visible. Dutch graduation years tend to appear as
  // standalone years which are no longer redacted by default.
  {key:'gradyear',type:'GRAD_YR',label:'Graduation year',conf:'high',
   re:/\b(?:Class of |Graduated?:?\s*|(?:May|June|December)\s+)(?:19|20)\d{2}\b/g},
  // NOTE: The previous "YEAR (age proxy)" rule that matched any naked year between
  // 1940 and 2016 has been removed — it was incorrectly redacting employment-history
  // dates (e.g. "Jan 2016 – Jan 2019" had its 2016 barred). Recruiters need the
  // work timeline visible to evaluate candidates. Date-of-birth is still caught
  // by the dedicated DOB patterns below, which require a labeled field or a
  // day+month+year pattern that work-history dates don't share.
  {key:'urls',type:'LINKEDIN',label:'LinkedIn URL',conf:'high',
   re:/(?:linkedin\.com\/in\/)[A-Za-z0-9\-_%]+/gi},
  {key:'urls',type:'URL',label:'URL',conf:'high',
   re:/https?:\/\/[^\s"'<>]+/gi},
  {key:'pronouns',type:'PRONOUN',label:'Pronouns',conf:'high',
   re:/\b(?:He\/Him|She\/Her|They\/Them|he\/him|she\/her|they\/them|hij\/hem|zij\/haar)\b/g},
  {key:'school',type:'SCHOOL',label:'School name',conf:'high',
   re:/\b(?:Universiteit\s+(?:van\s+)?[A-Z][a-z]+(?:\s[A-Z][a-z]+)*|Hogeschool\s+[A-Z][a-z]+(?:\s[A-Z][a-z]+)*|University of [A-Z][a-z]+(?:\s[A-Z][a-z]+)*|[A-Z][a-z]+(?:\s[A-Z][a-z]+)*\s+University|[A-Z][a-z]+(?:\s[A-Z][a-z]+)*\s+College|MIT|UCLA|USC|NYU|CMU|TU Delft|TU Eindhoven|UvA|VU Amsterdam)\b/g},
  // Single-line name as the FIRST line of the document (e.g. "Jane Doe").
  // Anchored at absolute start of text (no /m flag), so it only matches if the
  // name is the very first content. Uses literal space (not \s) so it cannot
  // bleed across newlines into subsequent lines. The /g flag is required for
  // the scanForPII loop — without it, re.exec stays at lastIndex 0 and
  // infinite-loops. With /g but no /m, ^ still only matches position 0.
  {key:'name',type:'NAME',label:'Full name',conf:'high',
   re:/^[A-Z][a-zA-Z\u00C0-\u024F\-]+(?: [A-Z][a-zA-Z\u00C0-\u024F\-]+){1,3}(?=\n|$)/g},
  // Multi-line name: two single capitalized words on consecutive lines starting at document start.
  // Anchored at absolute document start to avoid false positives mid-document.
  {key:'name',type:'NAME',label:'Full name (multi-line)',conf:'high',
   re:/^[A-Z][a-zA-Z\u00C0-\u024F\-]{2,30}\n[A-Z][a-zA-Z\u00C0-\u024F\-]{2,30}(?=\n|$)/g},
  {key:'contact',type:'DOB',label:'Date of birth',conf:'high',
   re:/\b(?:geboortedatum|geboren op|date of birth|dob|geburtsdatum|geboren am|date de naissance|né\(?e?\)? le|fecha de nacimiento|nacido el|nascido em|data di nascita):?\s*\d{1,2}[\s\-\/]\d{1,2}[\s\-\/]\d{2,4}\b/gi},
  {key:'contact',type:'DOB',label:'Date of birth',conf:'med',
   re:/\b\d{1,2}\s+(?:januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december)\s+\d{4}\b/gi},
  // Nationality — labeled-field only, multi-language. Requires "Label: value"
  // form with an explicit colon to avoid false positives on body-text mentions
  // (e.g. "Nationality is not relevant to..."). Captures up to 60 chars of value
  // on the same line. EEOC-mode redaction target: nationality is a protected
  // characteristic. We deliberately do NOT try to detect free-text mentions
  // ("I am a Dutch citizen") because the false-positive risk is too high.
  {key:'contact',type:'NATIONALITY',label:'Nationality',conf:'high',
   re:/\b(?:nationaliteit|nationality|citizenship|staatsangehörigkeit|nationalität|nationalité|nacionalidad|nacionalidade|nazionalità)\s*:\s*[^\n\r]{1,60}/gi},
  {key:'contact',type:'BSN',label:'BSN / National ID',conf:'high',
   re:/\b(?:BSN|burgerservicenummer):?\s*\d{8,9}\b/gi},
];

const $=id=>document.getElementById(id);
const fmtSize=b=>b<1024?b+' B':b<1048576?Math.round(b/1024)+' KB':(b/1048576).toFixed(1)+' MB';
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const slp=ms=>new Promise(r=>setTimeout(r,ms));
function setStatus(msg,pct){$('stxt').textContent=msg;$('pbar').style.width=pct+'%';}
function showError(msg){const e=$('err');e.textContent='⚠ '+msg;e.classList.add('show');}
function clearError(){$('err').classList.remove('show');}
function getActiveKeys(){
  const k={};
  // Keys from UI toggle cards (visible categories the user can toggle)
  document.querySelectorAll('.tcard.on').forEach(c=>{k[c.dataset.key]=1});
  // Mode-only keys that have no UI card (e.g. photos — driven entirely by mode selection)
  const modeKeys = MODES[currentMode] || {};
  if (modeKeys.photos) k.photos = 1;
  return k;
}

function setMode(mode,btn){
  const previousMode = currentMode;
  currentMode = mode;
  document.querySelectorAll('.tab').forEach(t=>{t.classList.remove('on');t.setAttribute('aria-selected','false');});
  btn.classList.add('on');btn.setAttribute('aria-selected','true');
  const cfg=MODES[mode]||{};
  document.querySelectorAll('.tcard').forEach(card=>{
    const on=!!cfg[card.dataset.key];
    card.classList.toggle('on',on);
    card.setAttribute('aria-checked',on?'true':'false');
    card.querySelector('.tbox').textContent=on?'✓':'';
  });
  updateBatchModeBanner();
  // Analytics: which modes do users actually explore?
  // Helps answer: should Bias Strip be the default? Is EEOC ever used?
  // Only fire when user actually changed mode (not initial setup).
  if (window.va && previousMode && previousMode !== mode) {
    window.va('event', { name: 'mode_changed', from: previousMode, to: mode });
  }
}

/* Updates the mode-indicator banner in the batch section so users always see
   which mode their next batch run will use. Called on init and after setMode. */
function updateBatchModeBanner(){
  const nameEl=document.getElementById('batch-mode-name');
  const targetsEl=document.getElementById('batch-mode-targets');
  if(!nameEl||!targetsEl)return;
  const labels={standard:'Standard PII',bias:'Bias Strip',client:'Client Submission',eeoc:'EEOC Blind Review'};
  nameEl.textContent=labels[currentMode]||'Standard PII';
  const keys=Object.keys(getActiveKeys());
  targetsEl.textContent=keys.length?keys.join(', '):'(no targets selected)';
}

/* Photo warning: surfaces when PDF contains photos that won't be redacted in current mode.
   Injects a warning banner above the status area, idempotent (safe to call multiple times). */
function showPhotoWarning(count) {
  let w = $('photoWarn');
  if (!w) {
    w = document.createElement('div');
    w.id = 'photoWarn';
    w.style.cssText = 'background:#fff8e1;border:1px solid #f0d585;color:#6b5418;padding:11px 14px;border-radius:6px;font-size:12px;line-height:1.55;margin:10px 0;display:flex;gap:10px;align-items:flex-start;';
    const status = $('ss') || $('stxt');
    if (status && status.parentNode) status.parentNode.insertBefore(w, status);
  }
  const plural = count === 1 ? '' : 's';
  w.innerHTML = '<span style="font-size:14px;line-height:1;">⚠</span><div><strong>'+count+' image'+plural+' detected but not redacted.</strong> Images are kept in <em>Standard</em> mode. Switch to <strong>Bias Strip</strong>, <strong>Client Submission</strong>, or <strong>EEOC Blind Review</strong> mode to select images for removal. Check every page before sharing.</div>';
  w.style.display = 'flex';
}
function hidePhotoWarning() {
  const w = $('photoWarn');
  if (w) w.style.display = 'none';
}

function toggleCard(el){
  if(el.classList.contains('tcard-locked')) { showUpgrade('target',el.dataset.key); return; }
  el.classList.toggle('on');
  const on=el.classList.contains('on');
  el.setAttribute('aria-checked',on?'true':'false');
  el.querySelector('.tbox').textContent=on?'✓':'';
  updateBatchModeBanner();
}

function dov(e){e.preventDefault();$('drop').classList.add('over');}
function ddr(e){e.preventDefault();$('drop').classList.remove('over');const f=e.dataTransfer.files[0];if(f)loadFile(f);}
function fsel(e){const f=e.target.files[0];if(f)loadFile(f);}

function loadFile(file, { restored = false } = {}){
  const ext=file.name.split('.').pop().toLowerCase();
  if(!['pdf','docx','doc'].includes(ext)){showError('Please upload a PDF or DOCX file.');return;}
  clearError();
  singleExport=null;
  currentFile=file;detectedPII=[];redactedText='';auditData=null;pdfPositions=[];
  hidePhotoWarning();
  $('fext').textContent=ext.toUpperCase();
  $('fname').textContent=file.name;
  $('fsize').textContent=fmtSize(file.size)+' · Ready to nullify';
  $('frow').classList.add('show');
  $('drop').style.display='none';
  const processButton=$('pbtn');
  processButton.disabled=false;
  processButton.onclick=go;
  processButton.textContent='Nullify & Download';
  setReprocessAvailable(false);
  ['piiwrap','ss','prev','pad'].forEach(id=>$(id).classList.remove('show'));
  // Analytics: a file was uploaded (no filename or content sent — just the format)
  if (!restored && window.va) window.va('event', { name: 'file_upload', format: ext });
  if(window.ncvFileChanged) window.ncvFileChanged();
}

function clearFile(){
  if(window.ncvFileChanged) setTimeout(()=>window.ncvFileChanged(),0);
  singleExport=null;
  currentFile=null;$('frow').classList.remove('show');$('drop').style.display='';
  $('pbtn').disabled=true;$('fi').value='';setReprocessAvailable(false);clearError();pdfPositions=[];
  hidePhotoWarning();
  ['piiwrap','ss','prev','pad'].forEach(id=>$(id).classList.remove('show'));
}

/* Lets a paid user adjust redaction targets and run the same original CV again.
   No document bytes leave the browser and no second checkout is started. */
function setReprocessAvailable(available){
  const button=$('reprocess-btn');
  if(button)button.hidden=!available;
}
function reprocessCurrentCV(){
  if(!currentFile)return;
  if(window.va)window.va('event',{name:'reprocess_started',mode:currentMode,source:'single_cv'});
  go();
}

/* ── PDF: extract text WITH positions using pdf.js ───────────────────────── */
async function extractPDFData(file, trackBatchSource = false){
  if(typeof pdfjsLib==='undefined')
    throw new Error('pdf.js not loaded — please reload the page.');

  const ab=await file.arrayBuffer();
  // Keep a second copy of the raw bytes for pdf-lib to write onto
  const ab2=ab.slice(0);

  const pdf=await pdfjsLib.getDocument({
    data: ab,
    isEvalSupported: false,
    cMapUrl: '/vendor/pdfjs-6.5.438/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/vendor/pdfjs-6.5.438/standard_fonts/',
    wasmUrl: '/vendor/pdfjs-6.5.438/wasm/',
    iccUrl: '/vendor/pdfjs-6.5.438/iccs/'
  }).promise;
  let fullText='';
  const allItems=[];  // {str, x, y, w, h, pageNum, pageHeight}
  const allImages=[]; // {x, y, w, h, pageNum, source} — positions of embedded images
  const pageOpCounts=[]; // per-page operator counts for diagnostics
  const pageCanvases=[]; // {pageNum, canvas, scale} — for thumbnail extraction

  for(let p=1;p<=pdf.numPages;p++){
    const page=await pdf.getPage(p);
    const viewport=page.getViewport({scale:1});
    const pageHeight=viewport.height;
    const tc=await page.getTextContent();

    let pageText='',lastY=null,lastX=null;
    const firstItem = allItems.length;
    const standardTransform = [1, 0, 0, -1, 0, pageHeight];
    const batchPageGeometry = trackBatchSource &&
      viewport.transform.every((value, index) => value === standardTransform[index]);
    for(const item of tc.items){
      if(!item.str||!item.str.trim())continue;
      const x=item.transform[4];
      // pdf.js uses bottom-left origin; pdf-lib uses bottom-left too — same coordinate space
      const y=item.transform[5];
      const w=item.width||0;
      const h=item.height||10;

      if(lastY!==null&&Math.abs(y-lastY)>2){pageText+='\n';lastX=null;}
      if(lastX!==null&&x-lastX>3&&lastY!==null&&Math.abs(y-lastY)<=2)pageText+=' ';
      const start = pageText.length;
      pageText+=item.str;
      lastY=y;lastX=x+w;

      const sourceItem = {str:item.str,x,y,w,h,pageNum:p,pageHeight};
      if (trackBatchSource) {
        sourceItem.sourceStart = start;
        sourceItem.sourceEnd = pageText.length;
        const [a, b, c, d] = item.transform;
        sourceItem.maskCoordinatesSupported = batchPageGeometry &&
          a > 0 && b === 0 && c === 0 && d > 0;
      }
      allItems.push(sourceItem);
    }
    if (trackBatchSource) {
      // Keep offsets aligned with the exact string seen by the scanner.
      const left = pageText.length - pageText.trimStart().length;
      const right = pageText.trimEnd().length;
      for (let i = firstItem; i < allItems.length; i++) {
        const item = allItems[i];
        item.sourceStart = fullText.length + Math.max(item.sourceStart, left) - left;
        item.sourceEnd = fullText.length + Math.min(item.sourceEnd, right) - left;
      }
    }
    fullText+=pageText.trim()+'\n\n';

    /* ── Render page to canvas for later thumbnail extraction ────────────── */
    /* We render at moderate scale so we can crop accurate thumbnails of each
       detected image. Only renders if there are images to thumbnail. The
       canvas is kept in memory until the user is done with the picker. */
    try {
      const renderScale = 1.5; // 1.5× page dimensions for sharp thumbnails
      const renderViewport = page.getViewport({scale: renderScale});
      const canvas = document.createElement('canvas');
      canvas.width = renderViewport.width;
      canvas.height = renderViewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({canvasContext: ctx, viewport: renderViewport}).promise;
      pageCanvases.push({pageNum: p, canvas, scale: renderScale, height: pageHeight});
    } catch (e) {
      console.warn('Page render for thumbnails failed on page ' + p + ':', e);
    }

    /* ── Detect embedded images on this page ─────────────────────────────── */
    /* pdf.js exposes images via the operator list. Each image-painting op is
       preceded by transform ops that determine where the image lands on the
       page. We walk the operator list maintaining a transform stack and
       capture the resulting bounding box for every image draw call.
       
       Some PDF authoring tools (notably Canva and similar template tools)
       wrap images inside Form XObjects. We need to detect those by tracking
       the boundaries of the wrapping form and treating the form itself as
       the image area when the form contains no recognizable image op. */
    try {
      const ops = await page.getOperatorList();
      const OPS = pdfjsLib.OPS;
      // Transform stack — each entry is [a, b, c, d, e, f] (PDF transform matrix)
      let ctm = [1, 0, 0, 1, 0, 0];
      const stack = [];
      // Track form/group nesting and image-bearing forms
      const formStack = []; // each item: { startCtm, hadImage }
      // Diagnostic: counts of each op code seen, to help diagnose future failures
      const opCounts = {};

      const multiply = (m1, m2) => [
        m1[0]*m2[0] + m1[2]*m2[1],
        m1[1]*m2[0] + m1[3]*m2[1],
        m1[0]*m2[2] + m1[2]*m2[3],
        m1[1]*m2[2] + m1[3]*m2[3],
        m1[0]*m2[4] + m1[2]*m2[5] + m1[4],
        m1[1]*m2[4] + m1[3]*m2[5] + m1[5],
      ];

      const computeBoundingBox = (matrix) => {
        const [a, b, c, d, e, f] = matrix;
        const corners = [
          [e, f],
          [a + e, b + f],
          [c + e, d + f],
          [a + c + e, b + d + f],
        ];
        const xs = corners.map(c => c[0]);
        const ys = corners.map(c => c[1]);
        return {
          x: Math.min(...xs),
          y: Math.min(...ys),
          w: Math.max(...xs) - Math.min(...xs),
          h: Math.max(...ys) - Math.min(...ys),
        };
      };

      // Build a name lookup for ops so we can log unrecognized ones
      const opNames = {};
      for (const k in OPS) opNames[OPS[k]] = k;

      for (let i = 0; i < ops.fnArray.length; i++) {
        const fn = ops.fnArray[i];
        const args = ops.argsArray[i];
        const opName = opNames[fn] || ('op_' + fn);
        opCounts[opName] = (opCounts[opName] || 0) + 1;

        if (fn === OPS.save) {
          stack.push(ctm.slice());
        } else if (fn === OPS.restore) {
          if (stack.length) ctm = stack.pop();
        } else if (fn === OPS.transform) {
          ctm = multiply(ctm, args);
        } else if (fn === OPS.paintImageXObject ||
                   fn === OPS.paintInlineImageXObject ||
                   fn === OPS.paintJpegXObject ||
                   fn === OPS.paintImageMaskXObject) {
          // Direct image paint — capture its bounds via current transform
          const box = computeBoundingBox(ctm);
          if (box.w >= 20 && box.h >= 20) {
            allImages.push({ ...box, pageNum: p, source: 'direct' });
          }
          // Mark any active forms as containing an image (so we don't double-mark them)
          for (const f of formStack) f.hadImage = true;
        } else if (fn === OPS.beginGroup ||
                   fn === OPS.paintFormXObjectBegin ||
                   fn === OPS.beginAnnotation) {
          // Entering a form/group — record the matrix at this point
          formStack.push({ startCtm: ctm.slice(), hadImage: false });
        } else if (fn === OPS.endGroup ||
                   fn === OPS.paintFormXObjectEnd ||
                   fn === OPS.endAnnotation) {
          // Leaving a form/group — if it didn't contain a direct image but
          // had a non-trivial bounding box, it MIGHT be a wrapped image.
          // We don't auto-add these because too many forms are vector-only
          // (decorative shapes, frames). Just track them for diagnostics.
          formStack.pop();
        }
      }

      // Stash diagnostic info for the audit log
      pageOpCounts.push({ page: p, ops: opCounts, width:viewport.width, height:pageHeight,
        simple:batchPageGeometry && stack.length===0 && formStack.length===0 });
    } catch (e) {
      // If we can't read the operator list (corrupted PDF, unusual format),
      // we degrade gracefully — text redaction still works, photos may survive.
      console.warn('Image detection failed for page ' + p + ':', e);
    }
  }

  if(!fullText.trim())
    throw new Error('No text layer found in this PDF. It may be a scanned image — please export as DOCX.');

  if (trackBatchSource) {
    const leading = fullText.length - fullText.trimStart().length;
    for (const item of allItems) {
      item.sourceStart -= leading;
      item.sourceEnd -= leading;
    }
  }
  return {text:fullText.trim(), items:allItems, images:allImages, rawBytes:ab2, numPages:pdf.numPages, pageOpCounts, pageCanvases};
}

/* ── Photo discrimination heuristic ──────────────────────────────────────── */
/* Profile photos look different from decorative template shapes:
   - Aspect ratio: roughly square or portrait (0.5–2.0)
   - Size: between 4% and 30% of an A4 page (around 80×80 px to 350×400 px)
   - Page: photos are almost always on page 1 only
   - Position: typically in upper half or in a sidebar
   We err on the side of redacting — false positives (extra black box) are
   less harmful than false negatives (photo survives). */
// Position and shape only suggest a portrait. Never use this to exempt an image.
function portraitCandidate(img, height) {
  return img.pageNum===1 && img.w>=36 && img.h>=36 && img.w/img.h>=0.55 &&
    img.w/img.h<=1.35 && img.y+img.h/2>=height*0.68 && img.h<=height*0.32;
}
function filterToLikelyPhotos(images, numPages) {
  const A4_WIDTH = 595;   // PDF points (1pt = 1/72 inch)
  const A4_HEIGHT = 842;
  const A4_AREA = A4_WIDTH * A4_HEIGHT;

  const kept = [];
  const rejected = [];
  const rejectedReasons = {};

  for (const img of images) {
    const reasons = [];
    const aspect = img.h > 0 ? img.w / img.h : 0;
    const area = img.w * img.h;
    const areaPct = (area / A4_AREA) * 100;

    // Reject: too small (icons, tiny decorations)
    if ((img.w < 60 || img.h < 60) && !portraitCandidate(img, A4_HEIGHT)) {
      reasons.push('too_small');
    }
    // Reject: too large (full-page backgrounds)
    if (areaPct > 35) {
      reasons.push('too_large');
    }
    // Reject: extreme aspect ratio (banner strips, separator lines)
    if (aspect < 0.4 || aspect > 2.5) {
      reasons.push('extreme_aspect_ratio');
    }
    // Reject: not on page 1 (decorative template elements that repeat)
    if (img.pageNum > 1) {
      reasons.push('not_page_1');
    }

    if (reasons.length === 0) {
      kept.push(img);
    } else {
      rejected.push({...img, reasons});
      const key = reasons.join(',');
      rejectedReasons[key] = (rejectedReasons[key] || 0) + 1;
    }
  }

  return { kept, rejected, rejectedReasons };
}

/* ── Crop image thumbnail from rendered page canvas ──────────────────────── */
/* PDF coordinates have origin at bottom-left; canvas at top-left. We invert Y. */
function cropImageThumbnail(image, pageCanvases) {
  const pc = pageCanvases.find(p => p.pageNum === image.pageNum);
  if (!pc) return null;
  const {canvas, scale, height: pageHeight} = pc;

  // Transform PDF coords → canvas coords
  const cx = image.x * scale;
  const cy = (pageHeight - image.y - image.h) * scale; // flip Y
  const cw = image.w * scale;
  const ch = image.h * scale;

  // Clamp to canvas bounds (sometimes coords slightly exceed)
  const x = Math.max(0, Math.floor(cx));
  const y = Math.max(0, Math.floor(cy));
  const w = Math.min(canvas.width - x, Math.ceil(cw));
  const h = Math.min(canvas.height - y, Math.ceil(ch));
  if (w <= 0 || h <= 0) return null;

  // Draw to a smaller thumbnail canvas
  const THUMB_MAX = 140;
  const aspect = w / h;
  const thumbW = aspect > 1 ? THUMB_MAX : Math.round(THUMB_MAX * aspect);
  const thumbH = aspect > 1 ? Math.round(THUMB_MAX / aspect) : THUMB_MAX;

  const thumb = document.createElement('canvas');
  thumb.width = thumbW;
  thumb.height = thumbH;
  const tctx = thumb.getContext('2d');
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(canvas, x, y, w, h, 0, 0, thumbW, thumbH);
  return thumb.toDataURL('image/png');
}

/* ── Image picker UI ─────────────────────────────────────────────────────── */
/* Shows detected images as thumbnails with checkboxes. User selects which to
   redact. Returns a Promise that resolves with the array of selected images.
   Returns null if user cancels. */
function showImagePicker(images, pageCanvases, suggestedRedactions) {
  return new Promise((resolve) => {
    // Build thumbnails
    const items = images.map(img => ({
      img,
      thumb: cropImageThumbnail(img, pageCanvases),
      suggested: suggestedRedactions.some(s => s.x === img.x && s.y === img.y && s.pageNum === img.pageNum),
    }));

    // Skip the picker if there are no images at all
    if (items.length === 0) { resolve([]); return; }

    // Build the modal
    const overlay = document.createElement('div');
    overlay.className = 'imgpick-overlay';
    overlay.innerHTML = `
      <div class="imgpick-modal" role="dialog" aria-modal="true" aria-labelledby="imgpick-title">
        <div class="imgpick-header">
          <h3 id="imgpick-title">Which images should be redacted?</h3>
          <p class="imgpick-sub">We found ${items.length} image${items.length===1?'':'s'} in this CV. Suggestions use size and position. Review every image for photos and personal details, including text inside graphics.</p>
        </div>
        <div class="imgpick-grid" id="imgpick-grid"></div>
        <div class="imgpick-actions">
          <button type="button" class="imgpick-btn imgpick-cancel" id="imgpick-cancel">Cancel — don't process</button>
          <div class="imgpick-action-right">
            <button type="button" class="imgpick-btn imgpick-toggle" id="imgpick-none">Select none</button>
            <button type="button" class="imgpick-btn imgpick-toggle" id="imgpick-all">Select all</button>
            <button type="button" class="imgpick-btn imgpick-confirm" id="imgpick-confirm">Continue with selected →</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    const grid = overlay.querySelector('#imgpick-grid');
    const checkedState = items.map(it => it.suggested);

    items.forEach((it, idx) => {
      const cell = document.createElement('label');
      cell.className = 'imgpick-cell';
      const sizeStr = `${Math.round(it.img.w)}×${Math.round(it.img.h)}`;
      const pageStr = `Page ${it.img.pageNum}`;
      cell.innerHTML = `
        <div class="imgpick-thumb-wrap">
          ${it.thumb
            ? `<img class="imgpick-thumb" src="${it.thumb}" alt="Detected image ${idx+1}">`
            : `<div class="imgpick-thumb imgpick-thumb-missing">no preview</div>`}
          <div class="imgpick-check"><input type="checkbox" data-idx="${idx}" ${it.suggested?'checked':''} aria-label="Redact image ${idx+1}"></div>
        </div>
        <div class="imgpick-meta">${pageStr} · ${sizeStr}</div>
      `;
      grid.appendChild(cell);
    });

    const cleanup = (selected) => {
      document.body.removeChild(overlay);
      document.body.style.overflow = '';
      resolve(selected);
    };

    grid.addEventListener('change', (e) => {
      const cb = e.target.closest('input[type="checkbox"]');
      if (!cb) return;
      const idx = parseInt(cb.dataset.idx, 10);
      checkedState[idx] = cb.checked;
    });

    overlay.querySelector('#imgpick-all').addEventListener('click', () => {
      grid.querySelectorAll('input[type="checkbox"]').forEach((cb, i) => {
        cb.checked = true;
        checkedState[i] = true;
      });
    });
    overlay.querySelector('#imgpick-none').addEventListener('click', () => {
      grid.querySelectorAll('input[type="checkbox"]').forEach((cb, i) => {
        cb.checked = false;
        checkedState[i] = false;
      });
    });

    overlay.querySelector('#imgpick-confirm').addEventListener('click', () => {
      const selected = items.filter((it, i) => checkedState[i]).map(it => it.img);
      cleanup(selected);
    });
    overlay.querySelector('#imgpick-cancel').addEventListener('click', () => cleanup(null));

    document.body.style.overflow = 'hidden';
  });
}

/* ── Find which text items contain PII ──────────────────────────────────────*/
function findPIIPositions(items, piiValues){
  const positions=[];
  // Diagnostic tracking: which PII values found positions, which were dropped
  const diagnostics = { located: [], dropped: [] };
  // Group items by page and approximate y once (avoids rebuilding per pii value)
  const allByPageY={};
  for(const item of items){
    const key=item.pageNum+'_'+Math.round(item.y);
    if(!allByPageY[key])allByPageY[key]=[];
    allByPageY[key].push(item);
  }
  // Sort each line left-to-right
  for(const key of Object.keys(allByPageY)){
    allByPageY[key].sort((a,b)=>a.x-b.x);
  }

  // Normalize input: piiValues may be array of strings OR array of PII objects.
  // Preserve precise header positions. Names are also searched throughout the
  // document so matching footers and later pages are included.
  const normalized = piiValues.map(v => {
    if (typeof v === 'string') return { value: v, prelocated: null };
    return { value: v.value || '', type: v.type, prelocated: v.prelocated || null };
  });

  for (const entry of normalized) {
    const positionsBefore = positions.length;

    // Retain precise positional matches, then find repeated occurrences of names.
    if (entry.prelocated && entry.prelocated.length > 0) {
      const padding = 2;
      for (const item of entry.prelocated) {
        positions.push({
          pageNum: item.pageNum,
          x: item.x - padding,
          y: item.y - padding,
          w: item.w + padding * 2,
          h: item.h + padding * 2,
          piiVal: entry.value,
        });
      }
      diagnostics.located.push({ value: entry.value, method: 'prelocated', boxes: positions.length - positionsBefore });
      if (entry.type !== 'NAME') continue;
    }

    const piiVal = entry.value;
    const valLower=piiVal.toLowerCase();
    const valTrim=valLower.trim();
    if(!valTrim){
      diagnostics.dropped.push({ value: entry.value, reason: 'empty_after_trim' });
      continue;
    }

    // Try same-line match first
    let sameLineMatches = 0;
    // The PII value may have been extracted from text where pdf.js joined adjacent
    // items without spaces (e.g., "0627963113" was found in "06 27 96 31 13" because
    // pageText collapses small-x-gap items). When we look for the substring in the
    // line, we must do it whitespace-insensitively, otherwise we silently drop the
    // redaction.
    //
    // We also strip parentheses, hyphens, and other punctuation that pdf.js may
    // render differently from how the scanner detected the value. For example,
    // a phone "+(31) 6 83266364" extracted as a single phrase still matches the
    // scanner's "+31 6 83266364" because we compare after stripping non-essentials.
    //
    // Email addresses are special: we keep @ and . since those are the key
    // delimiters distinguishing emails from random adjacent digits.
    // Use one alphabet for both the needle and the PDF item map. A Korean
    // street must never reduce to just its house number.
    const allowed = entry.type === 'ADDRESS' ? /[\p{L}\p{M}\p{N}]/u :
      entry.type === 'NAME' ? /[\p{L}\p{M}]/u : /@/.test(valTrim) ? /[a-zA-Z0-9@.]/ : /[a-zA-Z0-9@]/;
    const valStripped = Array.from(valTrim).filter(c=>allowed.test(c)).join('').toLowerCase();
    if (!valStripped) {
      diagnostics.dropped.push({ value: piiVal, reason: 'empty_after_strip' });
      continue;
    }
    for(const key of Object.keys(allByPageY)){
      const lineItems=allByPageY[key];
      // Build a parallel index: for each "kept" char in the joined line,
      // remember which item it came from.
      let stripped='';
      const charToItem=[];
      for(let i=0;i<lineItems.length;i++){
        for(const c of lineItems[i].str){
          if(!allowed.test(c))continue;
          stripped+=c;
          charToItem.push(i);
        }
      }
      const lower = stripped.toLowerCase();
      let searchFrom=0;
      while(true){
        const idx=lower.indexOf(valStripped,searchFrom);
        if(idx===-1)break;
        const endIdx=idx+valStripped.length-1;
        const startItem=lineItems[charToItem[idx]];
        const endItem=lineItems[charToItem[endIdx]];
        const padding=2;
        positions.push({
          pageNum:startItem.pageNum,
          x:startItem.x-padding,
          y:Math.min(startItem.y,endItem.y)-padding,
          w:(endItem.x+endItem.w)-(startItem.x)+(padding*2),
          h:Math.max(startItem.h,endItem.h)+(padding*2),
          piiVal,
        });
        sameLineMatches++;
        searchFrom=endIdx+1;
      }
    }

    // Multi-line match: try matching across two adjacent lines on the same page.
    // Common case: "Kevin\nNlandu" or "Bijlmerdreef 173C 1102\nBP Amsterdam".
    // We only try 2-line spans (3+ lines is rare for PII).
    let multiLineMatches = 0;
    if(/\s/.test(valTrim)){
      const linesByPage={};
      for(const key of Object.keys(allByPageY)){
        const [page,y]=key.split('_');
        if(!linesByPage[page])linesByPage[page]=[];
      linesByPage[page].push({y:parseFloat(y),items:allByPageY[key]});
    }
    for(const page of Object.keys(linesByPage)){
      const lines=linesByPage[page].sort((a,b)=>b.y-a.y); // top-to-bottom (high y first in PDF coords)
      for(let i=0;i<lines.length-1;i++){
        const l1=lines[i],l2=lines[i+1];
        // Only consider lines that are vertically adjacent (within ~2× line height)
        const l1h=l1.items[0]?.h||10;
        if(Math.abs(l1.y-l2.y)>l1h*3)continue;
        // Build punctuation-stripped combined string with char-to-item mapping
        let combined = '';
        const itemMap = [];
        for(const it of l1.items){
          for(const c of it.str){
            if(!allowed.test(c))continue;
            combined+=c;
            itemMap.push({item:it,line:1});
          }
        }
        for(const it of l2.items){
          for(const c of it.str){
            if(!allowed.test(c))continue;
            combined+=c;
            itemMap.push({item:it,line:2});
          }
        }
        const lower=combined.toLowerCase();
        if(!lower.includes(valStripped))continue;
        const matchStart=lower.indexOf(valStripped);
        const matchEnd=matchStart+valStripped.length-1;
        // CRITICAL: only emit multi-line redactions if the match actually STRADDLES
        // both lines. If the entire match is within line 1 (or entirely within line 2),
        // it's a same-line match — already handled in the previous block. Without this
        // guard, the multi-line code falsely expands the redaction to include items
        // from line 2 that don't contain any part of the matched value.
        const startsInLine1 = itemMap[matchStart] && itemMap[matchStart].line === 1;
        const endsInLine2 = itemMap[matchEnd] && itemMap[matchEnd].line === 2;
        if(!(startsInLine1 && endsInLine2))continue;
        // Collect unique items touched by the matched range
        const seen=new Set();
        const itemsToRedact=[];
        for(let pos=matchStart;pos<=matchEnd;pos++){
          const ref=itemMap[pos];
          if(!ref||seen.has(ref.item))continue;
          seen.add(ref.item);
          itemsToRedact.push(ref.item);
        }
        // Skip if same-line match already produced positions for this — avoid double redaction.
        // We push one rectangle per item to handle the geometry correctly.
        const padding=2;
        for(const item of itemsToRedact){
          positions.push({
            pageNum:item.pageNum,
            x:item.x-padding,
            y:item.y-padding,
            w:item.w+padding*2,
            h:item.h+padding*2,
            piiVal,
          });
          multiLineMatches++;
        }
      }
    }
    } // end if(valTrim.includes(' '))

    // Record what happened to this PII value
    const totalMatches = sameLineMatches + multiLineMatches;
    if (totalMatches > 0) {
      diagnostics.located.push({
        value: piiVal,
        method: sameLineMatches > 0 ? 'same-line' : 'multi-line',
        same_line: sameLineMatches,
        multi_line: multiLineMatches,
      });
    } else {
      diagnostics.dropped.push({
        value: piiVal,
        reason: 'no_match_in_any_line',
      });
    }
  }
  // Stash diagnostics on the positions array so callers can access without
  // breaking the existing return contract.
  positions._diagnostics = diagnostics;
  return positions;
}

/* ── True PDF redaction by rasterization ─────────────────────────────────────
   CRITICAL: drawing black rectangles with pdf-lib only COVERS text — the text
   stays in the PDF's text layer and can be copy-pasted or extracted. That is a
   security failure for a redaction tool.

   This function instead RASTERIZES each page: it renders the page to a canvas,
   draws the black redaction rectangles onto the canvas pixels, then rebuilds the
   PDF with each page replaced by that flattened image. The original text layer
   is destroyed entirely — there is no text anywhere in the output, so nothing
   under a redaction bar can be recovered. The output is image-based (not
   text-selectable), which is the correct, expected behaviour for a redacted
   document.

   `positions` and `imagePositions` are rectangles in PDF coordinate space
   (bottom-left origin), matching pdf.js text-item transforms.                  */
async function buildRedactedPDF(rawBytes, positions, imagePositions, onMaskPainted, onImagesVerified){
  let verifiedImages=0;
  if(typeof PDFLib==='undefined')
    throw new Error('pdf-lib not loaded — please reload the page.');
  if(typeof pdfjsLib==='undefined')
    throw new Error('pdf.js not loaded — please reload the page.');

  // RENDER_SCALE controls output sharpness. 2.0 keeps text crisp at the cost of
  // a larger file. Lower it if files get too big; raise it for sharper output.
  const RENDER_SCALE = 2.0;

  // Group redaction rectangles by page so we draw the right ones on each page.
  const byPage = {};
  for(const pos of (positions||[])){
    (byPage[pos.pageNum] = byPage[pos.pageNum] || []).push({ ...pos, kind:'text' });
  }
  for(const img of (imagePositions||[])){
    (byPage[img.pageNum] = byPage[img.pageNum] || []).push({ ...img, kind:'image' });
  }

  // pdf.js needs its own copy of the bytes (it transfers/detaches the buffer).
  const srcDoc = await pdfjsLib.getDocument({
    data: rawBytes.slice(0),
    isEvalSupported: false,
    cMapUrl: '/vendor/pdfjs-6.5.438/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/vendor/pdfjs-6.5.438/standard_fonts/',
    wasmUrl: '/vendor/pdfjs-6.5.438/wasm/',
    iccUrl: '/vendor/pdfjs-6.5.438/iccs/'
  }).promise;
  const outDoc = await PDFLib.PDFDocument.create();
  let maskPainted = false;

  for(let p=1; p<=srcDoc.numPages; p++){
    const page = await srcDoc.getPage(p);
    const viewport = page.getViewport({ scale: RENDER_SCALE });

    // Render the page to an offscreen canvas.
    const canvas = document.createElement('canvas');
    canvas.width  = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    // White backdrop — some PDFs have transparent backgrounds.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    // Draw redaction rectangles directly onto the canvas pixels.
    // positions are PDF-space (bottom-left origin); canvas is top-left origin.
    const pageRects = byPage[p] || [];
    const pageHeightPdf = page.getViewport({ scale: 1 }).height;
    ctx.fillStyle = '#000000';
    for(const r of pageRects){
      const pad = 2; // cover anti-aliased glyph edges
      const rw = (r.kind === 'text' ? Math.max(r.w, 20) : r.w) + pad*2;
      const rh = (r.kind === 'text' ? Math.max(r.h, 10) : r.h) + pad*2;
      const pdfX = r.x - pad;
      const pdfY = r.y - pad;
      // Flip Y: PDF bottom-left → canvas top-left. Then scale into canvas pixels.
      const cx = pdfX * RENDER_SCALE;
      const cy = (pageHeightPdf - pdfY - rh) * RENDER_SCALE;
      ctx.fillRect(cx, cy, rw * RENDER_SCALE, rh * RENDER_SCALE);
      if ([cx,cy,rw,rh].every(Number.isFinite) && rw>0 && rh>0 &&
          cx<canvas.width && cy<canvas.height &&
          cx+rw*RENDER_SCALE>0 && cy+rh*RENDER_SCALE>0) maskPainted = true;
    }

    if (onImagesVerified) {
      for (const r of pageRects) {
        if (r.kind!=='image') continue;
        const x=Math.floor(r.x*RENDER_SCALE), y=Math.floor((pageHeightPdf-r.y-r.h)*RENDER_SCALE);
        const w=Math.ceil((r.x+r.w)*RENDER_SCALE)-x, h=Math.ceil((pageHeightPdf-r.y)*RENDER_SCALE)-y;
        if (x<0 || y<0 || w<=0 || h<=0 || x+w>canvas.width || y+h>canvas.height)
          throw Error('Image outside page');
        for (let row=0;row<h;row+=64) {
          const pixels=ctx.getImageData(x,y+row,w,Math.min(64,h-row)).data;
          for (let j=0;j<pixels.length;j+=4)
            if (pixels[j] || pixels[j+1] || pixels[j+2] || pixels[j+3]!==255)
              throw Error('Uncovered image');
        }
        verifiedImages++;
      }
    }
    // Flatten the canvas to a JPEG and embed it as the entire page.
    // JPEG at 0.92 keeps text readable while controlling file size.
    const jpegDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    const jpegBytes = _dataUrlToBytes(jpegDataUrl);
    const embedded = await outDoc.embedJpg(jpegBytes);

    // New page sized to the ORIGINAL page dimensions (scale 1), so the output
    // PDF has correct physical page size; the image just fills it.
    const baseViewport = page.getViewport({ scale: 1 });
    const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(embedded, {
      x: 0, y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
  }

  const output = await outDoc.save();
  if (onImagesVerified && maskPainted && output?.length && verifiedImages===imagePositions.length)
    onImagesVerified();
  if (maskPainted && output?.length && typeof onMaskPainted === 'function') onMaskPainted();
  return output;
}

/* Convert a data: URL to a Uint8Array of its decoded bytes. */
function _dataUrlToBytes(dataUrl){
  const base64 = dataUrl.split(',')[1];
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/* ── DOCX text extraction via mammoth ────────────────────────────────────── */
// Mammoth exports only body text. Never append a header to the output.
// Read referenced, local Word parts only. Bound the extra XML processing.
async function readWordNameHeaders(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  async function xml(path, limit) {
    const part = zip.file(path);
    if (!part) throw new Error('Missing document part');
    const data = await new Promise((resolve,reject)=>{
      const chunks = [];
      let size = 0;
      const stream = part.internalStream('uint8array');
      stream.on('data',chunk=>{
        size += chunk.length;
        if (size > limit) {
          stream.pause();
          reject(new Error('Document part too large'));
        } else chunks.push(chunk);
      }).on('error',reject).on('end',()=>resolve(new Blob(chunks))).resume();
    });
    const raw = await data.text();
    if (/<!DOCTYPE|<!ENTITY/i.test(raw)) throw new Error('Unsupported document XML');
    const doc = new DOMParser().parseFromString(raw,'application/xml');
    if (doc.getElementsByTagNameNS('*','parsererror').length) throw new Error('Invalid document XML');
    return doc;
  }
  const elements = (node,key) => Array.from(node.getElementsByTagNameNS(W,key));
  const body = await xml('word/document.xml', 4194304);
  if (body.documentElement.namespaceURI!==W) throw new Error('Unsupported document namespace');
  const ids = new Set(elements(body,'headerReference').map(ref=>ref.getAttributeNS(R,'id')));
  if (!ids.size) return [];
  if (ids.size>8 || ids.has(null)) throw new Error('Unsupported header references');
  const rels = await xml('word/_rels/document.xml.rels',262144);
  const links = Array.from(rels.getElementsByTagNameNS('*','Relationship'));
  const lines = [];
  for (const id of ids) {
    const matches = links.filter(link=>link.getAttribute('Id')===id);
    const rel = matches[0];
    if (matches.length!==1 || rel.getAttribute('Type')!==R+'/header' ||
        !['Internal',null].includes(rel.getAttribute('TargetMode'))) throw new Error('Invalid header reference');
    const target = rel.getAttribute('Target') || '';
    if (!/^(?:\/word\/)?header[0-9]*\.xml$/i.test(target)) throw new Error('Unsupported header path');
    const doc = await xml('word/'+target.split('/').pop(),262144);
    if (doc.documentElement.namespaceURI!==W || doc.documentElement.localName!=='hdr') throw new Error('Invalid header');
    for (const p of elements(doc,'p')) {
      if (elements(p,'del').length || elements(p,'vanish').length || elements(p,'instrText').length ||
          elements(p,'p').length || elements(p,'br').length || elements(p,'tab').length) continue;
      const text = elements(p,'t').map(t=>t.textContent).join('').trim();
      const prominent = elements(p,'sz').some(sz=>Number(sz.getAttributeNS(W,'val'))>=32);
      if (text) lines.push({text,prominent});
    }
  }
  return lines;
}

async function extractDOCXText(file,header){
  if(typeof mammoth==='undefined')throw new Error('mammoth.js not loaded — please reload.');
  const ab=await file.arrayBuffer();
  const result=await mammoth.extractRawText({arrayBuffer:ab});
  if(!result.value||!result.value.trim())throw new Error('Could not extract text from this DOCX file.');
  if (header) {
    try { Object.assign(header,wordHeaderEvidence(await readWordNameHeaders(ab))); }
    catch { header.uncertain=true; }
  }
  return result.value;
}

/* ── PII scanning ────────────────────────────────────────────────────────── */
// Common phrases that look like names but aren't (CV headers, document labels)
const NAME_BLOCKLIST = new Set([
  'curriculum vitae','curriculum vitæ','résumé','resume','cv','personal details',
  'personal information','contact details','contact information','about me',
  'profile','professional summary','executive summary','biography','bio',
  'ervaring','stageervaring','praktijkervaring','projectervaring','beroepservaring',
  'work experience','werkervaring','opleiding','opleidingen','education',
  'skills','vaardigheden','talen','languages','interesses','hobbies','interests',
  'references','referenties','personalia','contact',
]);

// An experience heading followed by a work date can resemble a street
// ending in "ring". Check the original lines before recording any target.
function dutchHistoryHeading(text, start) {
  const lineStart = text.lastIndexOf('\n',start-1)+1;
  const prefix = text.slice(lineStart,start);
  if (!/^[\t \u00a0]*(?:[•·–-][\t ]*)?(?:(?:professionele|relevante|praktische|recente|overige|internationale|mijn)[\t \u00a0]+)?$/iu.test(prefix)) return false;
  const rest = text.slice(start,start+120);
  return /^(?:werk|stage|praktijk|project|beroeps)?ervaring\s+(?:(?:0?[1-9]|1[0-2])[./-])?(?:19|20)\d{2}(?![\p{L}\p{N}])/iu.test(rest);
}

// Keep the original spelling and offsets for the export verifiers.
function plausibleCvName(raw) {
  const value = raw.normalize('NFC').trim().replace(/\s+/gu,' ');
  if (!value || value.length > 80 || NAME_BLOCKLIST.has(value.toLowerCase())) return false;
  if (/^(?:professionele|relevante|praktische|recente|overige|internationale|mijn) (?:werk|stage|praktijk|project|beroeps)?ervaring$/iu.test(value)) return false;
  if (/\b(?:manager|analyst|consultant|engineer|developer|lead|director|specialist|coordinator|assistant|designer|officer|intern|recruiter|architect|technician|supervisor|experience|summary|profile|skills|employment|education|references|curriculum|resume|operations|marketing|sales|human resources|customer service|project management|business administration)\b/iu.test(value)) return false;
  if (/^[가-힣]{2,4}$/u.test(value)) {
    return /^[김이박최정강조윤장임한오서신권황안송전홍유고문손양배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용]/u.test(value) &&
      !/^(?:지원자|성명|이름|연락처|경력|학력|기술|주소|자기소개|인적사항|이력서|전화번호|지원분야|업무경력|주요경력)$/u.test(value);
  }
  const words = value.replace(/,\s*/u,' ').split(' ');
  if (words.length < 2 || words.length > 6) return false;
  let substantial = 0;
  for (const [i,word] of words.entries()) {
    if (i > 0 && i < words.length-1 && /^(?:van|von|der|den|de|da|di|do|du|del|della|dos|das|des|la|le|el|al|bin|ten|ter|te|zu|zur|und|y|v[.]|['’]t)$/iu.test(word)) continue;
    if (/^\p{Lu}\.$/u.test(word)) continue;
    if (!/^(?:[dl]['’])?[\p{Lu}\p{Lt}][\p{L}\p{M}]*(?:['’‐‑-][\p{L}\p{M}]+)*$/u.test(word) || word.length < 2) return false;
    substantial++;
  }
  return substantial >= 2;
}

// A header is supporting evidence, not part of the text being exported.
function wordHeaderEvidence(lines) {
  const names = new Map();
  const reviewNames = new Set();
  for (const {text,prominent} of lines) {
    const raw = text.trim().replace(/\s+/gu,' ');
    const value = raw.replace(/^(?:full name|name|naam|nom|nombre|nimi|namn|성명|이름)\s*[:：]\s*/iu,'');
    if (!prominent && value===raw) {
      // Weak evidence can require review, never authorise a replacement.
      if (plausibleCvName(value) &&
          !/\b(?:agency|recruitment|staffing|solutions|services|partners|group|company|consulting|gmbh|ltd|inc|llc|bv|limited|corp|confidential|candidate|application|page|private|template|university|college|hospital|hotel|personal|statement|team|data|the|new)\b/iu.test(value)) reviewNames.add(value);
      continue;
    }
    if (!plausibleCvName(value) ||
        /\b(?:agency|recruitment|staffing|solutions|services|partners|group|company|consulting|gmbh|ltd|inc|llc|bv|limited|corp|confidential|candidate|application|page|resume|private|template|copyright|resources|personnel|technologies|global|talent|careers|university|college|hospital|hotel)\b/iu.test(value)) continue;
    names.set(value.normalize('NFC').toLowerCase(),value);
  }
  if (names.size>1) return {uncertain:true};
  return {name:names.values().next().value, reviewNames:[...reviewNames]};
}

function matchWordHeader(text,pii,header,onTarget) {
  if (!header?.name) return;
  const key = value=>value.normalize('NFC').replace(/\s+/gu,' ').trim().toLowerCase();
  if (pii.some(p=>p.type==='NAME' && key(p.value)!==key(header.name))) header.uncertain=true;
  const pattern=header.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
  const known = new Set(pii.filter(p=>p.type==='NAME').map(p=>p.value.toLowerCase()));
  for (const match of text.matchAll(new RegExp(pattern,'giu'))) {
    const value=match[0];
    if (onTarget) onTarget({start:match.index,end:match.index+value.length});
    if (known.has(value.toLowerCase())) continue;
    known.add(value.toLowerCase());
    pii.push({type:'NAME',label:'Full name',value,conf:'high'});
  }
  pii.sort((a,b)=>b.value.length-a.value.length);
}

// Treat remaining standalone name components as uncertain, not as permission
// to erase unrelated words. Compare only after verified replacements.
function wordHeaderResidual(output,header) {
  if (!header?.name) return false;
  const tokens = value => value.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) || [];
  const parts = tokens(header.name).filter(s=>s.length>=2 &&
    !/^(?:van|von|de|der|den|del|da|di|do|du|della|dos|das|des|la|le|el|al|bin|ten|ter|te|zu|zur)$/u.test(s));
  const remaining = new Set(tokens(output.replace(/\[[A-Z_]+ NULLIFIED\]/g,' ')));
  return parts.some(s=>remaining.has(s));
}

/* ── Positional name detection ───────────────────────────────────────────── */
/* Finds the candidate's name by visual position on page 1, not extraction order.
   Templates (Canva, etc.) often extract sidebar text BEFORE the header containing
   the name. Regex anchored at document start fails for those. This function
   searches the visually-topmost lines of page 1 for name-shaped content.
   Returns an array of {value, items} objects suitable for direct redaction. */
function findNameByPosition(items) {
  if (!items || items.length === 0) return [];
  // Page 1 only — names live there. Drop everything else.
  const p1 = items.filter(it => it.pageNum === 1);
  if (p1.length === 0) return [];

  // Group items by line (same Y within ~3pt). PDF Y is bottom-up.
  const lineMap = new Map();
  for (const it of p1) {
    const yKey = Math.round(it.y / 3) * 3; // 3pt buckets
    if (!lineMap.has(yKey)) lineMap.set(yKey, []);
    lineMap.get(yKey).push(it);
  }

  // Build "visual lines" — items at same Y but with large X gaps are distinct
  // visual columns/blocks (e.g. a label "Naam:" and the value "Roethof, Carlos"
  // separated by 100+ points of whitespace). Split those into separate lines.
  const lines = [];
  for (const [y, its] of lineMap.entries()) {
    its.sort((a, b) => a.x - b.x);
    let chunk = [its[0]];
    for (let i = 1; i < its.length; i++) {
      const prev = its[i - 1];
      const cur = its[i];
      const gap = cur.x - (prev.x + prev.w);
      // Gap > 30pt = visually distinct block (typical padding is <10pt)
      if (gap > 30) {
        // Flush current chunk as a line, start new one
        const text = chunk.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
        if (text.length >= 2) {
          const avgH = chunk.reduce((s, i) => s + (i.h || 10), 0) / chunk.length;
          lines.push({ y, text, items: chunk.slice(), fontSize: avgH });
        }
        chunk = [cur];
      } else {
        chunk.push(cur);
      }
    }
    // Flush final chunk
    const text = chunk.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
    if (text.length >= 2) {
      const avgH = chunk.reduce((s, i) => s + (i.h || 10), 0) / chunk.length;
      lines.push({ y, text, items: chunk.slice(), fontSize: avgH });
    }
  }

  // Sort lines top-to-bottom (highest Y = top of page in PDF coords)
  lines.sort((a, b) => b.y - a.y);
  if (lines.length === 0) return [];

  // We look at the top N lines. N=10 is generous — accounts for templates that
  // stack a tagline, banner, "Curriculum Vitae" header, etc. above the name.
  const topLines = lines.slice(0, 10);

  const looksLikeName = plausibleCvName;

  // Scan top lines for the FIRST one that looks like a name.
  // Also handles multi-line names (Kevin/Nlandu — single capitalized word on
  // each of two consecutive lines at similar X).
  const results = [];

  for (let i = 0; i < topLines.length; i++) {
    const line = topLines[i];
    const text = line.text;

    // Single-line name match (2+ words)
    const candidate = text.replace(/^(?:full name|name|naam|nom|nombre|nimi|namn|성명|이름)\s*[:：]\s*/iu,'');
    if (looksLikeName(candidate)) {
      results.push({ value: candidate, items: line.items.slice() });
      break;
    }

    // Multi-line name: this line is one capitalized word, next visible line is
    // also one capitalized word, similar X start, similar font size.
    if (i + 1 < topLines.length) {
      const nextLine = topLines[i + 1];
      const oneWord = /^[A-Z][a-zA-ZÀ-ÿ\-]{2,30}$/;
      if (oneWord.test(text) && oneWord.test(nextLine.text)) {
        // Same X start (within ~10pt) and Y gap reasonable (within ~3 line heights)
        const x1 = line.items[0].x;
        const x2 = nextLine.items[0].x;
        const yGap = line.y - nextLine.y;
        const lh = Math.max(line.fontSize, nextLine.fontSize);
        if (Math.abs(x1 - x2) <= 15 && yGap > 0 && yGap <= lh * 3) {
          if (plausibleCvName(text + ' ' + nextLine.text) &&
              !NAME_BLOCKLIST.has(text.toLowerCase()) &&
              !NAME_BLOCKLIST.has(nextLine.text.toLowerCase())) {
            results.push({
              value: text + ' ' + nextLine.text,
              items: [...line.items, ...nextLine.items],
            });
            break;
          }
        }
      }
    }
  }

  return results;
}

function hybridPhoneMatches(text) {
  const lib = globalThis.libphonenumber;
  if (!lib || typeof lib.findPhoneNumbersInText !== 'function') throw new Error('Contact detection library unavailable');
  const candidates = [];
  const add = (start, end) => {
    const prefix = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
    const raw = text.slice(start, end);
    const identifier = /^\s*(?:KvK|Project ID|Invoice|ISBN|Budget|Serial(?: number)?|Version|Certificate|Employee ID|Personnel number|Account number|VAT|Reference|Order|SKU)\s*:\s*$/i.test(prefix);
    // Grouped financial amounts can resemble a national 3-3-4 number.
    // Leave ambiguous rows to the independent batch review check.
    if (/^\d{3}[ .]\d{3}[ .]\d{4}$/.test(raw) &&
        (/(?:\b(?:EUR|USD|GBP|CAD|SEK|KRW)|[€$£₩])[ \t]*$/i.test(prefix) ||
         /^[ \t]*(?:EUR|USD|GBP|CAD|SEK|KRW)\b/i.test(text.slice(end,end+12)))) return;
    // Preserve explicit international numbers in ambiguous serial fields, except all-zero placeholders.
    if (identifier && (!/^\s*Serial\s*:/i.test(prefix) || !/^(?:\+|00)/.test(raw) || /^0+$/.test(raw.replace(/\D/g,'')))) return;
    if (/[\p{L}\p{N}@]/u.test(text[start-1] || '') || /[\p{L}\p{N}@]/u.test(text[end] || '')) return;
    const ext = text.slice(end).match(/^[ \t]+(?:ext\.?|extension|x|toestel|Durchwahl)[ \t]*\d{1,8}\b/i);
    if (ext) end += ext[0].length;
    candidates.push({start,end});
  };
  for (const pattern of PII_PATTERNS.filter(p => p.type === 'PHONE')) {
    for (const m of text.matchAll(pattern.re)) add(m.index,m.index+m[0].length);
  }
  for (const m of lib.findPhoneNumbersInText(text,{leniency:'POSSIBLE'})) add(m.startsAt,m.endsAt);
  // National numbers without a country are ambiguous: check explicit contact fields first.
  for (const m of text.matchAll(/(?:^|\n)[ \t]*(?:phone|tel\.?|telephone|mobile|contact|telefoon|mobiel|telefon|téléphone|tél\.?|teléfono)[ \t]*:[ \t]*((?:\+|00)?\d[\d ().-]{5,30}\d)/giu)) {
    const raw=m[1], digits=raw.replace(/\D/g,'');
    if (digits.length>=7 && digits.length<=15) add(m.index+m[0].length-raw.length,m.index+m[0].length);
  }
  // Unlabelled table cells: PDF.js often puts the e-mail and phone on
  // one row. Mammoth can separate the same two cells by four newlines.
  // Only accept a complete, grouped national number next to an e-mail.
  // The format selects a numbering plan, never the visitor's location.
  if (typeof lib.isPossiblePhoneNumber === 'function' && text.includes('@')) {
    const formats = [
      ['US', /^(?:\([2-9]\d{2}\)|[2-9]\d{2})[ .-][2-9]\d{2}[ .-]\d{4}$/], // NANP incl. Canada
      ['GB', /^07\d{3}[ .-]\d{6}$/],
      ['DE', /^0[1-9]\d{1,4}[ .-]\d{3,5}[ .-]\d{2,5}$/],
      ['FR', /^0[1-9](?:[ .-]\d{2}){4}$/],
      ['ES', /^[6789]\d{2}[ .-]\d{3}[ .-]\d{3}$/],
      ['KR', /^01[016789][ .-]\d{3,4}[ .-]\d{4}$/],
      ['NL', /^06[ .-]\d{4}[ .-]\d{4}$/],
      ['FI', /^0[45]\d[ .-]\d{3}[ .-]\d{4}$/],
      ['SE', /^07\d[ .-]\d{3}[ .-]\d{2}[ .-]\d{2}$/]
    ];
    const email = PII_PATTERNS.find(p => p.type === 'EMAIL').re;
    const adjacent = /^(?:[ \t\u00a0]+|[ \t]*[|•·][ \t]*|(?:[ \t]*\r?\n){1,4}[ \t]*)$/u;
    const local = /(?:\(\d{3}\)|\d)[\d .\t\u00a0\u202f-]{6,23}\d/g;
    for (const m of text.matchAll(email)) {
      const end = m.index + m[0].length;
      const from = Math.max(0,m.index-64);
      const windowText = text.slice(from,m.index) + 'X'.repeat(m[0].length) + text.slice(end,end+64);
      for (const n of windowText.matchAll(local)) {
        const a = from+n.index, b = a+n[0].length;
        if (a >= end) {
          if (!adjacent.test(text.slice(end,a)) ||
              !/^[ \t]*(?:$|[\r\n|•·])/.test(text.slice(b))) continue;
        } else if (b <= m.index) {
          if (!adjacent.test(text.slice(b,m.index)) ||
              !/^[ \t]*$/.test(text.slice(text.lastIndexOf('\n',a-1)+1,a))) continue;
        } else continue;
        const value = n[0].replace(/[ \t\u00a0\u202f]+/g,' ');
        if (formats.some(([region,pattern]) => pattern.test(value) &&
            lib.isPossiblePhoneNumber(value,region))) add(a,b);
      }
    }
  }
  // Prefer complete spans over contained matches, without collapsing repeated occurrences.
  candidates.sort((a,b)=>a.start-b.start || b.end-a.end);
  const result=[];
  for (const c of candidates) {
    const prev=result[result.length-1];
    if (prev && c.start<prev.end) { prev.end=Math.max(prev.end,c.end); }
    else result.push({...c});
  }
  return result;
}

const addressUnit = /^(?:(?:apt\.?|suite|flat|unit|wohnung|lgh|app\.?|#) ?[a-z\d-]{1,10}|\d{1,3}[ºª°] ?[a-z]?|\d{1,5}(?:동|호))$/iu;
const postalLine = /^(?:(?:\d{4} ?[a-z]{2}|\d{3} ?\d{2}|\d{5}-\d{4}) [\p{L}.'’ -]{2,45}|[\p{L}.'’ -]{2,45} (?:\d{5}(?:-\d{4})?|[a-z]\d[a-z] ?\d[a-z]\d|[a-z]{1,2}\d[\da-z]? ?\d[a-z]{2})|[a-z]{1,2}\d[\da-z]? ?\d[a-z]{2}|[a-z]\d[a-z] ?\d[a-z]\d)$/iu;

// Treat street, house number and supported unit/postal suffixes as one span.
// Classification uses normalized text, but redaction always uses the source.
function internationalAddressLine(source) {
  if (!source || source.length > 200) return false;
  const line = source.normalize('NFC').replace(/[\t\p{Zs}]+/gu,' ').trim()
    .replace(/^(?:home address|address|adresse|adres|anschrift|dirección|domicilio|osoite|adress|주소) *[:：] */iu,'');
  if (!/\d/u.test(line) || /@/u.test(line)) return false;
  // Do not swallow a date range, project reference or a job description.
  if (/^(?:19|20)\d{2} *[-–—/] *(?:\d{2,4}|present|heden)\b/iu.test(line)) return false;
  // Location separators, not apartment fractions (12/3) or Spanish C/.
  const parts = line.replace(/^c\/(?= )/iu,'Calle').split(/ *(?:[,;|•·]|(?<!\d)[/／]|[/／](?!\d)) */u);
  const street = parts.shift();
  // The Finnish -tie suffix also occurs in Dutch section titles.
  if (/tie (?:19|20)\d{2}$/iu.test(street)) return false;
  const numberFirst = /^\d{1,5}[a-z]?(?:[-/]\d{1,5})? (?:[\p{L}\p{M}\d.'’‐-]+ ){1,7}(?:street|st|road|rd|avenue|ave|drive|dr|boulevard|blvd|lane|ln|court|ct|way|place|pl|terrace|crescent|close|square|parkway|pkwy|plaza)\.?(?: (?:[nsew]{1,2}|north|south|east|west))?$/iu;
  const french = /^\d{1,5}(?: ?(?:bis|ter|[a-z]))? (?:rue|route|avenue|av\.|boulevard|bd|chemin|allée|impasse|place|quai|cours|passage) [\p{L}\p{M}\d.'’‐-]+(?: [\p{L}\p{M}\d.'’‐-]+){0,6}$/iu;
  const numberLast = /^(?:[\p{L}\p{M}.'’‐-]+ ){0,5}[\p{L}\p{M}.'’‐-]+(?:straat|laan|weg|plein|singel|kade|gracht|dreef|dijk|straße|strasse|str\.|platz|gasse|allee|gatan|vägen|gränd|stigen|torget|katu|kuja|polku|tori|tie) \d{1,5}(?:[-/]\d{1,5}|[- ]?[a-z](?: \d{1,4})?)?$/iu;
  const spanish = /^(?:calle|avenida|avda\.|paseo|plaza|camino|carrera|c\/) [\p{L}\p{M}.'’‐-]+(?: [\p{L}\p{M}.'’‐-]+){0,6} (?:n[º°.] ?)?\d{1,5}[a-z]?$/iu;
  const korean = /^(?:[가-힣\d]+(?:시|도|구|군|읍|면|동) ){0,5}[가-힣\d.·-]+(?:로|길) ?\d{1,5}(?:-\d{1,5})?(?: \d{1,5}(?:동|호)){0,2}$/u;
  let core = street;
  if (parts.length && /^\d{1,5}[a-z]?$/iu.test(parts[0]) && spanish.test(street+' '+parts[0])) {
    core += ' '+parts.shift();
  }
  if (![numberFirst,french,numberLast,spanish,korean].some(re=>re.test(core))) return false;
  if (parts.length && addressUnit.test(parts[0])) parts.shift();
  // Street-first Korean address. Require both locality levels on the
  // same line; never accept arbitrary trailing text or a partial suffix.
  if (korean.test(core) && parts.length===1 &&
      /^[가-힣]{1,12}(?:시|도) [가-힣]{1,12}(?:구|군|시)$/u.test(parts[0])) return true;
  if (parts.length===2 && /^[\p{L}.'’ -]{2,45}$/u.test(parts[0]) && /^[A-Z]{2} \d{5}(?:-\d{4})?$/u.test(parts[1])) return true;
  return !parts.length || (parts.length===1 && postalLine.test(parts[0]));
}

function scanForPII(text,activeKeys,items,onBatchTarget,sourceFormat){
  const found=[],seen=new Set();
  if (activeKeys.contact) {
    // Mammoth separates adjacent Word paragraphs with two line breaks.
    // Join only for validation. The literal span, including whitespace, is
    // required by both the single-file replacer and the batch verifier.
    if (sourceFormat === 'docx') {
      const validator = PII_PATTERNS.find(p => p.type === 'EMAIL').re;
      const email = new RegExp(validator.source, validator.flags.replace('g',''));
      const pair = /^[ \t]*(?:((?:e-?mail|contact|courriel|correo electrónico)[ \t]*:[ \t]*))?([^\s@]{1,64}@|[^\s@]{1,64}(?=[ \t]*\r?\n[ \t]*\r?\n[ \t]*@))[ \t]*\r?\n[ \t]*\r?\n[ \t]*(@?[^\s@]{1,253})[ \t]*\r?$/gimu;
      for (const match of text.matchAll(pair)) {
        const [,label,left,right] = match;
        // A bare word before a new paragraph might be a heading. Require
        // an explicit contact label when the second line starts with @.
        if (!left.endsWith('@') && !(label && right.startsWith('@'))) continue;
        const joined = left+right;
        if (joined.length>254 || email.exec(joined)?.[0] !== joined) continue;
        const start = match.index + match[0].length - match[0].trimStart().length + (label?.length || 0);
        const end = match.index + match[0].trimEnd().length;
        if (onBatchTarget) onBatchTarget({start,end});
        const value = text.slice(start,end);
        const key = 'EMAIL:'+value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        found.push({type:'EMAIL',label:'Email address',value,conf:'high'});
      }
    }
    let continuation = 0;
    for (const m of text.matchAll(/[^\r\n]+/g)) {
      const value=m[0].trim();
      if (!value) continue;
      if (internationalAddressLine(value)) continuation=2;
      else if (continuation && value.length<=100 && addressUnit.test(value)) continuation--;
      else if (continuation && value.length<=100 && postalLine.test(value)) continuation=0;
      else {
        // Do not release a street with an unexplained postal or unit line.
        if (continuation && onBatchTarget &&
            /^(?:\d{4,5}\b|(?:apt\.?|suite|flat|unit|wohnung|lgh|app\.)\s+\d)|\b(?:\d{5}|[a-z]\d[a-z] ?\d[a-z]\d|[a-z]{1,2}\d[\da-z]? ?\d[a-z]{2})$/iu.test(value) &&
            !/^(?:19|20)\d{2}\s*[-–—/]/u.test(value)) {
          const start=m.index+m[0].indexOf(value);
          onBatchTarget({start,end:start+value.length});
        }
        continuation=0;
        continue;
      }
      const start=m.index+m[0].indexOf(value);
      if (onBatchTarget) onBatchTarget({start,end:start+value.length});
      const key='ADDRESS:'+value.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({type:'ADDRESS',label:'Street address',value,conf:'high'});
    }
    for (const span of hybridPhoneMatches(text)) {
      const value=text.slice(span.start,span.end);
      if (onBatchTarget) onBatchTarget(span);
      const key='PHONE:'+value.toLowerCase();
      if (!seen.has(key)) { seen.add(key); found.push({type:'PHONE',label:'Phone number',value,conf:'high'}); }
    }
  }

  // Positional name detection — runs first because it's the most reliable for
  // template-based CVs. Adds names found visually at the top of page 1.
  if (activeKeys.name && items && items.length > 0) {
    const positionalNames = findNameByPosition(items);
    for (const n of positionalNames) {
      const dk = 'NAME:' + n.value.toLowerCase();
      if (seen.has(dk)) continue;
      seen.add(dk);
      if (onBatchTarget) onBatchTarget({ items: n.items });
      found.push({
        type: 'NAME',
        label: 'Full name (positional)',
        value: n.value,
        conf: 'high',
        // Pass items so the position finder can short-circuit string search
        prelocated: n.items,
      });
    }
  }

  // Score body names independently of any header evidence.
  if (activeKeys.name && !items?.length) {
    for (const line of text.slice(0,1200).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,4)) {
      if (NAME_BLOCKLIST.has(line.toLowerCase())) continue;
      const value = line.replace(/^(?:full name|name|naam|nom|nombre|nimi|namn|성명|이름)\s*[:：]\s*/iu,'');
      if (plausibleCvName(value)) {
        const start = text.indexOf(line) + line.length - value.length;
        if (onBatchTarget) onBatchTarget({start,end:start+value.length});
        seen.add('NAME:'+value.toLowerCase());
        found.push({type:'NAME',label:'Full name',value,conf:'high'});
      }
      break;
    }
  }

  for(const pattern of PII_PATTERNS){
    if(!activeKeys[pattern.key] || pattern.type==='PHONE')continue;
    const re=new RegExp(pattern.re.source,pattern.re.flags);
    // Defensive: a pattern without /g flag will infinite-loop in re.exec.
    // We force /g on every pattern to be safe regardless of how it was declared.
    if(!re.flags.includes('g')){
      console.warn('PII pattern missing /g flag, this is a bug:', pattern.type);
      continue;
    }
    // Some patterns (e.g. multi-line name) are restricted to the start of the document
    const searchSpace = pattern.limit ? text.slice(0, pattern.limit) : text;
    let match;
    let safetyCounter = 0;
    while((match=re.exec(searchSpace))!==null){
      // Guard against pathological infinite loops (zero-width matches or bugs).
      if(++safetyCounter > 1000){
        console.warn('Pattern exceeded 1000 matches, breaking:', pattern.type);
        break;
      }
      // For multi-line matches, replace the newline with a space so the position
      // finder treats it as a phrase (it scans line-by-line and across-2-lines).
      let val=match[0].trim();
      if(pattern.type!=='EMAIL' && val.includes('\n'))val=val.replace(/\n+/g,' ');
      if(val.length<2)continue;
      // Skip common CV header phrases that structurally look like names
      if(pattern.type==='NAME' && !plausibleCvName(val))continue;
      if(pattern.type==='ADDRESS' && dutchHistoryHeading(text,match.index))continue;
      if (onBatchTarget) {
        // Record each source occurrence, before the value is deduplicated.
        const raw = match[0];
        const start = match.index + raw.length - raw.trimStart().length;
        onBatchTarget({ start, end: start + raw.trim().length });
      }
      const dk=pattern.type+':'+val.toLowerCase();
      if(seen.has(dk))continue;
      seen.add(dk);
      found.push({type:pattern.type,label:pattern.label,value:val,conf:pattern.conf});
      // Defensive: if the regex matched zero characters, advance lastIndex manually
      // to prevent an infinite loop on zero-width matches.
      if(match.index === re.lastIndex)re.lastIndex++;
    }
  }
  return found.sort((a,b)=>b.value.length-a.value.length);
}

function applyTextRedactions(text,piiItems){
  let result=text;
  for(const item of piiItems){
    const escaped=item.value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    result=result.replace(new RegExp(escaped,'gi'),'['+item.type+' NULLIFIED]');
  }
  return result;
}

/* ── Preview ─────────────────────────────────────────────────────────────── */
function showPreview(text,piiItems){
  let display=text.slice(0,1600);
  if(text.length>1600)display+='\n\n[... truncated]';
  for(const item of piiItems){
    const escaped=('['+item.type+' NULLIFIED]').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    display=display.replace(new RegExp(escaped,'g'),`<span class="rx" title="${item.label}">████████</span>`);
  }
  $('prevbody').innerHTML=display;$('prev').classList.add('show');
}

function showPIIList(piiItems){
  const list=$('piil');list.innerHTML='';
  $('piict').textContent=piiItems.length+' item'+(piiItems.length!==1?'s':'')+' nullified';
  if(!piiItems.length){
    list.innerHTML='<div style="font-size:11px;color:var(--ink3);text-align:center;padding:10px;">No PII detected with current settings.</div>';
  }else{
    piiItems.forEach(item=>{
      const div=document.createElement('div');div.className='pii-item';div.setAttribute('role','listitem');
      div.innerHTML=`<span class="ptype">${item.type}</span><span class="pval">${esc(item.value)}</span><span class="c${item.conf[0]}">${item.conf}</span>`;
      list.appendChild(div);
    });
  }
  $('piiwrap').classList.add('show');
}

/* ── Downloads ───────────────────────────────────────────────────────────── */
let _redactedPdfBytes=null;

// One attempt per processing run. A browser cannot confirm a save to disk.
let singleExport = null;

// Keep repeat downloads and the audit together without using source metadata.
function singleExportName() {
  const run = singleExport?.file === currentFile ? singleExport : null;
  if (!run) return 'CV';
  if (!run.exportName) {
    const id = window.crypto?.randomUUID?.().replace(/-/g, '').slice(0,12);
    run.exportName = id ? 'CV-' + id.toUpperCase() : 'CV';
  }
  return run.exportName;
}

function queueSingleExport(run, changed, links=[]) {
  if (singleExport !== run || run.file !== currentFile) return;
  run.changed = changed;
  if (changed && links.length) {
    // Let the user decide first. The download button stays available.
    showError('A link can still identify this person: '+links.slice(0,2).join(', ')+
      '. Links are not removed with the current settings. Check this before you download.');
    return;
  }
  setTimeout(() => {
    if (singleExport !== run || run.file !== currentFile || run.started) return;
    if (_redactedPdfBytes) downloadRedactedPDF();
    else downloadRedactedText();
  }, 400);
}
function singleExportStarted() {
  const run = singleExport;
  if (!run || run.file !== currentFile || run.started) return;
  run.started = true;
  if (!run.changed) return;
  try {
    if (typeof window.va === 'function') window.va('event', { name: 'single_redacted_export_started' });
  } catch { /* Measurement is optional. */ }
}

function downloadRedactedPDF(){
  if(!singleExport?.changed || singleExport.file!==currentFile) return;
  if(!_redactedPdfBytes){downloadRedactedText();return;}
  const baseName=singleExportName();
  const blob=new Blob([_redactedPdfBytes],{type:'application/pdf'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=baseName+'-redacted.pdf';a.click();
  singleExportStarted();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}

function downloadRedactedText(){
  if(!singleExport?.changed || singleExport.file!==currentFile || _redactedPdfBytes || !redactedText) return;
  const baseName=singleExportName();
  const blob=new Blob([redactedText],{type:'text/plain;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=baseName+'-redacted.txt';a.click();
  singleExportStarted();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
}

function dlAudit(){
  const data=auditData||{tool:'NullifyCV v2.3.1',site:'nullifycv.com',
    timestamp:new Date().toISOString(),file:singleExportName(),
    processing_location:'browser',network_measurement:false,items_nullified:detectedPII.length,
    disclaimer:'Application-generated activity record. Review required; not legal advice.'};
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=singleExportName()+'-audit.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
  // Analytics: who downloads the audit log? These are trust-conscious users —
  // the ones who care about verification. Key signal for our differentiation.
  if (window.va) window.va('event', {
    name: 'audit_downloaded',
    mode: currentMode,
    items_nullified: (detectedPII && detectedPII.length) || 0,
  });
}

/* ── Main processing flow ────────────────────────────────────────────────── */
async function go(){
  if(!currentFile)return;
  const selectedFile=currentFile;
  if(window.ncvValidate) await window.ncvValidate();
  if(currentFile!==selectedFile) return;
  clearError();_redactedPdfBytes=null;
  auditData=null;
  detectedPII=[];
  redactedText='';
  for(const id of ['pad','prev','piiwrap']) $(id).classList.remove('show');
  const run = singleExport = {file: currentFile, started: false, changed: false};
  let maskPainted = false;
  const btn=$('pbtn');btn.disabled=true;
  btn.innerHTML='<div class="spin" style="border-top-color:var(--green-muted);width:11px;height:11px;margin:0;"></div> Nullifying...';
  $('ss').classList.add('show');$('spin').style.display='';

  try{
    const ext=currentFile.name.split('.').pop().toLowerCase();
    const activeKeys=getActiveKeys();
    const targets=[];
    const recordTarget=target=>targets.push(target);
    function review(reason,words=[]){
      run.changed=false;
      _redactedPdfBytes=null;
      redactedText='';
      auditData={file:singleExportName(), processing_engine:exportEngine(ext==='pdf'), timestamp:new Date().toISOString(),
        processing_location:'browser', status:'review_required', review_reason:reason,
        items_nullified:0, pii_detected:detectedPII.length};
      const message=words.length ? nameReviewMessage(words) : reason==='no_redactions_applied'
        ? 'No changes applied. Check the selected targets and document before retrying.'
        : 'Some targets could not be verified. Review the document before retrying.';
      setStatus('Review required — no file exported',0);
      showError(message);
      $('spin').style.display='none';
      btn.disabled=false;
      btn.textContent='Retry';
      btn.onclick=go;
    }

    if(ext==='pdf'){
      /* ── PDF path: extract text+positions, find PII, draw black bars ── */
      setStatus('Extracting text and positions from PDF...',12);
      const {text,items,images,rawBytes,numPages,pageOpCounts,pageCanvases}=await extractPDFData(currentFile,true);
      if(singleExport!==run) return;

      setStatus('Scanning for PII...',35);
      await slp(100);
      if(singleExport!==run) return;
      detectedPII=scanForPII(text,activeKeys,items,recordTarget);
      redactedText=applyTextRedactions(text,detectedPII);

      setStatus('Locating PII coordinates on PDF pages...',55);
      await slp(100);
      if(singleExport!==run) return;
      const positions=findPIIPositions(items,detectedPII);
      pdfPositions=positions;
      reviewSignals(text,detectedPII,null,activeKeys,targets,false);
      if(positions.length && countUncoveredPDFTargets(text,items,targets,positions))
        return review('pdf_target_not_covered',visibleNameWords(text,targets,
          t=>countUncoveredPDFTargets(text,items,[t],positions)>0));

      // Gate image redaction on the `photos` key — only active in bias/client/eeoc modes.
      // When photos mode is on AND images were detected, show the picker so the user
      // explicitly selects which images to redact. Heuristic suggests likely photos.
      let imagesToRedact = [];
      let imageFilterReasons = {};
      let pickerSkipped = false;
      let pickerCancelled = false;
      if (activeKeys.photos && images.length > 0) {
        const filtered = filterToLikelyPhotos(images, numPages);
        imageFilterReasons = filtered.rejectedReasons;
        // Show picker; user can override the heuristic
        setStatus('Reviewing detected images...', 60);
        const userSelection = await showImagePicker(images, pageCanvases, filtered.kept);
        if(singleExport!==run) return;
        if (userSelection === null) {
          // User cancelled — abort the redaction
          pickerCancelled = true;
          setStatus('Cancelled by user', 0);
          $('spin').style.display='none';
          $('pbtn').disabled=false;
          return;
        }
        imagesToRedact = userSelection;
      } else if (activeKeys.photos) {
        // Photos mode is on but no images detected — nothing to do
        const filtered = filterToLikelyPhotos(images, numPages);
        imageFilterReasons = filtered.rejectedReasons;
      } else {
        pickerSkipped = true;
      }

      setStatus('Drawing redaction bars on PDF...',72);
      await slp(100);
      if(singleExport!==run) return;

      if(!positions.length){
        // Translate positional targets to source spans only for text fallback.
        const spans=targets.flatMap(t=>t.items
          ? t.items.map(i=>({start:i.sourceStart,end:i.sourceEnd})) : [t]);
        const verified=verifyBatchTextRedactions(text,detectedPII,spans);
        if(verified.unresolvedTargetCount || (imagesToRedact.length && targets.length))
          return review('pdf_target_not_covered',visibleNameWords(text,targets,
            t=>verifyBatchTextRedactions(text,detectedPII,[t]).unresolvedTargetCount>0));
        if(!imagesToRedact.length && text===verified.redacted) return review('no_redactions_applied');
        redactedText=verified.redacted;
      }
      if(positions.length>0 || imagesToRedact.length>0){
        const built=await buildRedactedPDF(rawBytes,positions,imagesToRedact,()=>{ maskPainted=true; });
        if(singleExport!==run) return;
        if(!maskPainted || !built?.length) return review('no_redactions_applied');
        _redactedPdfBytes=built;
        const photoNote = imagesToRedact.length > 0
          ? ' + ' + imagesToRedact.length + ' image' + (imagesToRedact.length===1?'':'s')
          : '';
        setStatus('Redacted PDF ready — '+detectedPII.length+' items'+photoNote+' nullified',90);
      }else{
        setStatus('PII found in text — PDF bars could not be placed (complex layout)',90);
      }
      await slp(100);
      if(singleExport!==run) return;

      showPreview(redactedText,detectedPII);
      showPIIList(detectedPII);
      const completeMsg = imagesToRedact.length > 0
        ? '✓ Complete — '+detectedPII.length+' items + '+imagesToRedact.length+' image'+(imagesToRedact.length===1?'':'s')+' nullified'
        : '✓ Complete — '+detectedPII.length+' items nullified';
      setStatus(completeMsg,100);
      if(window.markBytesVerified)markBytesVerified();
      $('spin').style.display='none';
      // Analytics: processing completed successfully
      if (window.va) window.va('event', {
        name: 'file_processed',
        format: 'pdf',
        mode: currentMode,
        items_nullified: detectedPII.length,
        photos_redacted: imagesToRedact.length,
      });

      // ── Photo warning banner ─────────────────────────────────────────────
      // If photos were detected but not redacted (standard mode), warn the user.
      // This is a credibility issue — many CVs include photos that the user
      // probably wants removed.
      if (images.length > 0 && !activeKeys.photos) {
        showPhotoWarning(images.length);
      } else {
        hidePhotoWarning();
      }

      auditData={tool:'NullifyCV v2.3.1',site:'nullifycv.com',
        report_id:'NCV-'+Date.now(),timestamp:new Date().toISOString(),
        file:singleExportName(),file_size_bytes:currentFile.size,
        processing_engine:exportEngine(true),
        output_format:_redactedPdfBytes?'redacted PDF (black bars)':'plain text',
        processing_location:'browser',network_measurement:false,
        items_nullified:detectedPII.length,
        images_nullified:imagesToRedact.length,
        images_detected:images.length,
        image_detection_diagnostics:{
          per_page_op_counts: pageOpCounts,
          images_by_source: images.reduce((acc,img)=>{
            acc[img.source||'unknown']=(acc[img.source||'unknown']||0)+1;
            return acc;
          },{}),
          images_filtered_out: images.length - imagesToRedact.length,
          filter_rejection_reasons: imageFilterReasons,
        },
        redaction_positions:positions.length,
        position_finder_diagnostics: positions._diagnostics || null,
        active_redaction_keys:Object.keys(activeKeys),
        items:detectedPII.map(p=>({type:p.type,label:p.label,confidence:p.conf})),
        disclaimer:'Application-generated activity record. Review required; not legal advice.'};

      // Download redacted PDF if we have it, otherwise text
      queueSingleExport(run, _redactedPdfBytes ? maskPainted : redactedText !== text,
        activeKeys.name ? visibleProfileLinks(redactedText,detectedPII) : []);

      btn.disabled=false;
      if(_redactedPdfBytes){
        btn.innerHTML='<svg width="13" height="13" viewBox="0 0 14 14" fill="none"><path d="M7 2v7M4 6l3 3 3-3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><line x1="2" y1="12" x2="12" y2="12" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg> Download redacted PDF';
        btn.onclick=downloadRedactedPDF;
      }else{
        btn.innerHTML='Download text version';
        btn.onclick=downloadRedactedText;
      }
      setReprocessAvailable(true);

    }else{
      /* ── DOCX path: extract text, redact, output clean text ── */
      setStatus('Extracting text from DOCX...',20);
      const header=activeKeys.name ? {} : null;
      const text=await extractDOCXText(currentFile,header);
      if(singleExport!==run) return;
      setStatus('Scanning for PII...',45);await slp(150);
      if(singleExport!==run) return;
      detectedPII=scanForPII(text,activeKeys,undefined,recordTarget,'docx');
      matchWordHeader(text,detectedPII,header,recordTarget);
      setStatus('Nullifying '+detectedPII.length+' items...',68);await slp(120);
      if(singleExport!==run) return;
      const reason=reviewSignals(text,detectedPII,header,activeKeys,targets,false);
      if(reason) return review(reason);
      const {redacted:output,unresolvedTargetCount}=verifyBatchTextRedactions(text,detectedPII,targets);
      if(unresolvedTargetCount) return review('text_target_not_covered',visibleNameWords(text,targets,
        t=>verifyBatchTextRedactions(text,detectedPII,[t]).unresolvedTargetCount>0));
      if(wordHeaderResidual(output,header)) return review('name_not_confirmed');
      if(output===text) return review('no_redactions_applied');
      redactedText=output;
      setStatus('Generating output...',88);await slp(100);
      if(singleExport!==run) return;
      showPreview(redactedText,detectedPII);showPIIList(detectedPII);
      setStatus('✓ Complete — '+detectedPII.length+' items nullified',100);if(window.markBytesVerified)markBytesVerified();
      $('spin').style.display='none';
      // Analytics: processing completed successfully
      if (window.va) window.va('event', {
        name: 'file_processed',
        format: 'docx',
        mode: currentMode,
        items_nullified: detectedPII.length,
      });

      auditData={tool:'NullifyCV v2.3.1',site:'nullifycv.com',
        report_id:'NCV-'+Date.now(),timestamp:new Date().toISOString(),
        file:singleExportName(),processing_engine:exportEngine(false),
        processing_location:'browser',network_measurement:false,items_nullified:detectedPII.length,
        disclaimer:'Consistent with GDPR Article 5. Not legal advice.'};

      queueSingleExport(run, redactedText !== text,
        activeKeys.name ? visibleProfileLinks(redactedText,detectedPII) : []);
      btn.disabled=false;
      btn.innerHTML='Download again';btn.onclick=downloadRedactedText;
      setReprocessAvailable(true);
    }

    $('pad').classList.add('show');
    $('padok').textContent='✓ '+detectedPII.length+' items nullified — processed locally. Review the output before sharing.';

  }catch(err){
    if(singleExport!==run) return;
    run.changed=false;
    console.error('[NullifyCV]',err);showError(err.message);setStatus('Error',0);
    $('spin').style.display='none';btn.disabled=false;btn.innerHTML='Retry';btn.onclick=go;
  }
}

document.addEventListener('DOMContentLoaded',()=>{
  initPdfJs();
  document.getElementById('tgrid')?.addEventListener('keydown',e=>{
    const card=e.target.closest('.tcard');
    if(card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();toggleCard(card);}
  });
  // checkout.js restores work and validates paid access after capturing locked UI state.
  // Init batch UI (shows only for pro/team)
  initBatchUI();
  // Initialize the batch mode banner with the default mode
  updateBatchModeBanner();
  // Local-processing information is explanatory, not a network measurement.

});

/* ── Upgrade modal ────────────────────────────────────────────────────────── */
const UPGRADE_COPY = {
  mode: {
    title: 'Unlock advanced redaction modes',
    desc:  'Bias Strip targets school names, graduation years and pronouns. Client Sub. targets candidate contact details before forwarding to clients. EEOC mode applies the broader blind-review profile. Unlock with the Single CV purchase — all redaction options for your selected source CV.'
  },
  target: {
    title: 'Unlock additional redaction targets',
    desc:  'School names, gender pronouns, LinkedIn URLs and file metadata are paid targets. Check the exported file for missed details. These options cannot eliminate bias. Unlock with the Single CV purchase — one-time, no subscription.'
  }
};

// Track whether the most recently shown upgrade modal led to a checkout click.
// If the modal closes without a click on a Stripe link, we record dismissal.
// The flag is window-scoped because the checkout_click handler lives in
// index.html (it runs on every link site-wide, not just from the modal).
let _upgradeModalOpenTrigger = null;
window.ncvUpgradeIntent = null;

function showUpgrade(type, value) {
  const copy = UPGRADE_COPY[type] || UPGRADE_COPY.mode;
  document.getElementById('upgrade-title').textContent = copy.title;
  document.getElementById('upgrade-desc').textContent  = copy.desc;
  document.getElementById('upgrade-overlay').style.display = 'block';
  document.getElementById('upgrade-modal').style.display   = 'block';
  // Analytics: how often does the upgrade modal appear?
  // Pairs with checkout_click to measure modal → checkout conversion.
  _upgradeModalOpenTrigger = type;
  window.ncvUpgradeIntent = value ? { type, value } : null;
  window._upgradeModalCheckoutClicked = false;
  if (window.va) window.va('event', { name: 'upgrade_modal_shown', trigger: type });
}

function closeUpgrade() {
  document.getElementById('upgrade-overlay').style.display = 'none';
  document.getElementById('upgrade-modal').style.display   = 'none';
  // Analytics: modal dismissed without checkout click — the implicit "no thanks".
  // If most modals get dismissed, the offer or copy needs work.
  if (window.va && _upgradeModalOpenTrigger && !window._upgradeModalCheckoutClicked) {
    window.va('event', { name: 'upgrade_modal_dismissed', trigger: _upgradeModalOpenTrigger });
  }
  _upgradeModalOpenTrigger = null;
  window.ncvUpgradeIntent = null;
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeUpgrade();
});

/* ── NullifyCV Licence Key System ─────────────────────────────────────────────
   Move 2 (June 2026): localStorage entries are no longer trusted. The licence
   stored under 'ncv_licence_v2' is a {payload, signature} object issued by
   /api/issue-licence after Stripe verifies the purchase. On every page load,
   we send the stored licence to /api/validate-licence, which recomputes the
   HMAC-SHA256 signature server-side and rejects forgeries.

   Legacy 'ncv_licence' entries (pre-Move-2, unsigned) are ignored and removed.
   Existing signed licences retain their purchased access.
   ─────────────────────────────────────────────────────────────────────────── */

let activeLicence = null;

/* ── Load and validate stored licence on page load ────────────────────────── */
async function loadStoredLicence() { return window.ncvValidate ? window.ncvValidate() : false; }

/* ── Apply licence — unlock features ── */
function applyLicence(tier) {
  if(!['seeker','pro','team'].includes(tier)) return;
  activeLicence = { ...(activeLicence || {}), tier };
  const isSeeker = ['seeker','pro','team'].includes(tier);
  const isPro    = ['pro','team'].includes(tier);

  // Unlock mode tabs
  document.querySelectorAll('.tab-locked').forEach(tab => {
    tab.classList.remove('tab-locked');
    const txt = tab.textContent.replace(' 🔒','').trim();
    tab.textContent = txt;
    if (txt === 'Bias strip') tab.onclick = function(){ setMode('bias', this); };
    if (txt === 'Client sub.') tab.onclick = function(){ setMode('client', this); };
    if (txt === 'EEOC') tab.onclick = function(){ setMode('eeoc', this); };
  });

  // Unlock target cards
  document.querySelectorAll('.tcard-locked').forEach(card => {
    card.classList.remove('tcard-locked');
    card.querySelector('.tbox').textContent = '';
    card.onclick = function(){ toggleCard(this); };
  });

  // Update licence input area
  const licBox = document.getElementById('licence-box');
  if (licBox) licBox.style.display = 'none';
  // Show batch UI for pro/team
  initBatchUI();
}

/* ── Show licence status bar ── */
function showLicenceStatus(licence) {
  const bar = document.getElementById('licence-status');
  if (!bar) return;
  const expDate = new Date(licence.expires).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
  const tierLabel = licence.tier === 'pro' ? 'Batch' : licence.tier === 'team' ? 'Team' : 'Existing pass';
  const status = licence.plan === 'single'
    ? 'This CV is unlocked. You can edit and download it again.'
    : `${tierLabel} active${licence.expires ? ' — through '+expDate : ' for this CV'}`;
  const billing = licence.plan === 'annual' || licence.tier === 'team'
    ? ' · <button type="button" onclick="ncvManageBilling()">Manage billing</button>'
    : '';
  bar.innerHTML = `<span style="color:var(--green-mid)">✓</span> ${status}${billing}`;
  bar.style.display = 'flex';
}

/* ── Activate key from input field ── */
async function activateLicenceKey() {
  // Under Move 2 (June 2026), licences are signed by the server and issued only
  // after a successful Stripe checkout. There is no way for a user to manually
  // type in a key and gain access — doing so would be a forgery vector. If a
  // user lost their localStorage (e.g. switched browsers), the recovery path
  // is to contact support and have us re-issue. Move 3 will automate this via
  // an email lookup against Stripe; for now, support is the channel.
  const err = document.getElementById('licence-err');
  if (err) {
    err.innerHTML = 'Manual key entry has been replaced with a more secure system. ' +
                    'If you lost access to your purchase, please email ' +
                    '<a href="mailto:support@nullifycv.com?subject=Restore%20access" style="color:inherit;text-decoration:underline;">support@nullifycv.com</a> ' +
                    'with your Stripe receipt. Automated recovery is not available yet; we will verify the purchase and explain the available options.';
  }
}

/* ── Check URL for auto-activation from success page ── */
function checkURLLicence() {
  const params    = new URLSearchParams(window.location.search);
  const activated = params.get('activated');
  if (activated) {
    // Fire and forget — loadStoredLicence is async, but UI updates happen
    // inside applyLicence/showLicenceStatus once validation completes.
    loadStoredLicence();
    window.history.replaceState({}, '', '/');
    return true;
  }
  return false;
}





/* ══════════════════════════════════════════════════════════════════════════ */
/* ── BATCH PROCESSING (Pro / Team only) ─────────────────────────────────── */
/* ══════════════════════════════════════════════════════════════════════════ */

let batchQueue   = [];   // Array of File objects
let batchRunning = false;

/* ── Show / hide batch UI based on licence tier ── */
function initBatchUI() {
  const tier = activeLicence ? activeLicence.tier : null;
  const batchSection = document.getElementById('batch-section');
  if (!batchSection) return;
  if (tier === 'pro' || tier === 'team') {
    batchSection.style.display = 'block';
  } else {
    batchSection.style.display = 'none';
  }
}

/* ── Add files to batch queue ── */
function batchAddFiles(files) {
  if (batchRunning) return;
  const allowed = ['pdf','docx','doc'];
  let added = 0;
  for (const file of files) {
    const ext = file.name.split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) continue;
    if (batchQueue.length >= 200) { batchShowError('Maximum 200 files per batch.'); break; }
    // Avoid duplicates
    if (batchQueue.find(f => f.name === file.name && f.size === file.size)) continue;
    batchQueue.push(file);
    added++;
  }
  if (added > 0) {
    batchResetDownloads();
    batchRenderQueue();
    document.getElementById('batch-run-btn').disabled = false;
  }
}

/* ── Render the queue list ── */
function batchRenderQueue() {
  const list  = document.getElementById('batch-list');
  const count = document.getElementById('batch-count');
  if (!list) return;

  count.textContent = batchQueue.length + ' file' + (batchQueue.length !== 1 ? 's' : '') + ' queued';
  list.innerHTML = '';

  batchQueue.forEach((file, i) => {
    const row = document.createElement('div');
    row.className = 'batch-row';
    row.id = 'brow-' + i;
    row.innerHTML = `
      <span class="batch-row-icon">${file.name.endsWith('.pdf') ? '📄' : '📝'}</span>
      <span class="batch-row-name">${esc(file.name)}</span>
      <span class="batch-row-size">${fmtSize(file.size)}</span>
      <span class="batch-row-status" id="bstat-${i}">queued</span>
      <button class="batch-row-del" onclick="batchRemove(${i})" aria-label="Remove">×</button>
    `;
    list.appendChild(row);
  });
}

/* ── Remove a file from queue ── */
function batchRemove(i) {
  if (batchRunning) return;
  batchResetDownloads();
  batchQueue.splice(i, 1);
  batchRenderQueue();
  if (batchQueue.length === 0) document.getElementById('batch-run-btn').disabled = true;
}

function batchClear() {
  if (batchRunning) return;
  batchResetDownloads();
  batchQueue = [];
  batchRenderQueue();
  document.getElementById('batch-run-btn').disabled = true;
  batchShowError('');
}

function batchShowError(msg) {
  const el = document.getElementById('batch-err');
  if (el) el.textContent = msg;
}

function batchResetDownloads() {
  $('batch-results').hidden = true;
  $('batch-dl-btn').hidden = true;
  $('batch-dl-btn').onclick = null;
  $('batch-audit-btn').onclick = null;
  const register = $('batch-register-btn');
  if (register) { register.onclick = null; register.hidden = true; }
  const registerStatus = $('batch-register-status');
  if (registerStatus) registerStatus.textContent = '';
  $('batch-zip-status').textContent = '';
  $('batch-progress-wrap').style.display = 'none';
}

function batchDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/* Batch verification uses source occurrences, not the finder's value-level diagnostics. */
function countUncoveredPDFTargets(text, items, targets, masks) {
  const validRect = r => Number.isInteger(r.pageNum) && r.pageNum > 0 &&
    [r.x, r.y, r.w, r.h, r.x + r.w, r.y + r.h].every(Number.isFinite) && r.w > 0 && r.h > 0;
  const byPage = new Map();
  for (const mask of masks.filter(validRect)) {
    if (!byPage.has(mask.pageNum)) byPage.set(mask.pageNum, []);
    byPage.get(mask.pageNum).push(mask);
  }
  const covered = new Set(items.filter(item => item.maskCoordinatesSupported && validRect(item) &&
    byPage.get(item.pageNum)?.some(mask => mask.x <= item.x && mask.y <= item.y &&
      mask.x + mask.w >= item.x + item.w && mask.y + mask.h >= item.y + item.h)));

  const unresolved = new Set();
  for (const target of targets) {
    const fragments = target.items || items.filter(item => item.sourceStart < target.end &&
      item.sourceEnd > target.start && item.sourceStart < item.sourceEnd);
    let sourceGap = false;
    if (!target.items) {
      // Extraction can insert whitespace between items, but every other
      // character in the detected span must trace back to a masked fragment.
      let cursor = target.start;
      for (const fragment of fragments) {
        if (fragment.sourceStart > cursor && /\S/.test(text.slice(cursor, fragment.sourceStart))) sourceGap = true;
        cursor = Math.max(cursor, fragment.sourceEnd);
      }
      if (cursor < target.end && /\S/.test(text.slice(cursor, target.end))) sourceGap = true;
    }
    if (sourceGap || !fragments.length || fragments.some(item => !covered.has(item))) {
      // Treat the same source span as one target, even under several categories.
      const key = target.items
        ? `${fragments[0]?.sourceStart}:${fragments.at(-1)?.sourceEnd}`
        : `${target.start}:${target.end}`;
      unresolved.add(key);
    }
  }
  return unresolved.size;
}

function verifyBatchTextRedactions(text, pii, targets) {
  // Use the same literal matches as the text redactor, on the original text.
  // An overlap is covered only by the actual union of the replaced spans.
  const ranges = [];
  for (const item of pii) {
    const escaped = item.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    for (const match of text.matchAll(new RegExp(escaped, 'gi'))) {
      ranges.push({ start: match.index, end: match.index + match[0].length, type: item.type });
    }
  }
  ranges.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged = [];
  for (const range of ranges) {
    const previous = merged.at(-1);
    if (previous && range.start <= previous.end) previous.end = Math.max(previous.end, range.end);
    else merged.push(range);
  }
  const unresolved = new Set(targets.filter(target => !merged.some(
    range => range.start <= target.start && range.end >= target.end
  )).map(target => `${target.start}:${target.end}`));
  if (unresolved.size) return { unresolvedTargetCount: unresolved.size, redacted: text };
  let redacted = '', offset = 0;
  for (const range of merged) {
    redacted += text.slice(offset, range.start) + '[' + range.type + ' NULLIFIED]';
    offset = range.end;
  }
  return { unresolvedTargetCount: 0, redacted: redacted + text.slice(offset) };
}

/* ── Process one file without ever returning original PDF bytes ── */
// Only accept direct, fully positioned draws on ordinary PDF pages.
function batchImagePlan(pages, images) {
  if (!Array.isArray(images) || !images.length || images.length>64) return null;
  let portraits=0, matched=0;
  for (const {page,ops,width,height,simple} of pages) {
    if (!simple || ![width,height].every(n=>Number.isFinite(n)&&n>0)) return null;
    let count=0;
    for (const [op,n] of Object.entries(ops)) {
      if (/^(beginGroup|paintForm|beginAnnotation|op_|setFillColorN|setStrokeColorN)/.test(op)) return null;
      if (!/image|jpeg/i.test(op)) continue;
      if (!['paintImageXObject','paintInlineImageXObject','paintJpegXObject'].includes(op) ||
          !Number.isSafeInteger(n) || n<1) return null;
      count+=n;
    }
    const boxes=images.filter(i=>i.pageNum===page);
    if (boxes.length!==count) return null;
    let area=0;
    for (const img of boxes) {
      const {x,y,w,h,source}=img;
      if (source!=='direct' || ![x,y,w,h].every(Number.isFinite) || w<20 || h<20 ||
          x<0 || y<0 || x+w>width || y+h>height) return null;
      area+=w*h;
      if (portraitCandidate(img,height)) portraits++;
    }
    if (area>width*height*0.25) return null;
    matched+=count;
  }
  return matched===images.length ? {portraits} : null;
}

function exportEngine(pdf){
  if(!pdf) return 'mammoth@1.6.0';
  const version=window.pdfjsLib?.version;
  return (version ? 'pdf.js@'+version : 'pdf.js')+' + pdf-lib@1.17.1';
}

// Locate loose parts of a detected name, including Emma's, d'Emma, Emma-led,
// unaccented spellings, surnames and user names. Offsets refer to the source.
function nameRemnants(text, names, headerNames=[], includeLinks=true) {
  const fold = v => v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const particles = /^(?:van|von|der|den|de|da|di|do|du|del|della|dos|das|des|la|le|el|al|bin|ten|ter|te|zu|zur|und)$/u;
  const given = new Set(), other = new Set();
  const add = (value,headerOnly) => {
    const ordered = value.includes(',') ? value.split(',').reverse().join(' ') : value;
    const words = ordered.trim().split(/\s+/u);
    if (words.length < 2) return;
    words.forEach((word,i) => {
      for (const part of word.match(/[\p{L}\p{M}]+/gu) || []) {
        const key = fold(part);
        if ([...key].length < 2 || particles.test(key)) continue;
        (i===0 && !headerOnly ? given : other).add(key);
      }
    });
  };
  names.forEach(v => add(v,false));
  headerNames.forEach(v => add(v,true));
  const found = [];
  if (!given.size && !other.size) return found;
  for (const m of text.matchAll(/[\p{L}\p{M}]+/gu)) {
    const key = fold(m[0]);
    const stem = key.length > 3 && key.endsWith('s') ? key.slice(0,-1) : key;
    const hit = set => set.has(key) || set.has(stem);
    // Surnames and weak header evidence need a capital, so that "young team"
    // is not mistaken for Young. A user name or link counts in lower case.
    const before = text.slice(Math.max(0,m.index-80),m.index).match(/\S*$/u)[0];
    const after = text.slice(m.index,m.index+80).match(/^\S*/u)[0];
    // Web links are a separate target. Do not hold a file for one left visible
    // by choice; when that target is on, a link still needs actual coverage.
    if (!includeLinks && /(?:https?:\/\/|www\.|\p{L}\.\p{L}{2,}\/)/iu.test(before+after)) continue;
    const strong = /^\p{Lu}/u.test(m[0]) || /[@_]|\p{L}\.\p{L}|\p{L}\/\p{L}/u.test(before+after);
    if (hit(given) || (strong && hit(other))) found.push({start:m.index,end:m.index+m[0].length});
  }
  return found;
}

// Words shown on screen only. Never add them to an audit log or analytics.
function visibleNameWords(text, targets, isUncovered) {
  const words = new Map();
  for (const t of targets) {
    if (!t.namePart || !isUncovered(t)) continue;
    const word = text.slice(t.start,t.end);
    if (!words.has(word.toLowerCase())) words.set(word.toLowerCase(),word);
  }
  return [...words.values()].slice(0,3);
}

function nameReviewMessage(words) {
  const list = words.map(w=>'"'+w+'"').join(', ');
  return 'Part of a name is still visible: '+list+'. No file was exported. '+
    'Remove or replace '+(words.length===1?'this word':'these words')+' in the original document, then upload it again. '+
    'Other details may also need review.';
}

// A LinkedIn profile identifies a person even without a readable name.
// Run on the redacted text: a link that was removed is no longer there.
function visibleProfileLinks(output, pii) {
  const fold = v => v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
  const parts = pii.filter(p=>p.type==='NAME')
    .flatMap(p=>fold(p.value).match(/\p{L}{4,}/gu) || []);
  const links = output.match(/(?:https?:\/\/|www\.)[^\s<>"]+|(?<![@\w.-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"]+/giu) || [];
  return [...new Set(links.filter(link => /linkedin\.com\/(?:in|pub)\//i.test(link) ||
    parts.some(part=>fold(link).includes(part))))];
}

// Independent review signals. Never turn uncertain matches into masks.
// Both export paths verify these spans against the actual source coverage.
function reviewSignals(text, pii, header, activeKeys, targets, requireName=true) {
  const recordTarget = target => targets.push(target);
  if (activeKeys.name) {
    const names = pii.filter(p => p.type === 'NAME');
    if (header?.uncertain || (requireName && !names.length && !header?.name)) return 'name_not_confirmed';
    // Any remaining part of the name requires coverage by an existing mask.
    // Never create a new mask here: name parts can also be ordinary words.
    for (const {start,end} of nameRemnants(text,names.map(n=>n.value),header?.reviewNames || [], !!activeKeys.urls))
      recordTarget({start,end,namePart:true});
    for (const {value} of names) {
      const escaped = value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/\s+/g,'\\s+');
      for (const m of text.matchAll(new RegExp(escaped,'giu'))) {
        recordTarget({start:m.index,end:m.index+m[0].length});
      }
    }
  }
  if (!activeKeys.contact) return;
  for (const m of text.matchAll(/[^\r\n]+/g)) {
    const line = m[0];
    // Flag uncovered e-mail markers, including broken addresses.
    for (const at of line.matchAll(/@/g)) {
      const start = m.index + at.index;
      if (!targets.some(t => t.start <= start && t.end > start)) recordTarget({start,end:start+1});
    }
    if (/^\s*(?:KvK|Project ID|Invoice|ISBN|Budget|Serial(?: number)?|Version|Certificate|Employee ID|Personnel number|Account number|VAT|Reference|Order|SKU)\s*:/i.test(line)) continue;
    for (const number of line.matchAll(/(?<![\p{L}\d])\+?\d[\d ().-]{5,30}\d(?![\p{L}\d])/gu)) {
      const digits = number[0].replace(/\D/g,'');
      if (digits.length < 7 || digits.length > 15 || /^(?:19|20)\d{2}\s*-\s*(?:19|20)\d{2}$/.test(number[0])) continue;
      const start=m.index+number.index;
      const end=start+number[0].length;
      if (!targets.some(t => t.start <= start && t.end >= end)) recordTarget({start,end});
    }
    // A partial address match (e.g. just a postcode) is insufficient.
    // "minskade ... 24 %" is a Swedish achievement, not a Dutch quay.
    const addressContext = line.replace(/\d+(?:[.,]\d+)?[ \t]*%/g,'');
    // Also flag a postcode or street cue when the strict parser rejected
    // an unfamiliar separator or trailing text. Require actual coverage.
    const postalCue = /\b(?:[a-z]{1,2}\d[\da-z]?[ \t]*\d[a-z]{2}|[a-z]\d[a-z][ \t]*\d[a-z]\d)\b/iu.test(line);
    const streetCue = /\b\d{1,5}[a-z]?[ \t]+(?:[\p{L}\p{M}.'’\-]+[ \t]+){1,7}(?:close|crescent|terrace|square|parkway|pkwy|ct|pl|dr|route|place|passage|cours)\b/iu.test(line);
    if (postalCue || streetCue || (/\d/u.test(addressContext) && /(?:주소|\b(?:street|st|avenue|ave|road|rd|boulevard|blvd|drive|lane|ln|way|court|rue|allée|chemin|calle|avenida|plaza|paseo|address|adresse|adres|dirección|anschrift|domicilio|osoite|adress|impasse|quai|avda)\b|\p{L}(?:straße|strasse|str\.|platz|straat|laan|weg|plein|singel|kade|dijk|gracht|gatan|vägen|gränd|stigen|torget|gasse|allee|katu|kuja|polku|tori|tie|로|길)(?=\s|\d|$))/iu.test(line))) {
      const start=m.index+line.length-line.trimStart().length;
      recordTarget({start,end:start+line.trim().length});
    }
  }
}

async function batchProcessFile(file, activeKeys, maskImages=false) {
  const ext = file.name.split('.').pop().toLowerCase();

  const targets = [];
  const recordTarget = target => targets.push(target);
  if (ext === 'pdf') {
    const { text, items, images, rawBytes, numPages, pageOpCounts } = await extractPDFData(file, true);
    // Inspect the raw paint operations before any size or shape filtering.
    // PDF.js can batch repeated or inline images without individual boxes.
    // No OCR in this path: never infer that a logo or photo is text-free.
    const incomplete = !Array.isArray(pageOpCounts) || !Number.isInteger(numPages) ||
      numPages < 1 || pageOpCounts.length !== numPages ||
      pageOpCounts.some((page,i)=>page?.page !== i+1 || !page.ops);
    let imageOps = 0;
    if (!incomplete) {
      for (const {ops} of pageOpCounts) {
        for (const [op,count] of Object.entries(ops)) {
          if (/^paint(?:Image|InlineImage|SolidColorImage|Jpeg)/i.test(op)) imageOps += count;
        }
      }
    }
    const plan = !incomplete && maskImages===true && imageOps>0
      ? batchImagePlan(pageOpCounts,images) : null;
    if (incomplete || (!plan && (imageOps || images?.length))) {
      return { status:'review_required', reviewReason:incomplete ? 'pdf_image_check_incomplete' : 'pdf_image_review',
        piiDetected:null, unresolvedTargetCount:null, imagePaintOps:incomplete ? null : imageOps };
    }
    const pii = scanForPII(text, activeKeys, items, recordTarget);
    const reason = reviewSignals(text, pii, null, activeKeys, targets);
    if (reason) return {status:'review_required', reviewReason:reason, piiDetected:pii.length, unresolvedTargetCount:1};
    const positions = findPIIPositions(items, pii);

    const unresolvedTargetCount = countUncoveredPDFTargets(text, items, targets, positions);
    const metadata = { piiDetected:pii.length, unresolvedTargetCount, imagesDetected:plan ? images.length : 0 };
    if (unresolvedTargetCount || !positions.length) {
      return { status: 'review_required', ...metadata,
        nameWords: visibleNameWords(text,targets,t=>countUncoveredPDFTargets(text,items,[t],positions)>0),
        reviewReason: unresolvedTargetCount ? 'pdf_target_not_covered' : 'no_redactions_applied' };
    }
    let bytes;
    if (plan) {
      let verified=false;
      try {
        bytes=await buildRedactedPDF(rawBytes,positions,images,undefined,()=>{verified=true;});
      } catch { verified=false; }
      if (!verified || !bytes?.length) return {status:'review_required',reviewReason:'pdf_image_check_incomplete',
        ...metadata,imagePaintOps:imageOps};
    } else bytes=await buildRedactedPDF(rawBytes, positions, []);
    return { status: 'redacted', ext: 'pdf', bytes, ...metadata,
      profileLinkVisible: !!activeKeys.name && visibleProfileLinks(applyTextRedactions(text,pii),pii).length>0,
      textRegions: positions.length, imagesNullified:metadata.imagesDetected,
      ...(plan ? {imagePaintOps:imageOps,portraitCandidates:plan.portraits} : {}) };

  } else {
    const header = activeKeys.name ? {} : null;
    const text = await extractDOCXText(file,header);
    const pii = scanForPII(text, activeKeys, undefined, recordTarget, 'docx');
    if (header?.name) matchWordHeader(text,pii,header,recordTarget);
    const reason = reviewSignals(text, pii, header, activeKeys, targets);
    if (reason) return {status:'review_required', reviewReason:reason, piiDetected:pii.length, unresolvedTargetCount:1};
    const { unresolvedTargetCount, redacted } = verifyBatchTextRedactions(text, pii, targets);
    if (header?.name && wordHeaderResidual(redacted,header)) {
      return {status:'review_required', reviewReason:'name_not_confirmed', piiDetected:pii.length, unresolvedTargetCount:1};
    }
    if (unresolvedTargetCount || text === redacted) {
      return { status: 'review_required', piiDetected: pii.length, unresolvedTargetCount,
        nameWords: visibleNameWords(text,targets,t=>verifyBatchTextRedactions(text,pii,[t]).unresolvedTargetCount>0),
        reviewReason: unresolvedTargetCount ? 'text_target_not_covered' : 'no_redactions_applied' };
    }
    return { status: 'redacted', ext: 'txt', bytes: new TextEncoder().encode(redacted),
      profileLinkVisible: !!activeKeys.name && visibleProfileLinks(redacted,pii).length>0, piiDetected: pii.length, unresolvedTargetCount };
  }
}

/* ── Run the batch ── */
async function batchRun() {
  if (batchRunning || !batchQueue.length) return;
  const imageChoice=document.getElementById('batch-mask-images');
  const maskImages=imageChoice?.checked===true;
  if (imageChoice) imageChoice.disabled=true;
  batchRunning = true;

  const runBtn = $('batch-run-btn');
  const resultsPanel = $('batch-results');
  const progWrap = $('batch-progress-wrap');
  const progBar = $('batch-progress-bar');
  const progTxt = $('batch-progress-txt');
  runBtn.disabled = true;
  batchResetDownloads();
  batchShowError('');
  let started = false;

  try {
    if (window.ncvValidate) await window.ncvValidate();
    if (!activeLicence || !['pro','team'].includes(activeLicence.tier)) {
      batchShowError('Annual batch access is required.');
      return;
    }
    started = true;
    runBtn.textContent = 'Processing…';
    progWrap.style.display = 'block';
    progBar.style.width = '0%';
    try { if (typeof window.va === 'function') window.va('event', {name:'batch_started'}); } catch {}
    const activeKeys = getActiveKeys();
    const mode = currentMode;
    const results = [];
    const auditItems = [];
    let review = 0;
    let errors = 0;

    for (let i = 0; i < batchQueue.length; i++) {
      const file = batchQueue[i];
      const statEl = document.getElementById('bstat-' + i);
      const showStatus = (label, color) => {
        if (statEl) { statEl.textContent = label; statEl.style.color = color; }
      };
      showStatus('Processing…', 'var(--green-muted)');
      progBar.style.width = (i / batchQueue.length * 100) + '%';
      progTxt.textContent = (i + 1) + ' of ' + batchQueue.length + ' — ' + file.name;
      try {
        const result = await batchProcessFile(file, activeKeys, maskImages);
        const auditEntry = {
          file: file.name,
          status: result.status,
          processing_engine: exportEngine(/\.pdf$/i.test(file.name)),
          pii_detected: result.piiDetected,
          unresolved_target_count: result.unresolvedTargetCount,
          review_reason_codes: result.reviewReason ? [result.reviewReason] : []
        };
        if (typeof result.portraitCandidates==='number') auditEntry.possible_portraits=result.portraitCandidates;
        if (typeof result.imagePaintOps === 'number') auditEntry.image_paint_ops = result.imagePaintOps;
        if (typeof result.textRegions === 'number') auditEntry.text_regions = result.textRegions;
        if (typeof result.imagesNullified === 'number') {
          auditEntry.images_nullified = result.imagesNullified;
          auditEntry.images_detected = result.imagesDetected;
        }
        if (result.status === 'redacted') {
          const name = 'CV-' + String(i + 1).padStart(3, '0') + '-redacted.' + result.ext;
          results.push({ name, bytes: result.bytes });
          auditEntry.export_file = name;
          showStatus((result.imagesNullified ? result.imagesNullified+(result.imagesNullified===1?' image masked · ':' images masked · ') : 'Redactions applied · ') + name +
            (result.profileLinkVisible ? ' · check: profile link still visible' : ''), result.profileLinkVisible ? 'var(--ink3)' : 'var(--green-mid)');
        } else {
          review++;
          const count = result.unresolvedTargetCount;
          if (result.reviewReason === 'pdf_image_review') {
            showStatus('Embedded image — check PDF manually', 'var(--ink3)');
          } else if (result.reviewReason === 'pdf_image_check_incomplete') {
            showStatus('Image check incomplete — review PDF', 'var(--ink3)');
          } else if (result.reviewReason === 'name_not_confirmed') {
            showStatus('Name uncertain — review required', 'var(--ink3)');
          } else if (result.nameWords?.length) {
            showStatus('Name still visible: '+result.nameWords.map(w=>'"'+w+'"').join(', ')+' — review required', 'var(--ink3)');
          } else showStatus(count ? `${count} uncovered target${count === 1 ? '' : 's'} — review required`
            : 'No redactions applied — review required', 'var(--ink3)');
        }
        auditItems.push(auditEntry);
      } catch {
        errors++;
        auditItems.push({ file: file.name, status: 'error', unresolved_target_count: null, review_reason_codes: [], error_code: 'processing_failed' });
        showStatus('Processing failed — not exported', '#c0392b');
      }
      await slp(50);
    }

    progBar.style.width = '100%';
    progTxt.textContent = results.length + ' redacted · ' + review + ' need review · ' + errors + ' failed. '
      + (results.length ? 'Check each export before sharing.' : 'No files to export.');
    const now = new Date();
    const batchId = window.crypto?.randomUUID?.().slice(0,8).toUpperCase() || now.getTime().toString(36).toUpperCase();
    let zipReady = false;
    const auditLog = {
      batch_id: batchId,
      tool: 'NullifyCV',
      timestamp: now.toISOString(),
      redaction_mode: mode,
      total_files: batchQueue.length,
      redacted: results.length,
      review_required: review,
      known_unresolved_target_count: auditItems.reduce((sum, item) => sum + (item.unresolved_target_count ?? 0), 0),
      errors,
      processing_location: 'browser',
      network_measurement: false,
      active_keys: Object.keys(activeKeys).filter(key => activeKeys[key]),
      files: auditItems,
      disclaimer: 'Internal use only. Contains original filenames, processing results and counts; detected values are not included. Filenames may contain personal data. Review exports before sharing.'
    };
    const auditBlob = new Blob([JSON.stringify(auditLog, null, 2)], { type: 'application/json' });
    $('batch-audit-btn').onclick = () => batchDownload(auditBlob, 'NullifyCV_INTERNAL_batch_audit.json');
    $('batch-redacted-count').textContent = String(results.length);
    $('batch-review-count').textContent = String(review);
    $('batch-failed-count').textContent = String(errors);
    const zipStatus = $('batch-zip-status');
    zipStatus.textContent = results.length ? 'Preparing ZIP…' : 'No documents available for export.';
    resultsPanel.hidden = false;

    if (results.length) {
      try {
        if (typeof JSZip === 'undefined') throw new Error('ZIP library unavailable');
        const zip = new JSZip();
        for (const result of results) zip.file(result.name, result.bytes);
        const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
        const dlBtn = $('batch-dl-btn');
        dlBtn.onclick = () => {
          batchDownload(blob, 'NullifyCV_Batch_' + now.toISOString().slice(0, 10) + '_' + batchId + '.zip');
          try {
            if (typeof window.va === 'function') window.va('event', { name: 'batch_customer_zip_download_clicked' });
          } catch { /* Analytics must not interfere with the export. */ }
        };
        zipReady = true;
        dlBtn.hidden = false;
        zipStatus.textContent = '';
      } catch {
        zipStatus.textContent = 'Could not create the ZIP. You can still download the internal audit.';
      }
    }
    if (window.ncvRegister) {
      try { window.ncvRegister.bind(auditLog, zipReady, batchDownload); }
      catch { /* The customer ZIP and JSON audit remain independent. */ }
    }
  } catch {
    batchShowError('Could not finish the batch export. Please try again.');
  } finally {
    if (started) runBtn.textContent = 'Run batch again';
    runBtn.disabled = !batchQueue.length;
    if (imageChoice) { imageChoice.disabled=false; imageChoice.checked=false; }
    batchRunning = false;
    if (!resultsPanel.hidden && (document.activeElement === document.body || document.activeElement === runBtn)) {
      $('batch-results-title').focus();
    }
  }
}

/* ── Drag and drop for batch zone ── */
function batchDov(e) { e.preventDefault(); document.getElementById('batch-drop').classList.add('over'); }
function batchDdr(e) {
  e.preventDefault();
  document.getElementById('batch-drop').classList.remove('over');
  if (e.dataTransfer.files.length > 0) batchAddFiles(Array.from(e.dataTransfer.files));
}
function batchFsel(e) {
  if (e.target.files.length > 0) batchAddFiles(Array.from(e.target.files));
}
