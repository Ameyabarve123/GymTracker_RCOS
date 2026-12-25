import type { Meal, SavedMeal } from '../types/database';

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
  Pick<Meal, 'meal_type' | 'name' | 'calories' | 'protein' | 'carbs' | 'fats' | 'photo_url' | 'quantity' | 'position' | 'details'>
>;

export type MealChange = { id: string; patch: MealPatch };

/** A waiting request: an edit, an undo (the whole meal) or a delete (the meal's id). */
export type QueuedChange = MealChange | Meal | string;

/**
 * True when a newer edit of the same meal is already waiting and sets everything this one does,
 * so sending this one would change nothing in the end.
 */
export function isReplaced(change: MealChange, waiting: readonly QueuedChange[]): boolean {
  const start = waiting.indexOf(change);
  if (start === -1) return false;
  for (const later of waiting.slice(start + 1)) {
    // After a delete or an undo, keep every step.
    if (typeof later === 'string' || !('patch' in later)) return false;
    if (later.id === change.id && Object.keys(change.patch).every((key) => key in later.patch)) return true;
  }
  return false;
}

const RECENT_LIMIT = 10;

/** How many of the food were eaten. Meals saved before amounts existed count as 1. */
export function quantityOf(meal: Pick<Meal, 'quantity'>): number {
  return meal.quantity ?? 1;
}

type FoodValues = Pick<Meal, 'name' | 'calories' | 'protein' | 'carbs' | 'fats'>;

/** The saved meals that are the same food as a logged one: same name, calories and macros. */
export function savedCopiesOf(meal: FoodValues, savedMeals: readonly SavedMeal[]): SavedMeal[] {
  const name = meal.name.trim().toLowerCase();
  return savedMeals.filter(
    (saved) =>
      saved.calories === meal.calories &&
      saved.protein === meal.protein &&
      saved.carbs === meal.carbs &&
      saved.fats === meal.fats &&
      saved.name.trim().toLowerCase() === name,
  );
}

/** Where a meal sits in the day: where it was dragged to, else when it was logged (in seconds). */
export function sortKey(meal: Pick<Meal, 'position' | 'logged_at'>): number {
  return meal.position ?? Date.parse(meal.logged_at) / 1000;
}

/** A place between two meals, or before/after one. Returns null in an empty section. */
export function positionBetween(before: Meal | undefined, after: Meal | undefined): number | null {
  if (before && after) return (sortKey(before) + sortKey(after)) / 2;
  if (before) return sortKey(before) + 60;
  if (after) return sortKey(after) - 60;
  return null;
}

export function sumMacros(meals: readonly Meal[]): MacroTotals {
  const totals: MacroTotals = { calories: 0, protein: 0, carbs: 0, fats: 0 };
  for (const meal of meals) {
    const quantity = quantityOf(meal);
    totals.calories += meal.calories * quantity;
    totals.protein += meal.protein * quantity;
    totals.carbs += meal.carbs * quantity;
    totals.fats += meal.fats * quantity;
  }
  return totals;
}

export function dailyLogData(dateKey: string, logId: string | null, meals: Meal[]): DailyLogData {
  const ordered = [...meals].sort((a, b) => sortKey(a) - sortKey(b) || a.id.localeCompare(b.id));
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
