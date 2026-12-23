import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { memo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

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
  // Photos can be files on the phone that later go missing; those meals fall back to the plain row.
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);

  if (meal.photo_url && meal.photo_url !== failedPhoto) {
    const photo = meal.photo_url;
    const body = (
      <>
        <Image
          source={{ uri: photo }}
          recyclingKey={photo}
          style={[styles.photo, { backgroundColor: theme.track }]}
          contentFit="cover"
          onError={() => setFailedPhoto(photo)}
        />
        <View style={styles.cardText}>
          <Text numberOfLines={1} style={[styles.cardName, { color: theme.text }]}>{meal.name}</Text>
          <View style={styles.macros}>
            <Macro letter="P" grams={meal.protein} />
            <Macro letter="C" grams={meal.carbs} />
            <Macro letter="F" grams={meal.fats} />
          </View>
        </View>
      </>
    );
    return (
      <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        {onPress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${meal.name}, ${meal.protein} g protein, ${meal.carbs} g carbs, ${meal.fats} g fat. View details`}
            onPress={() => onPress(meal)}>
            {body}
          </Pressable>
        ) : (
          body
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Log ${meal.name}`}
          onPress={() => onLog(meal)}
          style={[styles.icon, styles.cardLog, { backgroundColor: theme.tintSoft }]}>
          <Ionicons name="add" size={20} color={theme.tint} />
        </Pressable>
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Log ${meal.name}`}
        onPress={() => onLog(meal)}
        style={[styles.icon, { backgroundColor: theme.tintSoft }]}>
        <Ionicons name="add" size={20} color={theme.tint} />
      </Pressable>
    </View>
  );
});

function Macro({ letter, grams }: { letter: string; grams: number }) {
  const theme = useTheme();
  return (
    <Text style={[styles.macro, { color: theme.text }]}>
      <Text style={{ color: theme.textSecondary }}>{letter} </Text>
      {grams} g
    </Text>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  name: { fontSize: 15, fontFamily: Font.semibold },
  meta: { fontSize: 13, fontFamily: Font.medium },
  card: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', marginVertical: Spacing.one },
  photo: { width: '100%', height: 180 },
  // The right side leaves room for the log button, which sits over this area.
  cardText: { paddingVertical: 12, paddingLeft: Spacing.three, paddingRight: 72, gap: Spacing.one },
  cardName: { fontSize: 17, fontFamily: Font.bold },
  macros: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.three },
  macro: { fontSize: 14, fontFamily: Font.semibold },
  cardLog: { position: 'absolute', right: 12, bottom: 12 },
  icon: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
});
