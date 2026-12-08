const test = require('node:test'); const assert = require('node:assert/strict'); const {estimateROI} = require('../roi-calculator.js');
test('ROI includes annual licence',()=>assert.deepEqual(estimateROI(100,5,1,35),{hours:80,manualCost:3500,batchCost:799,net:2701}));
test('ROI preserves negative savings',()=>assert.equal(estimateROI(100,1,5,35).net,-2899));
test('zero volume still costs licence',()=>assert.equal(estimateROI(0,5,1,35).net,-99));
