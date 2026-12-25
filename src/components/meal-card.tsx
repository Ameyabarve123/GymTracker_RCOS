import { Image } from 'expo-image';
import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/ui/header';
import { Font, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { setShowMealImages, useMealView } from '@/lib/meal-view';

/** The photo to show for a meal, or null when it should be a plain row. */
export function useMealPhoto(url: string | null) {
  const { showImages } = useMealView();
  // Photos can be files on the phone that later go missing; those meals fall back to the plain row.
  const [failed, setFailed] = useState<string | null>(null);
  return { photo: showImages && url && url !== failed ? url : null, onPhotoError: () => setFailed(url) };
}

/** Switches every meal list between image cards and plain rows. The icon shows the other view. */
export function MealViewToggle() {
  const theme = useTheme();
  const { showImages } = useMealView();
  return (
    <IconButton
      icon={showImages ? 'list-outline' : 'image-outline'}
      color={theme.tint}
      accessibilityLabel={showImages ? 'Hide meal images' : 'Show meal images'}
      onPress={() => setShowMealImages(!showImages)}
    />
  );
}

/** A meal with its photo on top, then its name, then protein, carbs and fat. */
export function MealCard({ photo, onPhotoError, name, protein, carbs, fats, onPress, left, right }: {
  photo: string;
  onPhotoError: () => void;
  name: string;
  protein: number;
  carbs: number;
  fats: number;
  onPress?: () => void;
  /** Controls on either side of the name. */
  left?: ReactNode;
  right?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      {/* The name below is the button that screen readers use; the photo only makes it bigger. */}
      <Pressable aria-hidden tabIndex={-1} disabled={!onPress} onPress={onPress}>
        <Image
          source={{ uri: photo }}
          recyclingKey={photo}
          style={[styles.photo, { backgroundColor: theme.track }]}
          contentFit="cover"
          onError={onPhotoError}
        />
      </Pressable>
      <View style={[styles.bar, !left && styles.barStart]}>
        {left}
        <Pressable
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={`${name}, ${protein} g protein, ${carbs} g carbs, ${fats} g fat.${onPress ? ' View details' : ''}`}
          disabled={!onPress}
          onPress={onPress}
          style={styles.info}>
          <Text numberOfLines={1} style={[styles.name, { color: theme.text }]}>{name}</Text>
          <View style={styles.macros}>
            <Macro letter="P" grams={protein} />
            <Macro letter="C" grams={carbs} />
            <Macro letter="F" grams={fats} />
          </View>
        </Pressable>
        {right}
      </View>
    </View>
  );
}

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
  card: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden' },
  photo: { width: '100%', height: 180 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, paddingVertical: 6, paddingRight: Spacing.two },
  barStart: { paddingLeft: Spacing.three },
  info: { flex: 1, minHeight: 56, justifyContent: 'center', gap: Spacing.one },
  name: { fontSize: 17, fontFamily: Font.bold },
  macros: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 10 },
  macro: { fontSize: 14, fontFamily: Font.semibold },
});
