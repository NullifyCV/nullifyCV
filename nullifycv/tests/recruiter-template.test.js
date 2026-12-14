const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fixture(va, deny = false) {
  const read = file => fs.readFileSync(path.join(__dirname, '../blog', file), 'utf8');
  const html = read('candidate-submission-template.html');
  const buttons = [], links = [];
  for (const [tag, type, name] of html.matchAll(/<(button|a) [^>]*data-template-event="([^"]+)"[^>]*>/g)) {
    const status = {};
    const item = {
      dataset: { templateEvent: name, copy: tag.match(/data-copy="([^"]+)"/)?.[1] },
      status, closest: () => ({ querySelector: () => status }),
      addEventListener(event, callback) { this[event] = callback; }
    };
    (type === 'button' ? buttons : links).push(item);
  }
  const window = { va, getSelection: () => null };
  const document = {
    querySelectorAll: selector => selector.startsWith('a[') ? links : buttons,
    getElementById: id => html.includes('id="' + id + '"') ? { textContent: 'synthetic example' } : null
  };
  const navigator = { clipboard: { async writeText() { if (deny) throw Error('denied'); } } };
  vm.runInNewContext(read('candidate-submission-copy.js'), { document, navigator, window });
  return { buttons, links, window };
}

test('recruiter templates report only the seven named actions, without copied text', async () => {
  const events = [];
  const { buttons, links } = fixture((action, data) => events.push([action, JSON.parse(JSON.stringify(data))]));
  assert.equal(events.length, 0);
  assert.equal(buttons.length, 3);
  assert.equal(links.length, 5);
  for (const element of [...buttons, ...links]) await element.click();
  const names = ['single_copy', 'shortlist_copy', 'profile_copy', 'tool_click', 'txt_download', 'tool_click', 'pdf_download', 'agency_click'];
  assert.deepEqual(events, names.map(key => ['event', { name: 'template_' + key }]));
});

test('clipboard refusal is not counted and unavailable analytics never blocks actions', async () => {
  const denied = fixture(undefined, true);
  await denied.buttons[0].click();
  assert.match(denied.buttons[0].status.textContent, /Clipboard unavailable/);
  assert.equal(denied.window.vaq, undefined);
  denied.links[0].click();
  assert.equal(denied.window.vaq[0][1].name, 'template_tool_click');
  const broken = fixture(() => { throw Error('offline'); });
  await broken.buttons[0].click();
  assert.match(broken.buttons[0].status.textContent, /^Copied/);
  for (const link of broken.links) assert.doesNotThrow(() => link.click());
});
