import Ionicons from '@expo/vector-icons/Ionicons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Font, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Large left-aligned title for the main tabs, with one optional action on the right. */
export function PageHeader({ title, eyebrow, right }: { title: string; eyebrow?: string; right?: ReactNode }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.page, { paddingTop: insets.top + Spacing.three }]}>
      <View style={styles.flex}>
        {eyebrow ? <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.pageTitle, { color: theme.text }]}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

/** Centered title with a back button, for screens opened on top of the tabs. */
export function BarHeader({ title, subtitle, icon = 'arrow-back', backLabel = 'Back', onBack, right }: {
  title: string;
  subtitle?: string;
  icon?: 'arrow-back' | 'close';
  backLabel?: string;
  onBack: () => void;
  right?: ReactNode;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + Spacing.two }]}>
      <View style={styles.side}>
        <IconButton icon={icon} accessibilityLabel={backLabel} onPress={onBack} />
      </View>
      <View style={styles.center}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.barTitle, { color: theme.text }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={1} style={[styles.subtitle, { color: theme.textSecondary }]}>{subtitle}</Text> : null}
      </View>
      <View style={[styles.side, styles.right]}>{right}</View>
    </View>
  );
}

/** A 44px icon with no background, for quiet actions. */
export function IconButton({ icon, accessibilityLabel, onPress, color, disabled, size = 24 }: {
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
  size?: number;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.icon, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Ionicons name={icon} size={size} color={color ?? theme.text} />
    </Pressable>
  );
}

/** Text in the main color that acts as a small button ("See all"). */
export function TextButton({ title, onPress, color, disabled }: {
  title: string;
  onPress: () => void;
  color?: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.textButton, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}>
      <Text style={[styles.textButtonLabel, { color: color ?? theme.tint }]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.three + 4,
    paddingBottom: Spacing.one,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.two,
  },
  eyebrow: { fontSize: 14, fontFamily: Font.medium },
  pageTitle: { fontSize: 30, lineHeight: 38, fontFamily: Font.bold, letterSpacing: -0.6 },
  bar: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.two,
    paddingBottom: Spacing.one,
    flexDirection: 'row',
    alignItems: 'center',
  },
  side: { width: 76, minHeight: 44, justifyContent: 'center' },
  right: { alignItems: 'flex-end', paddingRight: Spacing.two },
  center: { flex: 1, alignItems: 'center' },
  barTitle: { fontSize: 17, fontFamily: Font.bold },
  subtitle: { fontSize: 13, fontFamily: Font.medium },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  textButton: { minHeight: 44, justifyContent: 'center' },
  textButtonLabel: { fontSize: 15, fontFamily: Font.bold },
});
