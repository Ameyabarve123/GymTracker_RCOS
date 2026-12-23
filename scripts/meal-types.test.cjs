const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mealTypeForTime } = require('../src/lib/meal-types.ts');

test('a new meal goes to the section for the time of day', () => {
  const cases = [
    [0, 0, 'snack'], [5, 59, 'snack'],
    [6, 0, 'breakfast'], [10, 59, 'breakfast'],
    [11, 0, 'lunch'], [15, 0, 'lunch'],
    [15, 1, 'snack'], [17, 59, 'snack'],
    [18, 0, 'dinner'], [21, 0, 'dinner'],
    [21, 1, 'snack'], [23, 59, 'snack'],
  ];
  for (const [hour, minute, expected] of cases) {
    assert.equal(mealTypeForTime(new Date(2026, 11, 22, hour, minute)), expected, `${hour}:${minute}`);
  }
});
