const test = require('node:test'); const assert = require('node:assert/strict'); const {estimateROI} = require('../roi-calculator.js');
test('ROI includes annual licence',()=>assert.deepEqual(estimateROI(100,5,1,35),{hours:80,manualCost:3500,batchCost:749,net:2751}));
test('ROI preserves negative savings',()=>assert.equal(estimateROI(100,1,5,35).net,-2849));
test('zero volume still costs licence',()=>assert.equal(estimateROI(0,5,1,35).net,-49));
