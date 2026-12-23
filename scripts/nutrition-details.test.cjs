const assert = require('node:assert/strict');
const { test } = require('node:test');
const { detailsToText, hasDetails, parseDetails, textToDetails } = require('../src/lib/nutrition-details.ts');

test('details survive the trip through the form, and empty is not zero', () => {
  const details = { serving_size: '1 cup', fiber: 4, trans_fat: 0, saturated_fat: 2.5 };
  assert.deepEqual(textToDetails(detailsToText(details)), details);
  assert.deepEqual(textToDetails({ fiber: '', sodium: ' ', iron: 'abc', sugar: '-3', calcium: '2,5' }), { calcium: 2.5 });
  assert.equal(hasDetails({}), false);
  assert.equal(hasDetails({ trans_fat: 0 }), true);
});

test('unreadable details are ignored', () => {
  assert.deepEqual(parseDetails(undefined), {});
  assert.deepEqual(parseDetails('not json'), {});
  assert.deepEqual(parseDetails('[1]'), {});
  assert.deepEqual(parseDetails('{"fiber":3}'), { fiber: 3 });
});
