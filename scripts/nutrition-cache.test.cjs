const assert = require('node:assert/strict');
const { test } = require('node:test');
const { dailyLogData, uniqueRecentMeals, withMealAdded, withMealPatched, withMealRemoved } = require('../src/lib/nutrition-cache.ts');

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
