'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const start = source.indexOf('function findPIIPositions(');
const end = source.indexOf('\nasync function buildRedactedPDF', start);
const context = vm.createContext({});
vm.runInContext(source.slice(start, end), context);

test('a positional name also redacts repeated footers across pages', () => {
  const header = { str: 'CHRIS CORONEL', pageNum: 1, x: 60, y: 760, w: 180, h: 28 };
  const footer = { str: 'CHRIS CORONEL   •   DESKFIRST', pageNum: 1, x: 450, y: 40, w: 105, h: 9 };
  const nextFooter = { ...footer, pageNum: 2 };
  const experience = { str: 'Managed payroll for 450 employees', pageNum: 1, x: 60, y: 400, w: 230, h: 12 };
  const positions = context.findPIIPositions(
    [header, footer, nextFooter, experience],
    [{ type: 'NAME', value: 'CHRIS CORONEL', prelocated: [header] }]
  );
  assert.ok(positions.some(p => p.pageNum === 1 && p.y < 50));
  assert.ok(positions.some(p => p.pageNum === 2 && p.y < 50));
  assert.ok(positions.some(p => p.y > 700));
  assert.ok(!positions.some(p => p.y > 380 && p.y < 420));
});

test('other positional selections retain their precise location', () => {
  const item = { str: 'Example', pageNum: 1, x: 60, y: 700, w: 80, h: 12 };
  const positions = context.findPIIPositions(
    [item, { ...item, pageNum: 2 }],
    [{ type: 'OTHER', value: 'Example', prelocated: [item] }]
  );
  assert.equal(positions.length, 1);
  assert.equal(positions[0].pageNum, 1);
});
