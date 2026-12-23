import type { MealType } from '@/types/database';

export const MEAL_TYPES: { value: MealType; label: string; heading: string }[] = [
  { value: 'breakfast', label: 'Breakfast', heading: 'Breakfast' },
  { value: 'lunch', label: 'Lunch', heading: 'Lunch' },
  { value: 'dinner', label: 'Dinner', heading: 'Dinner' },
  { value: 'snack', label: 'Snack', heading: 'Snacks' },
];

/** The meal someone is most likely logging at this hour. */
export function mealTypeForHour(hour: number): MealType {
  if (hour < 11) return 'breakfast';
  if (hour < 16) return 'lunch';
  if (hour >= 17 && hour < 22) return 'dinner';
  return 'snack';
}
