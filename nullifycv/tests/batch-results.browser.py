"""Loopback-only Chromium regression: python tests/batch-results.browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
import os
from pathlib import Path
from threading import Thread
from urllib.parse import urlparse
from zipfile import ZipFile
from xml.sax.saxutils import escape

from playwright.sync_api import expect, sync_playwright


def word_fixture(name, text):
    buffer = BytesIO()
    paragraphs = text if isinstance(text, list) else [text]
    body = ''.join(f'<w:p><w:r><w:t>{escape(paragraph)}</w:t></w:r></w:p>' for paragraph in paragraphs)
    with ZipFile(buffer, 'w') as archive:
        archive.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        archive.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '</w:body></w:document>')
    return {'name': name, 'mimeType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'buffer': buffer.getvalue()}


def pdf_fixture(name, lines):
    """Minimal real PDF with independently positioned synthetic text lines."""
    draw = '\n'.join(f'BT /F1 12 Tf 72 {y} Td ({text}) Tj ET' for y, text in lines).encode('ascii')
    objects = [
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
        b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
        f'<< /Length {len(draw)} >>\nstream\n'.encode() + draw + b'\nendstream',
    ]
    content = bytearray(b'%PDF-1.4\n')
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(content))
        content.extend(f'{i} 0 obj\n'.encode() + obj + b'\nendobj\n')
    start = len(content)
    content.extend(b'xref\n0 6\n0000000000 65535 f \n')
    content.extend(''.join(f'{offset:010d} 00000 n \n' for offset in offsets).encode())
    content.extend(f'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{start}\n%%EOF\n'.encode())
    return {'name': name, 'mimeType': 'application/pdf', 'buffer': bytes(content)}


def phase3_fixtures():
    label, date = 'Date of birth:', '01/02/1900'
    return [
        pdf_fixture('Synthetic-All-Positioned.pdf', [(740, 'coverage@example.test')]),
        pdf_fixture('Synthetic-Partial.pdf', [(760, 'part@example.test'), (740, label), (640, date)]),
        pdf_fixture('Synthetic-None-Positioned.pdf', [(740, label), (640, date)]),
        pdf_fixture('Synthetic-Multiline-Positioned.pdf', [(740, label), (723, date)]),
        pdf_fixture('Synthetic-Repeated-Partial.pdf', [(760, f'{label} {date}'), (740, label), (640, date)]),
        pdf_fixture('Synthetic-Overlap-Covered.pdf', [(740, 'https://duplicate@example.test')]),
    ]


def check_batch(page, files, counts, zip_names, unresolved=None, reason="pdf_target_not_covered"):
    panel = page.get_by_role('region', name='Batch processing complete', include_hidden=True)
    file_input = page.locator('#batch-fi')
    run = page.locator('#batch-run-btn')
    expect(panel).to_be_hidden()
    file_input.set_input_files(files)
    run.click()
    expect(panel).to_be_visible()
    expect(run).to_be_enabled()
    for kind, count in zip(('redacted', 'review', 'failed'), counts):
        expect(page.locator(f'#batch-{kind}-count')).to_have_text(str(count))

    audit_card = panel.get_by_role('region', name='Internal batch audit')
    expect(audit_card.get_by_text('Contains original filenames', exact=False)).to_be_visible()
    with page.expect_download() as downloaded:
        audit_card.get_by_role('button', name='Download batch audit (.json)').click()
    audit_file = downloaded.value
    assert audit_file.suggested_filename == 'NullifyCV_INTERNAL_batch_audit.json'
    audit_bytes = audit_file.path().read_bytes()
    audit = json.loads(audit_bytes)
    if unresolved is not None:
        assert [item['unresolved_target_count'] for item in audit['files']] == unresolved, audit
        assert audit['known_unresolved_target_count'] == sum(unresolved)
        for item, count in zip(audit['files'], unresolved):
            assert item['review_reason_codes'] == ([reason] if count else [])
        for value in (b'01/02/1900', b'Date of birth:', b'example.test', b'position_finder'):
            assert value not in audit_bytes
    assert [audit[key] for key in ('redacted', 'review_required', 'errors')] == counts
    assert [item['file'] for item in audit['files']] == [item['name'] for item in files]
    expect(page.locator('#batch-audit-btn')).to_be_visible()

    zip_button = panel.get_by_role('region', name='Customer export').locator('#batch-dl-btn')
    if zip_names:
        with page.expect_download() as downloaded:
            zip_button.click()
        with ZipFile(downloaded.value.path()) as archive:
            assert archive.namelist() == zip_names
            for name in zip_names:
                output = archive.read(name)
                assert b'example.test' not in output and b'Fictional-Person' not in output
                if name.endswith('.pdf'):
                    assert output.startswith(b'%PDF')
    else:
        expect(zip_button).to_be_hidden()
        expect(page.locator('#batch-zip-status')).to_have_text('No documents available for export.')
    page.get_by_role('button', name='Clear all').click()
    expect(panel).to_be_hidden()


def main():
    directory = Path(__file__).resolve().parents[1]
    fixtures = [
        word_fixture('Fictional-Person.docx', 'Skills and alex@example.test'),
        word_fixture('Fictional-Review.docx', 'Skills and recruiting'),
        {'name': 'Fictional-Failure.pdf', 'mimeType': 'application/pdf', 'buffer': b'Not a PDF'},
    ]
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(SimpleHTTPRequestHandler, directory=directory)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        base = f'http://127.0.0.1:{server.server_port}'
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv('NCV_TEST_CHROMIUM'))
            for width in (390, 1280):
                page = browser.new_page(viewport={'width': width, 'height': 850})

                def route(request):
                    url = request.request.url
                    if url.startswith(base + '/'):
                        return request.continue_()
                    name = Path(urlparse(url).path).name
                    if name in ('jszip.min.js', 'mammoth.browser.min.js', 'pdf-lib.min.js'):
                        vendor = os.getenv('NCV_TEST_VENDOR_DIR')
                        if vendor:
                            return request.fulfill(path=Path(vendor) / name, content_type='application/javascript')
                        return request.continue_()
                    request.abort()

                page.route('**/*', route)
                page.goto(base + '/', wait_until='networkidle')
                page.wait_for_function('window.mammoth && window.pdfjsLib && window.PDFLib && window.JSZip')
                # Stub only the entitlement provider in the private loopback test.
                page.evaluate("""() => {
                  if (location.hostname !== '127.0.0.1') throw Error('Loopback test only');
                  window.ncvValidate = async () => { activeLicence = {tier:'pro'}; return true; };
                  activeLicence = {tier:'pro'}; initBatchUI();
                  for (const card of document.querySelectorAll('.tcard')) card.classList.toggle('on', ['contact', 'urls'].includes(card.dataset.key));
                }""")
                check_batch(page, fixtures, [1, 1, 1], ['CV-001-redacted.txt'])
                check_batch(page, [fixtures[1]], [0, 1, 0], [])
                check_batch(page, [fixtures[2]], [0, 0, 1], [])
                phase3 = phase3_fixtures()
                check_batch(page, phase3, [3, 3, 0],
                            ['CV-001-redacted.pdf', 'CV-004-redacted.pdf', 'CV-006-redacted.pdf'], [0, 1, 1, 0, 1, 0])
                check_batch(page, [phase3[1], phase3[2]], [0, 2, 0], [], [1, 1])
                partial_word = word_fixture('Synthetic-DOCX-Partial.docx',
                                            ['word@example.test', 'Date of birth:', '01/02/1900'])
                check_batch(page, [partial_word], [0, 1, 0], [], [1], 'text_target_not_covered')
                page.locator('#fi').set_input_files(phase3[0])
                with page.expect_download() as downloaded:
                    page.locator('#pbtn').click()
                single = downloaded.value
                assert single.suggested_filename == 'Synthetic-All-Positioned_NULLIFIED.pdf'
                assert single.path().read_bytes().startswith(b'%PDF')
                page.close()
                print(f'PASS Chromium {width}px: batch UI, PDF coverage and unchanged single-PDF download')
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
