import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';

import { Font, Radius } from '@/constants/theme';
import { useCreateSavedMeal, useDeleteSavedMeal, useSavedMeals } from '@/hooks/use-nutrition';
import { useTheme } from '@/hooks/use-theme';
import { savedCopiesOf } from '@/lib/nutrition-cache';
import type { Meal } from '@/types/database';

function alertFailure(title: string, error: unknown) {
  Alert.alert(title, error instanceof Error ? error.message : 'Something went wrong.');
}

/** Adds a logged meal to the saved meals, or removes it when it is already there. */
export function SaveMealButton({ meal }: { meal: Meal }) {
  const theme = useTheme();
  const { data: savedMeals } = useSavedMeals();
  const { mutate: createSaved, isPending: adding } = useCreateSavedMeal();
  const { mutateAsync: deleteSaved, isPending: removing } = useDeleteSavedMeal();

  const copies = savedCopiesOf(meal, savedMeals ?? []);
  // Show the new state right away instead of waiting for the server.
  const saved = adding || (copies.length > 0 && !removing);
  const disabled = !savedMeals || adding || removing;

  function toggle() {
    if (copies.length > 0) {
      // Logging the same food twice with "Save to my meals" leaves two equal copies; remove both.
      Promise.all(copies.map((copy) => deleteSaved(copy.id))).catch((error) => alertFailure('Could not remove the saved meal', error));
      return;
    }
    const { name, calories, protein, carbs, fats, photo_url, details } = meal;
    createSaved(
      { name, calories, protein, carbs, fats, photo_url, details },
      { onError: (error) => alertFailure('Could not save the meal', error) },
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? `Remove ${meal.name} from saved meals` : `Add ${meal.name} to saved meals`}
      accessibilityState={{ disabled, selected: saved }}
      disabled={disabled}
      hitSlop={4}
      onPress={toggle}
      style={[styles.button, { backgroundColor: saved ? theme.tintSoft : theme.backgroundElement, opacity: savedMeals ? 1 : 0.5 }]}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={saved ? theme.tint : theme.text} />
      <Text style={[styles.label, { color: saved ? theme.tint : theme.text }]}>{saved ? 'Saved' : 'Save'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 14, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: 14, fontFamily: Font.bold },
});
