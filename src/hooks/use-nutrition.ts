import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';
import {
  dailyLogData,
  uniqueRecentMeals,
  withMealAdded,
  withMealPatched,
  withMealRemoved,
  type DailyLogData,
  type MealPatch,
} from '@/lib/nutrition-cache';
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
  saveAsTemplate?: boolean;
};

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

/** Work the user does not need to wait for once the meal itself is saved. */
async function finishLogging(qc: QueryClient, userId: string, dateKey: string, input: MealInput) {
  const tasks: Promise<unknown>[] = [];

  if (input.saveAsTemplate) {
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

export function useAddMeal(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    mutationFn: async (input: MealInput): Promise<Meal> => {
      // The day's log id is normally already loaded, which saves a round trip.
      const known = qc.getQueryData<DailyLogData>(dayKey)?.logId;
      const logId = known ?? (await openDailyLog(userId!, dateKey));

      const { data, error } = await supabase
        .from('meals')
        .insert({
          daily_log_id: logId,
          user_id: userId!,
          name: input.name,
          meal_type: input.meal_type,
          calories: input.calories,
          protein: input.protein,
          carbs: input.carbs,
          fats: input.fats,
          photo_url: input.photo_url ?? null,
        })
        .select('*')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: async (meal, input) => {
      // Stop older reads so they cannot replace the meal that was just saved.
      await qc.cancelQueries({ queryKey: dayKey });
      const day = qc.getQueryData<DailyLogData>(dayKey);
      if (day) qc.setQueryData<DailyLogData>(dayKey, withMealAdded(day, meal));
      else void qc.invalidateQueries({ queryKey: dayKey });

      const recentKey = ['recent-meals', userId];
      await qc.cancelQueries({ queryKey: recentKey });
      const recent = qc.getQueryData<Meal[]>(recentKey);
      if (recent) qc.setQueryData<Meal[]>(recentKey, uniqueRecentMeals([meal, ...recent]));

      void finishLogging(qc, userId!, dateKey, input);
    },
  });
}

/**
 * Edits an already-logged meal in place, used to move it to another section or change its values.
 * The screen updates immediately and goes back to the old values if the save fails.
 */
export function useUpdateMeal(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();
  const dayKey = ['daily-log', userId, dateKey];

  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: MealPatch }) => {
      const { error } = await supabase.from('meals').update(patch).eq('id', id);
      if (error) throw error;
    },
    onMutate: async ({ id, patch }) => {
      await qc.cancelQueries({ queryKey: dayKey });
      const previous = qc.getQueryData<DailyLogData>(dayKey);
      if (previous) qc.setQueryData<DailyLogData>(dayKey, withMealPatched(previous, id, patch));
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) qc.setQueryData(dayKey, context.previous);
      void qc.invalidateQueries({ queryKey: dayKey });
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
    mutationFn: async (mealId: string) => {
      const { error } = await supabase.from('meals').delete().eq('id', mealId);
      if (error) throw error;
    },
    onMutate: async (mealId) => {
      await qc.cancelQueries({ queryKey: dayKey });
      const previous = qc.getQueryData<DailyLogData>(dayKey);
      if (previous) qc.setQueryData<DailyLogData>(dayKey, withMealRemoved(previous, mealId));
      return { previous };
    },
    onError: (_error, _mealId, context) => {
      if (context?.previous) qc.setQueryData(dayKey, context.previous);
      void qc.invalidateQueries({ queryKey: dayKey });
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

/** Creates a saved-meal template directly (not logged to any day). */
export function useCreateSavedMeal() {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (meal: { name: string; calories: number; protein: number; carbs: number; fats: number; photo_url: string | null }) => {
      const { data, error } = await supabase
        .from('saved_meals')
        .insert({ user_id: userId!, ...meal })
        .select('*')
        .single();
      if (error) throw error;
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
      patch: Partial<Pick<SavedMeal, 'name' | 'calories' | 'protein' | 'carbs' | 'fats' | 'photo_url'>>;
    }) => {
      const { data, error } = await supabase.from('saved_meals').update(patch).eq('id', id).select('*').single();
      if (error) throw error;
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
      if (error) throw error;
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
