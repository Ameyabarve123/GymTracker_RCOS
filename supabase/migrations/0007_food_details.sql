-- Needed for food amounts, dragging meals into a custom order, and the full nutrition label.
-- Existing meals keep their values and count as 1 each. Safe to run more than once.
begin;

-- How many of this food were eaten. The calories and macros on the row are for ONE of them.
alter table public.meals add column if not exists quantity integer not null default 1;
-- Place in the day after dragging. Empty means "by the time it was logged".
alter table public.meals add column if not exists position double precision;
-- The rest of the label (fiber, sugars, sodium, vitamins, serving size), also for ONE.
alter table public.meals add column if not exists details jsonb not null default '{}'::jsonb;
alter table public.saved_meals add column if not exists details jsonb not null default '{}'::jsonb;

alter table public.meals drop constraint if exists meals_quantity_range;
alter table public.meals add constraint meals_quantity_range check (quantity between 1 and 99);
alter table public.meals drop constraint if exists meals_details_object;
alter table public.meals add constraint meals_details_object check (jsonb_typeof(details) = 'object');
alter table public.saved_meals drop constraint if exists saved_meals_details_object;
alter table public.saved_meals add constraint saved_meals_details_object check (jsonb_typeof(details) = 'object');

commit;

-- Tell the API about the new columns right away.
notify pgrst, 'reload schema';
