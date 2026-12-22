import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns/format';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { MacroBar } from '@/components/macro-bar';
import { MealDetailModal, type MealEdits } from '@/components/meal-detail';
import { SavedMealDetailModal, type SavedMealEdits } from '@/components/saved-meal-detail';
import { confirmDeleteSavedMeal, SavedMealRow } from '@/components/saved-meal-row';
import { Card, Panel } from '@/components/ui/card';
import { Chip, ChipRow, CircleButton, GradientHeader } from '@/components/ui/gradient-header';
import { Screen } from '@/components/ui/screen';
import { SectionTitle } from '@/components/ui/section-title';
import { Font, Radius, Spacing } from '@/constants/theme';
import {
  useDailyLog,
  useDeleteMeal,
  useDeleteSavedMeal,
  useSavedMeals,
  useUpdateMeal,
  useUpdateSavedMeal,
} from '@/hooks/use-nutrition';
import { useProfile } from '@/hooks/use-profile';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { dateFromKey } from '@/lib/date';
import type { Meal, MealType, SavedMeal } from '@/types/database';

const GROUPS: { type: MealType; label: string }[] = [
  { type: 'breakfast', label: 'Breakfast' },
  { type: 'lunch', label: 'Lunch' },
  { type: 'dinner', label: 'Dinner' },
  { type: 'snack', label: 'Snacks' },
];

export default function NutritionScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = useToday();

  const profile = useProfile();
  const dailyLog = useDailyLog(today);
  const { mutate: deleteMeal } = useDeleteMeal(today);
  const { refreshing, onRefresh } = usePullRefresh(dailyLog.refetch);
  const updateMeal = useUpdateMeal(today);
  const [open, setOpen] = useState<Partial<Record<MealType, boolean>>>({});
  const [selected, setSelected] = useState<Meal | null>(null);

  const totals = dailyLog.data?.totals ?? { calories: 0, protein: 0, carbs: 0, fats: 0 };
  const meals = dailyLog.data?.meals ?? [];
  const goals = {
    calories: profile.data?.calorie_goal ?? 2000,
    protein: profile.data?.protein_goal ?? 150,
    carbs: profile.data?.carbs_goal ?? 200,
    fats: profile.data?.fats_goal ?? 65,
  };
  const pct = goals.calories > 0 ? Math.round((totals.calories / goals.calories) * 100) : 0;
  const left = Math.round(goals.calories - totals.calories);

  function confirmDelete(meal: Meal) {
    Alert.alert('Delete meal', `Remove "${meal.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => deleteMeal(meal.id, {
          onError: (err) => Alert.alert('Could not delete', err instanceof Error ? err.message : 'Something went wrong.'),
        }),
      },
    ]);
  }

  function changeSection(type: MealType) {
    if (!selected) return;
    updateMeal.mutate(
      { id: selected.id, patch: { meal_type: type } },
      { onError: (err) => Alert.alert('Could not move meal', err instanceof Error ? err.message : 'Something went wrong.') },
    );
    // The list has already moved the meal, so there is nothing to wait for.
    setSelected(null);
  }

  function saveEdits(edits: MealEdits) {
    if (!selected) return;
    updateMeal.mutate(
      { id: selected.id, patch: edits },
      {
        onSuccess: () => setSelected(null),
        onError: (err) => Alert.alert('Could not save', err instanceof Error ? err.message : 'Something went wrong.'),
      },
    );
  }

  const header = (
    <GradientHeader
      title="Nutrition"
      subtitle={format(dateFromKey(today), 'EEE, d MMM yyyy')}
      left={<View />}
      right={<CircleButton icon="add" variant="dark" accessibilityLabel="Log a meal" onPress={() => router.push('/add-meal')} />}>
      <ChipRow>
        <Chip>{`${meals.length} meal${meals.length === 1 ? '' : 's'}`}</Chip>
        <Chip tone={theme.success}>{`${pct}% of goal`}</Chip>
        <Chip tone={left < 0 ? theme.danger : theme.warning}>
          {left < 0 ? `${Math.abs(left).toLocaleString()} kcal over` : `${left.toLocaleString()} kcal left`}
        </Chip>
      </ChipRow>
    </GradientHeader>
  );

  return (
    <Screen header={header} tabBar refreshing={refreshing} onRefresh={onRefresh}>
      <SavedMealsSection />

      <Panel style={styles.macros}>
        <View style={styles.between}>
          <Text accessibilityRole="header" style={[styles.panelTitle, { color: theme.onInverse }]}>Your Macros</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate('/profile')}
            style={[styles.panelButton, { backgroundColor: theme.inverseTrack }]}>
            <Text style={[styles.panelButtonText, { color: theme.onInverse }]}>Edit goals</Text>
          </Pressable>
        </View>
        <View style={styles.grid}>
          <MacroBar inverse label="Calories" unit="kcal" value={totals.calories} goal={goals.calories} color={theme.calories} />
          <MacroBar inverse label="Protein" value={totals.protein} goal={goals.protein} color={theme.protein} />
        </View>
        <View style={styles.grid}>
          <MacroBar inverse label="Carbs" value={totals.carbs} goal={goals.carbs} color={theme.carbs} />
          <MacroBar inverse label="Fats" value={totals.fats} goal={goals.fats} color={theme.fats} />
        </View>
      </Panel>

      <SectionTitle title="Meals" note="Tap to expand" />
      <Card style={styles.mealsCard}>
        {GROUPS.map(({ type, label }) => {
          const items = meals.filter((meal) => meal.meal_type === type);
          const kcal = items.reduce((sum, meal) => sum + Number(meal.calories), 0);
          if (items.length === 0) {
            return (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityLabel={`Add ${label.toLowerCase()}`}
                onPress={() => router.push({ pathname: '/add-meal', params: { type } })}
                style={[styles.groupRow, styles.emptyRow, { borderColor: theme.textSecondary }]}>
                <Text style={[styles.groupName, { color: theme.text }]}>{label}</Text>
                <Text style={[styles.groupMeta, { color: theme.textSecondary }]}>Add</Text>
                <Ionicons name="add" size={18} color={theme.text} />
              </Pressable>
            );
          }
          const expanded = open[type] ?? false;
          return (
            <View key={type} style={styles.group}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded }}
                accessibilityLabel={`${label}, ${items.length} item${items.length === 1 ? '' : 's'}, ${kcal} kcal`}
                onPress={() => setOpen((prev) => ({ ...prev, [type]: !expanded }))}
                style={[styles.groupRow, { backgroundColor: theme.backgroundElement }]}>
                <Text style={[styles.groupName, { color: theme.text }]}>{label}</Text>
                <Text style={[styles.groupMeta, { color: theme.textSecondary }]}>{kcal.toLocaleString()} kcal</Text>
                <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={theme.text} />
              </Pressable>
              {expanded ? (
                <View style={styles.items}>
                  {items.map((meal) => (
                    <View key={meal.id} style={styles.item}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`${meal.name}, ${meal.calories} kcal. View details`}
                        onPress={() => setSelected(meal)}
                        style={styles.flex}>
                        <Text style={[styles.itemName, { color: theme.text }]}>{meal.name}</Text>
                        <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                          {meal.calories} kcal · P {meal.protein} · C {meal.carbs} · F {meal.fats}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${meal.name}`}
                        hitSlop={8}
                        onPress={() => confirmDelete(meal)}
                        style={[styles.iconButton, { backgroundColor: theme.backgroundElement }]}>
                        <Ionicons name="trash-outline" size={16} color={theme.danger} />
                      </Pressable>
                    </View>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/add-meal', params: { type } })}
                    style={styles.addMore}>
                    <Ionicons name="add" size={16} color={theme.text} />
                    <Text style={[styles.addMoreText, { color: theme.text }]}>Add to {label.toLowerCase()}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </Card>

      <MealDetailModal
        meal={selected}
        busy={updateMeal.isPending}
        onChangeSection={changeSection}
        onSave={saveEdits}
        onDelete={() => {
          const meal = selected;
          setSelected(null);
          if (meal) confirmDelete(meal);
        }}
        onClose={() => setSelected(null)}
      />
    </Screen>
  );
}

/** Newest few saved meals, with a way into the full searchable list. Sits right under the header. */
function SavedMealsSection() {
  const theme = useTheme();
  const router = useRouter();
  const saved = useSavedMeals();
  const updateSaved = useUpdateSavedMeal();
  const deleteSaved = useDeleteSavedMeal();
  const savedList = saved.data ?? [];
  const [selected, setSelected] = useState<SavedMeal | null>(null);

  const logSaved = (meal: SavedMeal) =>
    router.push({
      pathname: '/add-meal',
      params: {
        name: meal.name,
        calories: String(meal.calories),
        protein: String(meal.protein),
        carbs: String(meal.carbs),
        fats: String(meal.fats),
        ...(meal.photo_url ? { photo: meal.photo_url } : {}),
      },
    });

  function saveEdits(edits: SavedMealEdits) {
    if (!selected) return;
    updateSaved.mutate(
      { id: selected.id, patch: edits },
      {
        onSuccess: () => setSelected(null),
        onError: (err) => Alert.alert('Could not save', err instanceof Error ? err.message : 'Something went wrong.'),
      },
    );
  }

  return (
    <>
      <SectionTitle
        title="Saved meals"
        onPress={() => router.push('/saved-meals')}
        actionLabel="See and search all saved meals"
      />
      <Card style={styles.savedCard}>
        {savedList.length === 0 ? (
          <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
            {saved.isPending ? 'Loading…' : 'Tick "Save to my meals" when logging a meal to keep it here.'}
          </Text>
        ) : (
          <>
            {/* Only the most recent saved meal; the rest live on the Saved Meals screen. */}
            {savedList.slice(0, 1).map((meal) => (
              <SavedMealRow key={meal.id} meal={meal} onPress={setSelected} onLog={logSaved} />
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/saved-meals')}
              style={[styles.seeAll, { backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="search" size={16} color={theme.text} />
              <Text style={[styles.addMoreText, { color: theme.text }]}>
                {savedList.length > 1 ? `See all ${savedList.length} saved meals` : 'Search saved meals'}
              </Text>
            </Pressable>
          </>
        )}
      </Card>

      <SavedMealDetailModal
        meal={selected}
        busy={updateSaved.isPending}
        onSave={saveEdits}
        onLog={() => {
          const meal = selected;
          setSelected(null);
          if (meal) logSaved(meal);
        }}
        onDelete={() => {
          const meal = selected;
          setSelected(null);
          if (meal) {
            confirmDeleteSavedMeal(meal.name, () =>
              deleteSaved.mutate(meal.id, {
                onError: (err) => Alert.alert('Could not delete', err instanceof Error ? err.message : 'Something went wrong.'),
              }),
            );
          }
        }}
        onClose={() => setSelected(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  panelTitle: { fontSize: 24, fontFamily: Font.medium },
  panelButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: Radius.pill, justifyContent: 'center' },
  panelButtonText: { fontSize: 13, fontFamily: Font.semibold },
  grid: { flexDirection: 'row', gap: 12 },
  mealsCard: { padding: 10 },
  group: { gap: 6 },
  groupRow: {
    minHeight: 48,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  emptyRow: { borderWidth: 1.5, borderStyle: 'dashed' },
  groupName: { flex: 1, fontSize: 15, fontFamily: Font.semibold },
  groupMeta: { fontSize: 13, fontFamily: Font.medium },
  items: { paddingHorizontal: 14, paddingBottom: 4, gap: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemName: { fontSize: 14, fontFamily: Font.semibold },
  itemMeta: { fontSize: 13, fontFamily: Font.medium },
  iconButton: { width: 36, height: 36, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  addMore: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, alignSelf: 'flex-start' },
  addMoreText: { fontSize: 13, fontFamily: Font.bold },
  savedCard: { gap: 6 },
  macros: { marginTop: Spacing.two },
  seeAll: {
    minHeight: 44,
    borderRadius: Radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
});
