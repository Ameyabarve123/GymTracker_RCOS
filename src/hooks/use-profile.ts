import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Profile } from '@/types/database';

export function useProfile() {
  const { userId } = useAuth();

  return useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export function useUpdateProfile() {
  const { userId } = useAuth();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (patch: Partial<Profile>) => {
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', userId!)
        .select('*')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: async (profile) => {
      // The update already returns the saved row, so there is nothing left to download.
      const queryKey = ['profile', userId];
      await qc.cancelQueries({ queryKey });
      qc.setQueryData<Profile | null>(queryKey, profile);
    },
  });
}

/** Daily goals, with the usual defaults until the profile has loaded. */
export function useGoals() {
  const { data } = useProfile();
  return {
    calories: data?.calorie_goal ?? 2000,
    protein: data?.protein_goal ?? 150,
    carbs: data?.carbs_goal ?? 200,
    fats: data?.fats_goal ?? 65,
  };
}
