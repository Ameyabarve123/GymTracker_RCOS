import Ionicons from '@expo/vector-icons/Ionicons';
import { memo } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { MealCard, useMealPhoto } from '@/components/meal-card';
import { Font, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { SavedMeal } from '@/types/database';

/** Asks before deleting; logged meals made from the template are unaffected. */
export function confirmDeleteSavedMeal(name: string, onConfirm: () => void) {
  Alert.alert('Delete saved meal', `Remove "${name}" from your saved meals? Meals you've already logged stay in your history.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: onConfirm },
  ]);
}

/**
 * A saved meal in the list: a card with its photo on top when it has one, otherwise a plain row.
 * Memoized, and handed the meal back in each callback, so typing in a search never redraws it.
 */
export const SavedMealRow = memo(function SavedMealRow({ meal, onLog, onDelete, onPress, deleting }: {
  meal: SavedMeal;
  onLog: (meal: SavedMeal) => void;
  onDelete?: (meal: SavedMeal) => void;
  /** Tapping the name/macros opens details; without it that area is static. */
  onPress?: (meal: SavedMeal) => void;
  deleting?: boolean;
}) {
  const theme = useTheme();
  const { photo, onPhotoError } = useMealPhoto(meal.photo_url);

  const logButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Log ${meal.name}`}
      onPress={() => onLog(meal)}
      style={[styles.icon, { backgroundColor: theme.tintSoft }]}>
      <Ionicons name="add" size={20} color={theme.tint} />
    </Pressable>
  );

  if (photo) {
    return (
      <View style={styles.card}>
        <MealCard
          photo={photo}
          onPhotoError={onPhotoError}
          name={meal.name}
          protein={meal.protein}
          carbs={meal.carbs}
          fats={meal.fats}
          onPress={onPress ? () => onPress(meal) : undefined}
          right={logButton}
        />
      </View>
    );
  }

  const info = (
    <View style={styles.flex}>
      <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{meal.name}</Text>
      <Text style={[styles.meta, { color: theme.textSecondary }]}>
        {meal.calories} kcal, {meal.protein} g protein
      </Text>
    </View>
  );

  return (
    <View style={styles.row}>
      {onPress ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${meal.name}, ${meal.calories} kcal. View details`}
          onPress={() => onPress(meal)}
          style={styles.flex}>
          {info}
        </Pressable>
      ) : (
        info
      )}
      {onDelete ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Delete saved meal ${meal.name}`}
          accessibilityState={{ disabled: !!deleting }}
          disabled={deleting}
          hitSlop={6}
          onPress={() => onDelete(meal)}
          style={[styles.icon, { opacity: deleting ? 0.5 : 1 }]}>
          <Ionicons name="trash-outline" size={18} color={theme.textSecondary} />
        </Pressable>
      ) : null}
      {logButton}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  name: { fontSize: 15, fontFamily: Font.semibold },
  meta: { fontSize: 13, fontFamily: Font.medium },
  card: { marginVertical: Spacing.one },
  icon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
});
