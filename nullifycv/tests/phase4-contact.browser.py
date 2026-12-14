"""Local acceptance test; real browser, synthetic documents, no network interception."""
import base64
import json
import runpy
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import unquote_plus
from zipfile import ZipFile
from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parent
helpers = runpy.run_path(str(HERE / 'batch-results.browser.py'))
word, pdf = helpers['word_fixture'], helpers['pdf_fixture']
OUT = HERE.parent.parent / 'phase4-acceptance-output'
OUT.mkdir(exist_ok=True)


def batch(page, files, counts, tag):
    panel = page.get_by_role('region', name='Batch processing complete', include_hidden=True)
    page.locator('#batch-fi').set_input_files(files)
    page.locator('#batch-run-btn').click()
    expect(panel).to_be_visible(timeout=90000)
    for kind, count in zip(('redacted','review','failed'), counts):
        expect(page.locator(f'#batch-{kind}-count')).to_have_text(str(count))
    with page.expect_download() as dl:
        page.locator('#batch-audit-btn').click()
    audit = json.loads(dl.value.path().read_bytes())
    (OUT / (tag+'-audit.json')).write_text(json.dumps(audit, indent=2), encoding='utf-8')
    result = {}
    if counts[0]:
        with page.expect_download() as dl:
            page.locator('#batch-dl-btn').click()
        with ZipFile(dl.value.path()) as z:
            assert len(z.namelist()) == counts[0]
            for name in z.namelist():
                assert name.startswith('CV-') and name.endswith(('.txt','.pdf')), name
                result[name] = z.read(name)
                (OUT / (tag+'-'+name)).write_bytes(result[name])
    else:
        expect(page.locator('#batch-dl-btn')).to_be_hidden()
    page.get_by_role('button', name='Clear all').click()
    return result, audit


def main():
    markers = ['élise@privacyprobe.example','+353 85 000 0000','+1 415 555 0132 ext. 42','privacyprobe@sample.example','privacyprobe@sam','ple.example','0612345678']
    requests = []
    with ThreadingHTTPServer(('127.0.0.1',0),partial(SimpleHTTPRequestHandler,directory=HERE.parent)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}'
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            page = browser.new_page(viewport={'width':1280,'height':850})
            page.goto(base+'/',wait_until='networkidle')
            page.wait_for_function('window.mammoth && window.pdfjsLib && window.PDFLib && window.JSZip && window.libphonenumber',timeout=60000)
            page.evaluate("""() => { if(location.hostname !== '127.0.0.1') throw Error('Loopback only'); window.ncvValidate=async()=>{activeLicence={tier:'pro'};return true}; activeLicence={tier:'pro'};initBatchUI();for(const c of document.querySelectorAll('.tcard')) c.classList.toggle('on',['contact','urls'].includes(c.dataset.key)); }""")
            page.context.on('request',lambda r: requests.append({'method':r.method,'url':r.url,'body':r.post_data or ''}))
            sockets=[]
            page.on('websocket',lambda ws: (sockets.append(ws.url),ws.on('framesent',lambda payload: sockets.append(str(payload)))))
            doc=word('Synthetic-contact.docx',['Skills: Python','Email: '+markers[0],'Phone: '+markers[1],'Phone: '+markers[2],'Email: '+markers[0],'Personnel number: '+markers[6]])
            output,audit=batch(page,[doc],[1,0,0],'docx')
            text=next(iter(output.values())).decode('utf-8')
            for marker in markers[:3]+['élise','privacyprobe.example','ext. 42']:
                assert marker not in text, ('DOCX residual',marker)
            assert markers[6] in text and 'Python' in text
            print('PASS DOCX: Unicode, international phone, extension, repeated email, identifier preserved')
            fixture=pdf('Synthetic-contact.pdf',[(740,markers[3]),(710,markers[1]),(680,markers[2]),(650,markers[3]),(620,'privacyprobe@sam'),(603,'ple.example'),(560,'Skills: Python')])
            output,audit=batch(page,[fixture],[1,0,0],'pdf')
            data=next(iter(output.values()))
            result=page.evaluate("""async b64=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const d=await pdfjsLib.getDocument({data:bytes,isEvalSupported:false}).promise;const p=await d.getPage(1);const t=await p.getTextContent();const v=p.getViewport({scale:2});const c=document.createElement('canvas');c.width=v.width;c.height=v.height;const ctx=c.getContext('2d');await p.render({canvasContext:ctx,viewport:v}).promise;return {text:t.items.map(i=>i.str).join(' '),png:c.toDataURL('image/png').split(',')[1]};}""",base64.b64encode(data).decode())
            assert not result['text'].strip(), 'Unexpected PDF text layer'
            (OUT/'pdf-render.png').write_bytes(base64.b64decode(result['png']))
            print('PASS PDF: exported and flattened; inspect pdf-render.png for visual coverage')
            distant=pdf('Synthetic-distant.pdf',[(740,'privacyprobe@sam'),(640,'ple.example')])
            _,audit=batch(page,[distant],[0,1,0],'distant')
            assert audit['known_unresolved_target_count'] >= 1
            print('PASS distant fragments: review required, no ZIP')
            page.evaluate('globalThis.libphonenumber = undefined')
            batch(page,[doc],[0,0,1],'missing-library')
            print('PASS missing library: failed, no ZIP')
            page.wait_for_timeout(1500)
            (OUT/'network.json').write_text(json.dumps({'requests':requests,'websockets':sockets},indent=2),encoding='utf-8')
            for r in requests:
                combined=unquote_plus(r['url']+' '+r['body'])
                assert not any(m in combined for m in markers), ('PII in request',r['url'])
                assert r['method'] in ('GET','HEAD') and not r['body'], ('Unexpected request during processing',r['method'],r['url'])
            assert not sockets, 'WebSocket activity during processing'
            print('PASS observed network: no request bodies or fixture markers; see network.json')
            browser.close()
    print('Output:',OUT)

if __name__=='__main__':
    main()
