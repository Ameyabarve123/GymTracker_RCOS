import { queryOptions, type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Database, Profile, WorkoutWithData } from '@/types/database';

export type { WorkoutExerciseWithData, WorkoutWithData } from '@/types/database';

function workoutDatesOptions(userId: string | null, fromKey: string, toKey: string) {
  return queryOptions({
    queryKey: ['workout-dates', userId, fromKey, toKey],
    enabled: !!userId,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('workouts')
        .select('workout_date')
        .eq('user_id', userId!)
        .gte('workout_date', fromKey)
        .lte('workout_date', toKey);
      if (error) throw error;
      const dates = new Set<string>();
      for (const workout of data ?? []) dates.add(workout.workout_date);
      return Array.from(dates);
    },
  });
}

/** Date keys (yyyy-MM-dd) that have at least one workout, for calendar markers. */
export function useWorkoutDates(fromKey: string, toKey: string) {
  const { userId } = useAuth();
  return useQuery(workoutDatesOptions(userId, fromKey, toKey));
}

/** Loads a month's markers ahead of time, so swiping to it shows them immediately. */
export function usePrefetchWorkoutDates() {
  const { userId } = useAuth();
  const qc = useQueryClient();
  return useCallback(
    (fromKey: string, toKey: string) => {
      if (userId) void qc.prefetchQuery(workoutDatesOptions(userId, fromKey, toKey));
    },
    [qc, userId]
  );
}

/** Adds or removes one day's marker in every loaded date range that contains it. */
function setDateMarker(qc: QueryClient, userId: string | null, dateKey: string, marked: boolean) {
  // A download that started before this change would bring back the old marker, so restart it.
  void qc.invalidateQueries({
    queryKey: ['workout-dates', userId],
    predicate: (query) => query.state.fetchStatus === 'fetching',
  });
  for (const [queryKey, dates] of qc.getQueriesData<string[]>({ queryKey: ['workout-dates', userId] })) {
    if (!dates) continue;
    const fromKey = String(queryKey[2]);
    const toKey = String(queryKey[3]);
    if (dateKey < fromKey || dateKey > toKey) continue;
    if (marked === dates.includes(dateKey)) continue;
    qc.setQueryData<string[]>(queryKey, marked ? [...dates, dateKey] : dates.filter((date) => date !== dateKey));
  }
}

export function useWorkoutDay(dateKey: string) {
  const { userId } = useAuth();

  return useQuery({
    queryKey: ['workout-day', userId, dateKey],
    enabled: !!userId,
    // Workouts are checked for edits made on another device, so keep this one fresher.
    staleTime: 30 * 1000,
    queryFn: async ({ signal }): Promise<WorkoutWithData[]> => {
      const { data, error } = await supabase
        .from('workouts')
        .select(
          'id, user_id, preset_id, name, workout_date, notes, created_at, revision, ' +
            'workout_exercises(id, workout_id, exercise_id, order_index, ' +
            'exercise:exercises(id, name, muscle_group), ' +
            'exercise_sets(*))'
        )
        .eq('user_id', userId!)
        .eq('workout_date', dateKey)
        .order('created_at', { ascending: true })
        .abortSignal(signal);
      if (error) throw error;

      const workouts = (data ?? []) as unknown as WorkoutWithData[];
      for (const w of workouts) {
        w.workout_exercises.sort((a, b) => a.order_index - b.order_index);
        for (const we of w.workout_exercises) {
          we.exercise_sets.sort((a, b) => a.order_index - b.order_index);
        }
      }
      return workouts;
    },
  });
}

export function useSaveWorkout(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    retry: false,
    mutationFn: async (input: Database['public']['Functions']['save_workout']['Args']) => {
      if (!userId) throw new Error('Sign in to save your workout.');
      const { data, error } = await supabase.rpc('save_workout', input);
      if (error) throw error;
      return data as WorkoutWithData;
    },
    onSuccess: async (workout, input) => {
      // Cancel older reads so they cannot replace the just-saved snapshot.
      const queryKey = ['workout-day', userId, dateKey];
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<WorkoutWithData[]>(queryKey, (previous = []) => {
        const exists = previous.some((item) => item.id === workout.id);
        return exists ? previous.map((item) => item.id === workout.id ? workout : item) : [...previous, workout];
      });
      if (!input.p_workout.id) {
        setDateMarker(qc, userId, dateKey, true);
        // The streak only changes when this day was not already counted.
        const profile = qc.getQueryData<Profile | null>(['profile', userId]);
        if (profile?.last_active_date !== dateKey) {
          void qc.invalidateQueries({ queryKey: ['profile', userId] });
        }
      }
      if (input.p_workout.exercises.some((exercise) => !exercise.exercise_id)) {
        void qc.invalidateQueries({ queryKey: ['exercises'] });
      }
    },
  });
}

export function useDeleteWorkout(dateKey: string) {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('workouts').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: async (_, id) => {
      const queryKey = ['workout-day', userId, dateKey];
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<WorkoutWithData[]>(queryKey, (previous = []) => previous.filter((workout) => workout.id !== id));
      // Keep the calendar marker while another workout remains on the same day.
      const remaining = qc.getQueryData<WorkoutWithData[]>(queryKey) ?? [];
      if (remaining.length === 0) setDateMarker(qc, userId, dateKey, false);
    },
  });
}
