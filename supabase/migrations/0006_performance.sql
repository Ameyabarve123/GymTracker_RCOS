-- Speed only: no table, column or access rule changes. The app works with or without this file.
-- Safe to run more than once.
begin;

-- Indexes for the filters and sort orders the app really uses.
create index if not exists meals_user_logged_idx on public.meals (user_id, logged_at desc);
create index if not exists saved_meals_user_created_idx on public.saved_meals (user_id, created_at desc);
create index if not exists presets_user_created_idx on public.presets (user_id, created_at desc);
create index if not exists preset_exercises_preset_idx on public.preset_exercises (preset_id);
create index if not exists workouts_preset_idx on public.workouts (preset_id);
create index if not exists exercises_created_by_idx on public.exercises (created_by);

-- Same rules as 0001_core.sql. Writing (select auth.uid()) lets Postgres look the user up once
-- per query instead of once per row.
alter policy "profiles_select_own_or_public" on public.profiles
  using ((select auth.uid()) = id or is_private = false);
alter policy "profiles_insert_own" on public.profiles
  with check ((select auth.uid()) = id);
alter policy "profiles_update_own" on public.profiles
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

alter policy "daily_logs_owner" on public.daily_logs
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "meals_owner" on public.meals
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "saved_meals_owner" on public.saved_meals
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

alter policy "exercises_select_all" on public.exercises
  using ((select auth.role()) = 'authenticated');
alter policy "exercises_insert_own" on public.exercises
  with check ((select auth.uid()) = created_by);
alter policy "exercises_update_own" on public.exercises
  using ((select auth.uid()) = created_by) with check ((select auth.uid()) = created_by);
alter policy "exercises_delete_own" on public.exercises
  using ((select auth.uid()) = created_by);

alter policy "presets_owner" on public.presets
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "preset_exercises_owner" on public.preset_exercises
  using (exists (select 1 from public.presets p where p.id = preset_id and p.user_id = (select auth.uid())))
  with check (exists (select 1 from public.presets p where p.id = preset_id and p.user_id = (select auth.uid())));

alter policy "workouts_owner" on public.workouts
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "workout_exercises_owner" on public.workout_exercises
  using (exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
  with check (exists (select 1 from public.workouts w where w.id = workout_id and w.user_id = (select auth.uid())));
alter policy "exercise_sets_owner" on public.exercise_sets
  using (exists (
    select 1 from public.workout_exercises we join public.workouts w on w.id = we.workout_id
    where we.id = workout_exercise_id and w.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.workout_exercises we join public.workouts w on w.id = we.workout_id
    where we.id = workout_exercise_id and w.user_id = (select auth.uid())
  ));

commit;
