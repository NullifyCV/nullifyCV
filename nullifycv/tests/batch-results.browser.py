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

from playwright.sync_api import expect, sync_playwright


def word_fixture(name, text):
    buffer = BytesIO()
    with ZipFile(buffer, 'w') as archive:
        archive.writestr('[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>')
        archive.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>' + text + '</w:t></w:r></w:p></w:body></w:document>')
    return {'name': name, 'mimeType': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'buffer': buffer.getvalue()}


def check_batch(page, files, counts, zip_names):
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
    expect(audit_card.get_by_text('Contains original filenames.', exact=False)).to_be_visible()
    with page.expect_download() as downloaded:
        audit_card.get_by_role('button', name='Download batch audit (.json)').click()
    audit_file = downloaded.value
    assert audit_file.suggested_filename == 'NullifyCV_INTERNAL_batch_audit.json'
    audit = json.loads(audit_file.path().read_bytes())
    assert [audit[key] for key in ('redacted', 'review_required', 'errors')] == counts
    assert [item['file'] for item in audit['files']] == [item['name'] for item in files]
    expect(page.locator('#batch-audit-btn')).to_be_visible()

    zip_button = panel.get_by_role('region', name='Customer export').locator('#batch-dl-btn')
    if zip_names:
        with page.expect_download() as downloaded:
            zip_button.click()
        with ZipFile(downloaded.value.path()) as archive:
            assert archive.namelist() == zip_names
            output = archive.read(zip_names[0])
            assert b'example.test' not in output and b'Fictional-Person' not in output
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
                page.wait_for_function('window.mammoth && window.pdfjsLib && window.JSZip')
                # Stub only the entitlement provider in the private loopback test.
                page.evaluate("""() => {
                  if (location.hostname !== '127.0.0.1') throw Error('Loopback test only');
                  window.ncvValidate = async () => { activeLicence = {tier:'pro'}; return true; };
                  activeLicence = {tier:'pro'}; initBatchUI();
                  for (const card of document.querySelectorAll('.tcard')) card.classList.toggle('on', card.dataset.key === 'contact');
                }""")
                check_batch(page, fixtures, [1, 1, 1], ['CV-001-redacted.txt'])
                check_batch(page, [fixtures[1]], [0, 1, 0], [])
                check_batch(page, [fixtures[2]], [0, 0, 1], [])
                page.close()
                print(f'PASS chromium {width}px: mixed, review-only and failed-only; downloads and reset')
            browser.close()
        server.shutdown()


if __name__ == '__main__':
    main()
