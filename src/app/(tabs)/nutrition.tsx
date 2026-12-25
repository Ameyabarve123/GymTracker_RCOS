import { format } from 'date-fns/format';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import { Alert, type ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAnimatedRef } from 'react-native-reanimated';

import { DaySummary } from '@/components/day-summary';
import { DragList, type DragItem } from '@/components/drag-list';
import { LoggedMealRow } from '@/components/logged-meal-row';
import { MealViewToggle } from '@/components/meal-card';
import { MealDetailModal, type MealEdits } from '@/components/meal-detail';
import { IconButton, PageHeader, TextButton } from '@/components/ui/header';
import { Screen } from '@/components/ui/screen';
import { UndoBar } from '@/components/ui/undo-bar';
import { Font, Radius } from '@/constants/theme';
import { useDailyLog, useDeleteMeal, useRestoreMeal, useUpdateMeal } from '@/hooks/use-nutrition';
import { useGoals } from '@/hooks/use-profile';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { dateFromKey } from '@/lib/date';
import { formatNumber } from '@/lib/format-number';
import { MEAL_TYPES } from '@/lib/meal-types';
import { positionBetween, quantityOf } from '@/lib/nutrition-cache';
import type { Meal, MealType } from '@/types/database';

const NO_TOTALS = { calories: 0, protein: 0, carbs: 0, fats: 0 };

/** The day as one flat list: a heading for each meal, followed by its foods. */
type FoodRow = DragItem & { type: MealType; heading?: string; kcal: number; meal?: Meal; last: boolean };

function toFoodRows(meals: readonly Meal[]): FoodRow[] {
  const rows: FoodRow[] = [];
  for (const { value, heading } of MEAL_TYPES) {
    const head: FoodRow = { key: value, type: value, heading, kcal: 0, last: false };
    rows.push(head);
    for (const meal of meals) {
      if (meal.meal_type !== value) continue;
      const kcal = meal.calories * quantityOf(meal);
      head.kcal += kcal;
      rows.push({ key: meal.id, dragLabel: meal.name, type: value, kcal, meal, last: false });
    }
    rows[rows.length - 1].last = true;
  }
  return rows;
}

export default function FoodScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = useToday();
  const scrollRef = useAnimatedRef<ScrollView>();

  const goals = useGoals();
  const dailyLog = useDailyLog(today);
  const { refreshing, onRefresh } = usePullRefresh(dailyLog.refetch);
  const { mutate: updateMeal, isPending: updating } = useUpdateMeal(today);
  const { mutate: deleteMeal } = useDeleteMeal(today);
  const { mutate: restoreMeal } = useRestoreMeal(today);
  const [selected, setSelected] = useState<Meal | null>(null);
  const [removed, setRemoved] = useState<Meal | null>(null);
  const hideUndo = useCallback(() => setRemoved(null), []);

  const meals = dailyLog.data?.meals;
  const rows = toFoodRows(meals ?? []);

  function changeQuantity(meal: Meal, quantity: number) {
    if (quantity >= 1) {
      updateMeal({ id: meal.id, patch: { quantity } });
      return;
    }
    setRemoved(meal);
    deleteMeal(meal.id);
  }

  function moveFood(from: number, to: number) {
    const next = [...rows];
    const [row] = next.splice(from, 1);
    next.splice(to, 0, row);
    if (!row.meal) return;
    // The food now belongs to the nearest heading above it.
    let type = row.type;
    for (let i = to - 1; i >= 0; i--) {
      if (next[i].heading) {
        type = next[i].type;
        break;
      }
    }
    const patch: { meal_type?: MealType; position?: number } = {};
    if (type !== row.type) patch.meal_type = type;
    const position = positionBetween(next[to - 1]?.meal, next[to + 1]?.meal);
    if (position !== null) patch.position = position;
    if (Object.keys(patch).length > 0) updateMeal({ id: row.meal.id, patch });
  }

  function changeSection(type: MealType) {
    if (!selected) return;
    updateMeal({ id: selected.id, patch: { meal_type: type } });
    // The list has already moved the meal, so there is nothing to wait for.
    setSelected(null);
  }

  function saveEdits(edits: MealEdits) {
    if (!selected) return;
    updateMeal({ id: selected.id, patch: edits }, { onSuccess: () => setSelected(null) });
  }

  function confirmDelete(meal: Meal) {
    Alert.alert('Delete meal', `Remove "${meal.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMeal(meal.id) },
    ]);
  }

  function renderRow(row: FoodRow, handle: ReactNode) {
    const { meal } = row;
    if (!meal) {
      return (
        <View style={styles.headGap}>
          <View style={[styles.head, row.last && styles.bottom, { backgroundColor: theme.card }]}>
            <Text accessibilityRole="header" style={[styles.headName, { color: theme.text }]}>{row.heading}</Text>
            <Text style={[styles.headMeta, { color: theme.textSecondary }]}>
              {row.kcal > 0 ? `${formatNumber(row.kcal)} kcal` : 'Nothing yet'}
            </Text>
            <IconButton
              icon="add"
              color={theme.tint}
              accessibilityLabel={`Add to ${row.heading?.toLowerCase()}`}
              onPress={() => router.push({ pathname: '/add-meal', params: { type: row.type } })}
            />
          </View>
        </View>
      );
    }
    return (
      <LoggedMealRow meal={meal} handle={handle} last={row.last} onPress={setSelected} onChangeQuantity={changeQuantity} />
    );
  }

  const header = (
    <PageHeader
      eyebrow={format(dateFromKey(today), 'EEEE, d MMMM')}
      title="Food"
      right={
        <View style={styles.actions}>
          <MealViewToggle />
          <TextButton title="Saved meals" onPress={() => router.push('/saved-meals')} />
        </View>
      }
    />
  );

  return (
    <View style={styles.flex}>
      <Screen header={header} scrollRef={scrollRef} tabBar refreshing={refreshing} onRefresh={onRefresh}>
        <DaySummary totals={dailyLog.data?.totals ?? NO_TOTALS} goals={goals} />
        {dailyLog.isError && !meals ? (
          <Text style={[styles.error, { color: theme.danger }]}>Could not load today&apos;s food. Pull down to try again.</Text>
        ) : null}
        <DragList items={rows} renderRow={renderRow} onMove={moveFood} firstIndex={1} scrollRef={scrollRef} />
      </Screen>

      {removed ? (
        <UndoBar
          key={removed.id}
          message={`Removed ${removed.name}`}
          onUndo={() => {
            restoreMeal(removed);
            setRemoved(null);
          }}
          onDone={hideUndo}
        />
      ) : null}

      <MealDetailModal
        meal={selected}
        busy={updating}
        onChangeSection={changeSection}
        onSave={saveEdits}
        onDelete={() => {
          const meal = selected;
          setSelected(null);
          if (meal) confirmDelete(meal);
        }}
        onClose={() => setSelected(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  headGap: { paddingTop: 10 },
  head: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 18,
    paddingRight: 6,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
  },
  bottom: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg },
  headName: { flex: 1, fontSize: 16, fontFamily: Font.bold },
  headMeta: { fontSize: 14, fontFamily: Font.medium },
  error: { fontSize: 13, fontFamily: Font.medium, marginTop: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
