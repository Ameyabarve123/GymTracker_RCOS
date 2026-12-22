import type { Meal } from '../types/database';

/**
 * Pure helpers that work out what the screen should show after a meal changes, so the app can
 * update immediately instead of downloading the whole day again.
 */

export type MacroTotals = {
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
};

export type DailyLogData = {
  dateKey: string;
  /** Row id of the day's log, or null until the first meal of the day is saved. */
  logId: string | null;
  meals: Meal[];
  totals: MacroTotals;
};

export type MealPatch = Partial<
  Pick<Meal, 'meal_type' | 'name' | 'calories' | 'protein' | 'carbs' | 'fats' | 'photo_url'>
>;

const RECENT_LIMIT = 10;

export function sumMacros(meals: readonly Meal[]): MacroTotals {
  const totals: MacroTotals = { calories: 0, protein: 0, carbs: 0, fats: 0 };
  for (const meal of meals) {
    totals.calories += meal.calories;
    totals.protein += meal.protein;
    totals.carbs += meal.carbs;
    totals.fats += meal.fats;
  }
  return totals;
}

export function dailyLogData(dateKey: string, logId: string | null, meals: Meal[]): DailyLogData {
  const ordered = [...meals].sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  return { dateKey, logId, meals: ordered, totals: sumMacros(ordered) };
}

export function withMealAdded(day: DailyLogData, meal: Meal): DailyLogData {
  const meals: Meal[] = [];
  for (const existing of day.meals) {
    if (existing.id !== meal.id) meals.push(existing);
  }
  meals.push(meal);
  return dailyLogData(day.dateKey, meal.daily_log_id, meals);
}

export function withMealPatched(day: DailyLogData, id: string, patch: MealPatch): DailyLogData {
  const meals: Meal[] = [];
  for (const meal of day.meals) {
    if (meal.id === id) meals.push({ ...meal, ...patch });
    else meals.push(meal);
  }
  return dailyLogData(day.dateKey, day.logId, meals);
}

export function withMealRemoved(day: DailyLogData, id: string): DailyLogData {
  const meals: Meal[] = [];
  for (const meal of day.meals) {
    if (meal.id !== id) meals.push(meal);
  }
  return dailyLogData(day.dateKey, day.logId, meals);
}

/** Newest first, one entry per name (ignoring case), capped for the quick-add list. */
export function uniqueRecentMeals(meals: readonly Meal[]): Meal[] {
  const seen = new Set<string>();
  const unique: Meal[] = [];
  for (const meal of meals) {
    const key = meal.name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(meal);
    if (unique.length >= RECENT_LIMIT) break;
  }
  return unique;
}
