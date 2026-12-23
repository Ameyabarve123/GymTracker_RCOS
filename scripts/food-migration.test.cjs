/* global __dirname */
// Runs migration 0007 on a database that already holds meals.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { PGlite } = require('@electric-sql/pglite');

const migration = (name) => readFileSync(join(__dirname, '../supabase/migrations', name), 'utf8');

test('0007 keeps existing meals, counts them as 1, and can run twice', async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.role() returns text language sql stable as $$ select current_user::text $$;`);
  await db.exec(migration('0001_core.sql').replace('create extension if not exists "pgcrypto";', ''));
  await db.exec(migration('0005_saved_meal_photo.sql'));
  await db.exec(`insert into auth.users values ('11111111-1111-4111-8111-111111111111', '{}');
    insert into public.daily_logs (user_id, log_date) select id, '2026-12-22' from public.profiles;
    insert into public.meals (daily_log_id, user_id, name, calories) select id, user_id, 'Old pizza', 270 from public.daily_logs;`);

  await db.exec(migration('0007_food_details.sql'));
  await db.exec(migration('0007_food_details.sql'));

  const { rows } = await db.query('select name, calories, quantity, position, details from public.meals');
  assert.deepEqual(rows, [{ name: 'Old pizza', calories: 270, quantity: 1, position: null, details: {} }]);
  await db.query(`update public.meals set quantity = 3, position = 12.5, details = '{"fiber": 4}'`);
  await assert.rejects(db.query('update public.meals set quantity = 0'), /meals_quantity_range/);
  await assert.rejects(db.query(`update public.meals set details = '[]'`), /meals_details_object/);
  await db.close();
});
