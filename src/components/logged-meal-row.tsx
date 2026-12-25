import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { MealCard, useMealPhoto } from '@/components/meal-card';
import { Stepper } from '@/components/ui/stepper';
import { Font, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatNumber } from '@/lib/format-number';
import { quantityOf } from '@/lib/nutrition-cache';
import type { Meal } from '@/types/database';

/** A food in today's list: an image card when it has a photo, otherwise a plain row. Memoized, so changing one food redraws only that one. */
export const LoggedMealRow = memo(function LoggedMealRow({ meal, handle, last, onPress, onChangeQuantity }: {
  meal: Meal;
  /** The drag handle, or null when the row cannot move. */
  handle: ReactNode;
  /** The last row of a section rounds off the section's card. */
  last: boolean;
  onPress: (meal: Meal) => void;
  onChangeQuantity: (meal: Meal, quantity: number) => void;
}) {
  const theme = useTheme();
  const { photo, onPhotoError } = useMealPhoto(meal.photo_url);
  const quantity = quantityOf(meal);
  const kcal = meal.calories * quantity;
  const stepper = <Stepper removes name={meal.name} value={quantity} onChange={(next) => onChangeQuantity(meal, next)} />;

  if (photo) {
    return (
      <View style={[styles.slice, last && styles.bottom, { backgroundColor: theme.card }]}>
        <MealCard
          photo={photo}
          onPhotoError={onPhotoError}
          name={meal.name}
          protein={meal.protein * quantity}
          carbs={meal.carbs * quantity}
          fats={meal.fats * quantity}
          onPress={() => onPress(meal)}
          left={handle}
          right={stepper}
        />
      </View>
    );
  }

  return (
    <View style={[styles.item, last && styles.bottom, { backgroundColor: theme.card }]}>
      {handle}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${meal.name}, ${kcal} kcal. View details`}
        onPress={() => onPress(meal)}
        style={styles.info}>
        <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{meal.name}</Text>
        <Text style={[styles.meta, { color: theme.textSecondary }]}>{formatNumber(kcal)} kcal</Text>
      </Pressable>
      {stepper}
    </View>
  );
});

const styles = StyleSheet.create({
  slice: { paddingHorizontal: 10, paddingBottom: 10 },
  bottom: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg },
  item: { minHeight: 62, flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  info: { flex: 1, minHeight: 52, justifyContent: 'center', paddingRight: 8 },
  name: { fontSize: 15, fontFamily: Font.semibold },
  meta: { fontSize: 13, fontFamily: Font.medium, marginTop: 1 },
});
