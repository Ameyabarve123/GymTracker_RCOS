const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dailyLogData, isReplaced, uniqueRecentMeals, positionBetween, savedCopiesOf, withMealAdded, withMealPatched, withMealRemoved } = require('../src/lib/nutrition-cache.ts');

const meal = (id, calories, hour, extra = {}) => ({
  id, daily_log_id: 'log', user_id: 'user', name: id, meal_type: 'lunch', calories, protein: 10, carbs: 20, fats: 5,
  photo_url: null, logged_at: `2026-12-22T${hour}:00:00Z`, ...extra,
});

test('the first meal of the day remembers the log id and updates totals', () => {
  const empty = dailyLogData('2026-12-22', null, []);
  const day = withMealAdded(empty, meal('eggs', 300, '08'));
  assert.equal(day.logId, 'log');
  assert.deepEqual(day.totals, { calories: 300, protein: 10, carbs: 20, fats: 5 });
  assert.equal(empty.meals.length, 0);
});

test('added meals stay in logged order and are never counted twice', () => {
  let day = dailyLogData('2026-12-22', 'log', [meal('dinner', 700, '19')]);
  day = withMealAdded(day, meal('eggs', 300, '08'));
  day = withMealAdded(day, meal('eggs', 300, '08'));
  assert.deepEqual(day.meals.map((item) => item.id), ['eggs', 'dinner']);
  assert.equal(day.totals.calories, 1000);
});

test('editing and removing recalculate totals without changing the old value', () => {
  const day = dailyLogData('2026-12-22', 'log', [meal('eggs', 300, '08'), meal('dinner', 700, '19')]);
  const edited = withMealPatched(day, 'eggs', { calories: 350, meal_type: 'breakfast' });
  assert.equal(edited.totals.calories, 1050);
  assert.equal(edited.meals[0].meal_type, 'breakfast');
  const removed = withMealRemoved(day, 'dinner');
  assert.equal(removed.totals.calories, 300);
  assert.equal(removed.logId, 'log');
  assert.equal(day.totals.calories, 1000);
});

test('recent meals keep the newest of each name and at most ten', () => {
  const meals = [meal('a', 1, '10', { name: 'Eggs' }), meal('b', 2, '09', { name: 'eggs' })];
  for (let i = 0; i < 20; i++) meals.push(meal(`m${i}`, 1, '08'));
  const recent = uniqueRecentMeals(meals);
  assert.equal(recent.length, 10);
  assert.equal(recent[0].id, 'a');
  assert.equal(recent[1].id, 'm0');
});

test('amounts multiply the totals, and older meals without one count as 1', () => {
  const day = dailyLogData('2026-12-22', 'log', [meal('pizza', 270, '12', { quantity: 2 }), meal('eggs', 300, '08')]);
  assert.deepEqual(day.totals, { calories: 840, protein: 30, carbs: 60, fats: 15 });
  assert.equal(withMealPatched(day, 'pizza', { quantity: 3 }).totals.calories, 1110);
});

test('a dragged meal lands between its new neighbours, or at either end', () => {
  const day = dailyLogData('2026-12-22', 'log', [meal('a', 1, '08'), meal('b', 1, '09'), meal('c', 1, '10')]);
  const ids = (value) => value.meals.map((item) => item.id).join('');
  const [a, b, c] = day.meals;
  assert.equal(ids(withMealPatched(day, 'c', { position: positionBetween(a, b) })), 'acb');
  assert.equal(ids(withMealPatched(day, 'c', { position: positionBetween(undefined, a) })), 'cab');
  assert.equal(ids(withMealPatched(day, 'a', { position: positionBetween(c, undefined) })), 'bca');
  assert.equal(positionBetween(undefined, undefined), null);
});

test('foods added together can still be dragged between each other', () => {
  const at = (id, ms) => meal(id, 1, '08', { logged_at: `2026-12-22T08:00:00.00${ms}Z` });
  let day = dailyLogData('2026-12-22', 'log', [at('a', 0), at('b', 1), at('c', 2)]);
  day = withMealPatched(day, 'c', { position: positionBetween(day.meals[0], day.meals[1]) });
  assert.equal(day.meals.map((item) => item.id).join(''), 'acb');
});

test('an edit is skipped only when a newer one sets the same things', () => {
  const amount = (id, quantity) => ({ id, patch: { quantity } });
  const [first, second, other] = [amount('eggs', 2), amount('eggs', 3), amount('toast', 2)];
  const move = { id: 'eggs', patch: { meal_type: 'lunch', position: 5 } };
  assert.equal(isReplaced(first, [first, other, second]), true);
  assert.equal(isReplaced(second, [first, other, second]), false);
  assert.equal(isReplaced(other, [first, other, second]), false);
  assert.equal(isReplaced(first, [first, move]), false);
  assert.equal(isReplaced(move, [move, second]), false);
  assert.equal(isReplaced(first, [first, 'eggs', second]), false);
  assert.equal(isReplaced(first, [first, meal('eggs', 300, '08'), second]), false);
});

test('a logged meal matches saved meals with the same name and numbers only', () => {
  const oreos = meal('2 Oreos', 140, '12');
  const saved = [
    meal('same', 140, '01', { name: ' 2 oreos ' }),
    meal('other-calories', 210, '01', { name: '2 oreos' }),
    meal('other-carbs', 140, '01', { name: '2 oreos', carbs: 21 }),
    meal('other-name', 140, '01', { name: '3 oreos' }),
  ];
  assert.deepEqual(savedCopiesOf(oreos, saved).map((item) => item.id), ['same']);
  assert.deepEqual(savedCopiesOf(oreos, []), []);
});
