import type { MealType } from '@/types/database';

export const MEAL_TYPES: { value: MealType; label: string; heading: string }[] = [
  { value: 'breakfast', label: 'Breakfast', heading: 'Breakfast' },
  { value: 'lunch', label: 'Lunch', heading: 'Lunch' },
  { value: 'dinner', label: 'Dinner', heading: 'Dinner' },
  { value: 'snack', label: 'Snack', heading: 'Snacks' },
];

/**
 * The meal a new entry goes to, by the time on the phone:
 * 6:00 to 10:59 AM breakfast, 11:00 AM to 3:00 PM lunch, 6:00 to 9:00 PM dinner, anything else a snack.
 */
export function mealTypeForTime(date: Date): MealType {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 6 * 60 && minutes < 11 * 60) return 'breakfast';
  if (minutes >= 11 * 60 && minutes <= 15 * 60) return 'lunch';
  if (minutes >= 18 * 60 && minutes <= 21 * 60) return 'dinner';
  return 'snack';
}
