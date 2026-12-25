import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, RefreshControl, SectionList, StyleSheet, Text, View } from 'react-native';

import { MealViewToggle } from '@/components/meal-card';
import { SavedMealDetailModal, type SavedMealEdits } from '@/components/saved-meal-detail';
import { SavedMealFormModal } from '@/components/saved-meal-form';
import { confirmDeleteSavedMeal, SavedMealRow } from '@/components/saved-meal-row';
import { BarHeader, IconButton } from '@/components/ui/header';
import { TextField } from '@/components/ui/text-field';
import { Font, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useCreateSavedMeal, useDeleteSavedMeal, useSavedMeals, useUpdateSavedMeal } from '@/hooks/use-nutrition';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { searchMeals } from '@/lib/meal-search';
import type { SavedMeal } from '@/types/database';

type Section = { letter: string; data: SavedMeal[] };

// One shared collator is far faster than `localeCompare`, which sets up the rules on every call.
const byName = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Remembers the order of the last list, so opening the screen again does not sort it again. */
const sortedLists = new WeakMap<readonly SavedMeal[], SavedMeal[]>();

function sortByName(meals: readonly SavedMeal[]): SavedMeal[] {
  let sorted = sortedLists.get(meals);
  if (!sorted) {
    sorted = [...meals].sort((a, b) => byName.compare(a.name, b.name));
    sortedLists.set(meals, sorted);
  }
  return sorted;
}

/** Groups meals that are already in A-Z order under their first letter (non-letters under "#"). */
function groupByLetter(sorted: readonly SavedMeal[]): Section[] {
  const sections: Section[] = [];
  for (const meal of sorted) {
    const first = meal.name.trim()[0]?.toUpperCase() ?? '#';
    const letter = /[A-Z]/.test(first) ? first : '#';
    const last = sections[sections.length - 1];
    if (last && last.letter === letter) last.data.push(meal);
    else sections.push({ letter, data: [meal] });
  }
  return sections;
}

const mealKey = (meal: SavedMeal) => meal.id;

export default function SavedMealsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const saved = useSavedMeals();
  // `mutate` keeps the same identity between renders; the object around it does not.
  const { mutate: deleteSaved, isPending: deletePending, variables: deletingId } = useDeleteSavedMeal();
  const updateSaved = useUpdateSavedMeal();
  const createSaved = useCreateSavedMeal();
  const { refreshing, onRefresh } = usePullRefresh(saved.refetch);

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<SavedMeal | null>(null);
  const [creating, setCreating] = useState(false);

  const all = saved.data;
  // Sorting is the slow part, so do it once per download and only filter while typing.
  const sorted = useMemo(() => sortByName(all ?? []), [all]);
  const results = useMemo(() => searchMeals(sorted, query), [sorted, query]);
  const sections = useMemo(() => groupByLetter(results), [results]);
  const total = all?.length ?? 0;
  const searching = query.trim().length > 0;

  function log(meal: SavedMeal) {
    // Opens Log a Meal with this meal filled in; you pick the section there.
    router.push({
      pathname: '/add-meal',
      params: {
        name: meal.name,
        calories: String(meal.calories),
        protein: String(meal.protein),
        carbs: String(meal.carbs),
        fats: String(meal.fats),
        ...(meal.photo_url ? { photo: meal.photo_url } : {}),
        ...(meal.details ? { details: JSON.stringify(meal.details) } : {}),
      },
    });
  }

  function remove(meal: SavedMeal) {
    confirmDeleteSavedMeal(meal.name, () =>
      deleteSaved(meal.id, {
        onError: (err) => Alert.alert('Could not delete', err instanceof Error ? err.message : 'Something went wrong.'),
      }),
    );
  }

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

  function createMeal(edits: SavedMealEdits) {
    createSaved.mutate(edits, {
      onSuccess: () => setCreating(false),
      onError: (err) => Alert.alert('Could not create', err instanceof Error ? err.message : 'Something went wrong.'),
    });
  }

  let message = null;
  if (saved.isPending) {
    message = <ActivityIndicator style={styles.loading} color={theme.text} />;
  } else if (saved.isError && !all) {
    message = <Text style={[styles.empty, { color: theme.danger }]}>Couldn&apos;t load your saved meals. Pull down to try again.</Text>;
  } else if (total === 0) {
    message = (
      <Text style={[styles.empty, { color: theme.textSecondary }]}>
        No saved meals yet. When you log a meal, tick &quot;Save to my meals&quot; to keep it here.
      </Text>
    );
  } else if (results.length === 0) {
    message = <Text style={[styles.empty, { color: theme.textSecondary }]}>No saved meals match your search.</Text>;
  }

  // The rows are separate list items, so the white card is drawn in slices: a rounded top here,
  // a plain slice behind each row, and a rounded bottom in the footer.
  const slice = { backgroundColor: theme.card };

  // Passed to the list as an element, not a component, so the search box keeps its focus.
  const listHeader = (
    <>
      <BarHeader
        title="Saved meals"
        onBack={() => router.back()}
        right={<IconButton icon="add" color={theme.tint} accessibilityLabel="New saved meal" onPress={() => setCreating(true)} />}
      />
      <View style={[styles.column, styles.top]}>
        <View style={styles.searchRow}>
          <View style={styles.search}>
            <TextField
              accessibilityLabel="Search saved meals"
              placeholder="Search saved meals"
              value={query}
              onChangeText={setQuery}
              onClear={() => setQuery('')}
              clearLabel="Clear search"
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
          <MealViewToggle />
        </View>
        {searching && total > 0 ? (
          <Text style={[styles.count, { color: theme.textSecondary }]}>
            {results.length} of {total} meal{total === 1 ? '' : 's'}
          </Text>
        ) : null}
        <View style={[styles.cardTop, slice]} />
      </View>
    </>
  );

  return (
    <View style={styles.screen}>
      <SectionList
        style={{ backgroundColor: theme.background }}
        contentContainerStyle={styles.content}
        sections={sections}
        keyExtractor={mealKey}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={9}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.text} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View style={styles.column}>
            <View style={[styles.slice, slice]}>{message}</View>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.column}>
            <View style={[styles.slice, slice]}>
              <Text style={[styles.groupLetter, { color: theme.textSecondary }]}>{section.letter}</Text>
            </View>
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.column}>
            <View style={[styles.slice, slice]}>
              <SavedMealRow
                meal={item}
                onPress={setSelected}
                onLog={log}
                onDelete={remove}
                deleting={deletePending && deletingId === item.id}
              />
            </View>
          </View>
        )}
        ListFooterComponent={
          <View style={styles.column}>
            <View style={[styles.cardBottom, slice]} />
          </View>
        }
      />

      <SavedMealDetailModal
        meal={selected}
        busy={updateSaved.isPending}
        onSave={saveEdits}
        onLog={() => {
          const meal = selected;
          setSelected(null);
          if (meal) log(meal);
        }}
        onDelete={() => {
          const meal = selected;
          setSelected(null);
          if (meal) remove(meal);
        }}
        onClose={() => setSelected(null)}
      />

      <SavedMealFormModal
        visible={creating}
        busy={createSaved.isPending}
        onCreate={createMeal}
        onClose={() => setCreating(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, paddingBottom: Spacing.six },
  column: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', paddingHorizontal: 20 },
  top: { paddingTop: Spacing.two, gap: Spacing.two },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  search: { flex: 1 },
  cardTop: { height: Spacing.three, borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg },
  cardBottom: { height: Spacing.three - 6, borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg },
  slice: { paddingHorizontal: Spacing.three, paddingBottom: 6 },
  count: { fontSize: 13, fontFamily: Font.medium, paddingHorizontal: Spacing.one },
  groupLetter: { fontSize: 13, fontFamily: Font.bold, marginTop: Spacing.one },
  loading: { paddingVertical: Spacing.four },
  empty: { fontSize: 14, fontFamily: Font.medium, textAlign: 'center', paddingVertical: Spacing.three },
});
