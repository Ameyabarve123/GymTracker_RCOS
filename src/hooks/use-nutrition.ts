import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Alert } from 'react-native';

import { useAuth } from '@/lib/auth';
import {
  dailyLogData,
  isReplaced,
  uniqueRecentMeals,
  withMealAdded,
  withMealPatched,
  withMealRemoved,
  type DailyLogData,
  type MealChange,
  type QueuedChange,
} from '@/lib/nutrition-cache';
import { hasDetails, type NutritionDetails } from '@/lib/nutrition-details';
import { supabase } from '@/lib/supabase';
import type { Meal, MealType, Profile, SavedMeal } from '@/types/database';

export type { DailyLogData, MacroTotals } from '@/lib/nutrition-cache';

export type MealInput = {
  name: string;
  meal_type: MealType;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  photo_url?: string | null;
  /** How many were eaten; the numbers above are for one. */
  quantity?: number;
  details?: NutritionDetails;
  saveAsTemplate?: boolean;
};

/** Postgres and the Supabase API report a missing column with these codes. */
function needsMigration(error: { code?: string }) {
  return error.code === 'PGRST204' || error.code === '42703';
}

function saveError(error: { code?: string; message: string }): Error {
  if (needsMigration(error)) {
    return new Error('The database needs an update first. Run supabase/migrations/0007_food_details.sql in Supabase, then try again.');
  }
  return new Error(error.message);
}

function alertFailure(title: string, error: unknown) {
  Alert.alert(title, error instanceof Error ? error.message : 'Something went wrong.');
}

/** Changes to logged meals are sent one after another, so quick taps on plus cannot overtake each other. */
const MEAL_CHANGES = { id: 'meal-changes' };

/** What the waiting changes to logged meals will do, oldest first. */
function waitingChanges(qc: QueryClient): QueuedChange[] {
  const changes: QueuedChange[] = [];
  for (const mutation of qc.getMutationCache().getAll()) {
    if (mutation.options.scope?.id === MEAL_CHANGES.id && mutation.state.status === 'pending') {
      changes.push(mutation.state.variables as QueuedChange);
    }
  }
  return changes;
}

/** Finds or creates the day's log in one request, even if two meals are added at once. */
async function openDailyLog(userId: string, dateKey: string): Promise<string> {
  const { data, error } = await supabase
    .from('daily_logs')
    .upsert({ user_id: userId, log_date: dateKey }, { onConflict: 'user_id,log_date' })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export function useDailyLog(dateKey: string) {
  const { userId } = useAuth();

  return useQuery({
    queryKey: ['daily-log', userId, dateKey],
    enabled: !!userId,
    queryFn: async (): Promise<DailyLogData> => {
      const { data, error } = await supabase
        .from('daily_logs')
        .select('id, log_date, meals(*)')
        .eq('user_id', userId!)
        .eq('log_date', dateKey)
        .maybeSingle();
      if (error) throw error;
      return dailyLogData(dateKey, data?.id ?? null, (data?.meals as Meal[] | undefined) ?? []);
    },
  });
}

/** Work the user does not need to wait for once the meals themselves are saved. */
async function finishLogging(qc: QueryClient, userId: string, dateKey: string, inputs: MealInput[]) {
  const tasks: Promise<unknown>[] = [];

  for (const input of inputs) {
    if (!input.saveAsTemplate) continue;
    const saveTemplate = async () => {
      // Saved meals are not tied to a section; you pick breakfast/lunch/... when logging one.
      await supabase.from('saved_meals').insert({
        user_id: userId,
        name: input.name,
        calories: input.calories,
        protein: input.protein,
        carbs: input.carbs,
        fats: input.fats,
        photo_url: input.photo_url ?? null,
        ...(hasDetails(input.details) ? { details: input.details } : {}),
      });
      await qc.invalidateQueries({ queryKey: ['saved-meals', userId] });
    };
    tasks.push(saveTemplate());
  }

  // The streak only moves with the first activity of a day, so later meals can skip the request.
  const profile = qc.getQueryData<Profile | null>(['profile', userId]);
  if (profile?.last_active_date !== dateKey) {
    const updateStreak = async () => {
      await supabase.rpc('touch_streak', { p_date: dateKey });
      await qc.invalidateQueries({ queryKey: ['profile', userId] });
    };
    tasks.push(updateStreak());
  }

  await Promise.allSettled(tasks);
}

/** Logs one or more foods with a single request. */
export function useAddMeals(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    mutationFn: async (inputs: MealInput[]): Promise<Meal[]> => {
      // The day's log id is normally already loaded, which saves a round trip.
      const known = qc.getQueryData<DailyLogData>(dayKey)?.logId;
      const logId = known ?? (await openDailyLog(userId!, dateKey));

      // Only mention the newer columns when they are used, so plain meals also save on a database
      // that has not had migration 0007 yet. Every row of one request must have the same columns.
      let withQuantity = false;
      let withDetails = false;
      for (const input of inputs) {
        if ((input.quantity ?? 1) !== 1) withQuantity = true;
        if (hasDetails(input.details)) withDetails = true;
      }

      const now = Date.now();
      const rows = [];
      let index = 0;
      for (const input of inputs) {
        rows.push({
          daily_log_id: logId,
          user_id: userId!,
          name: input.name,
          meal_type: input.meal_type,
          calories: input.calories,
          protein: input.protein,
          carbs: input.carbs,
          fats: input.fats,
          photo_url: input.photo_url ?? null,
          // One millisecond apart keeps foods added together in the order they were picked.
          logged_at: new Date(now + index).toISOString(),
          ...(withQuantity ? { quantity: input.quantity ?? 1 } : {}),
          ...(withDetails ? { details: input.details ?? {} } : {}),
        });
        index++;
      }

      const { data, error } = await supabase.from('meals').insert(rows).select('*');
      if (error) throw saveError(error);
      return data;
    },
    onSuccess: async (meals, inputs) => {
      // Stop older reads so they cannot replace the meals that were just saved.
      await qc.cancelQueries({ queryKey: dayKey });
      let day = qc.getQueryData<DailyLogData>(dayKey);
      if (day) {
        for (const meal of meals) day = withMealAdded(day, meal);
        qc.setQueryData<DailyLogData>(dayKey, day);
      } else {
        void qc.invalidateQueries({ queryKey: dayKey });
      }

      const recentKey = ['recent-meals', userId];
      await qc.cancelQueries({ queryKey: recentKey });
      const recent = qc.getQueryData<Meal[]>(recentKey);
      if (recent) qc.setQueryData<Meal[]>(recentKey, uniqueRecentMeals([...meals, ...recent]));

      void finishLogging(qc, userId!, dateKey, inputs);
    },
  });
}

/**
 * Changes a logged meal in place: its amount, order, section or values. The screen updates
 * immediately; if the save fails, it goes back to the old values and says so.
 */
export function useUpdateMeal(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    scope: MEAL_CHANGES,
    mutationFn: async (change: MealChange) => {
      // Ten quick taps on plus send the first amount and the newest one, not all ten.
      if (isReplaced(change, waitingChanges(qc))) return;
      const { id, patch } = change;
      let { error } = await supabase.from('meals').update(patch).eq('id', id);
      // Moving a food to another meal must work without migration 0007 too. Only its place among
      // that meal's other foods needs the newer column.
      if (error && needsMigration(error) && patch.meal_type && patch.position !== undefined) {
        const { position, ...rest } = patch;
        ({ error } = await supabase.from('meals').update(rest).eq('id', id));
      }
      if (error) throw saveError(error);
    },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: dayKey });
      const previous = qc.getQueryData<DailyLogData>(dayKey);
      if (previous) qc.setQueryData<DailyLogData>(dayKey, withMealPatched(previous, id, patch));
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) qc.setQueryData(dayKey, context.previous);
      void qc.invalidateQueries({ queryKey: dayKey });
      alertFailure('Could not save the change', error);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recent-meals', userId] });
    },
  });
}

/** Removes a logged meal. It disappears immediately and comes back if the delete fails. */
export function useDeleteMeal(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    scope: MEAL_CHANGES,
    mutationFn: async (mealId: string) => {
      const { error } = await supabase.from('meals').delete().eq('id', mealId);
      if (error) throw saveError(error);
    },
    onMutate: async (mealId) => {
      await qc.cancelQueries({ queryKey: dayKey });
      const previous = qc.getQueryData<DailyLogData>(dayKey);
      if (previous) qc.setQueryData<DailyLogData>(dayKey, withMealRemoved(previous, mealId));
      return { previous };
    },
    onError: (error, _mealId, context) => {
      if (context?.previous) qc.setQueryData(dayKey, context.previous);
      void qc.invalidateQueries({ queryKey: dayKey });
      alertFailure('Could not delete the meal', error);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recent-meals', userId] });
    },
  });
}

/** Undo for a removed meal: puts the same row back, in the same place. */
export function useRestoreMeal(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    scope: MEAL_CHANGES,
    mutationFn: async (meal: Meal) => {
      const { error } = await supabase.from('meals').insert(meal);
      if (error) throw saveError(error);
    },
    onMutate: async (meal) => {
      await qc.cancelQueries({ queryKey: dayKey });
      const previous = qc.getQueryData<DailyLogData>(dayKey);
      if (previous) qc.setQueryData<DailyLogData>(dayKey, withMealAdded(previous, meal));
    },
    onError: (error) => {
      void qc.invalidateQueries({ queryKey: dayKey });
      alertFailure('Could not bring the meal back', error);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['recent-meals', userId] });
    },
  });
}

export function useSavedMeals() {
  const { userId } = useAuth();

  return useQuery({
    queryKey: ['saved-meals', userId],
    enabled: !!userId,
    queryFn: async (): Promise<SavedMeal[]> => {
      const { data, error } = await supabase
        .from('saved_meals')
        .select('*')
        .eq('user_id', userId!)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Most recently logged meals (de-duplicated by name) for quick re-adding. */
export function useRecentMeals() {
  const { userId } = useAuth();

  return useQuery({
    queryKey: ['recent-meals', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Meal[]> => {
      // Only meals logged in the last 24 hours, so stale entries drop off after a day.
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data, error } = await supabase
        .from('meals')
        .select('*')
        .eq('user_id', userId!)
        .gte('logged_at', since)
        .order('logged_at', { ascending: false })
        .limit(30);
      if (error) throw error;

      return uniqueRecentMeals(data ?? []);
    },
  });
}

type SavedMealValues = Pick<SavedMeal, 'name' | 'calories' | 'protein' | 'carbs' | 'fats' | 'photo_url' | 'details'>;

/** Creates a saved-meal template directly (not logged to any day). */
export function useCreateSavedMeal() {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({ details, ...meal }: SavedMealValues) => {
      const { data, error } = await supabase
        .from('saved_meals')
        .insert({ user_id: userId!, ...meal, ...(hasDetails(details) ? { details } : {}) })
        .select('*')
        .single();
      if (error) throw saveError(error);
      return data as SavedMeal;
    },
    onSuccess: async (meal) => {
      const queryKey = ['saved-meals', userId];
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<SavedMeal[]>(queryKey);
      if (previous) qc.setQueryData<SavedMeal[]>(queryKey, [meal, ...previous]);
      else void qc.invalidateQueries({ queryKey });
    },
  });
}

/** Edits a saved meal's name or macros in place. */
export function useUpdateSavedMeal() {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<SavedMealValues>;
    }) => {
      const { data, error } = await supabase.from('saved_meals').update(patch).eq('id', id).select('*').single();
      if (error) throw saveError(error);
      return data as SavedMeal;
    },
    onSuccess: async (saved) => {
      const queryKey = ['saved-meals', userId];
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<SavedMeal[]>(queryKey);
      if (!previous) return;
      const next: SavedMeal[] = [];
      for (const meal of previous) {
        if (meal.id === saved.id) next.push(saved);
        else next.push(meal);
      }
      qc.setQueryData<SavedMeal[]>(queryKey, next);
    },
  });
}

/** Removes a saved meal. It disappears immediately and comes back if the delete fails. */
export function useDeleteSavedMeal() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const queryKey = ['saved-meals', userId];

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('saved_meals').delete().eq('id', id);
      if (error) throw saveError(error);
    },
    onMutate: async (id) => {
      await qc.cancelQueries({ queryKey });
      const previous = qc.getQueryData<SavedMeal[]>(queryKey);
      if (previous) qc.setQueryData<SavedMeal[]>(queryKey, previous.filter((meal) => meal.id !== id));
      return { previous };
    },
    onError: (_error, _id, context) => {
      if (context?.previous) qc.setQueryData(queryKey, context.previous);
      void qc.invalidateQueries({ queryKey });
    },
  });
}
