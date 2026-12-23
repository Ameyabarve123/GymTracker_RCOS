import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Font, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const MAX_QUANTITY = 99;

/** Minus, amount, plus. With `removes`, the minus becomes a trash can at 1. */
export function Stepper({ name, value, onChange, removes = false }: {
  name: string;
  value: number;
  /** Receives the new amount; 0 means remove. */
  onChange: (next: number) => void;
  removes?: boolean;
}) {
  const theme = useTheme();
  const last = value <= 1;
  return (
    <View style={[styles.wrap, { backgroundColor: theme.tintSoft }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={last ? `Remove ${name}` : `One less ${name}`}
        onPress={() => onChange(value - 1)}
        style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}>
        <Ionicons name={last && removes ? 'trash-outline' : 'remove'} size={18} color={theme.tint} />
      </Pressable>
      <Text accessibilityLabel={`${value} ${name}`} accessibilityLiveRegion="polite" style={[styles.value, { color: theme.text }]}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`One more ${name}`}
        accessibilityState={{ disabled: value >= MAX_QUANTITY }}
        disabled={value >= MAX_QUANTITY}
        onPress={() => onChange(value + 1)}
        style={({ pressed }) => [styles.button, { opacity: value >= MAX_QUANTITY ? 0.3 : pressed ? 0.5 : 1 }]}>
        <Ionicons name="add" size={18} color={theme.tint} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: Radius.md },
  button: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 22, textAlign: 'center', fontSize: 16, fontFamily: Font.bold },
});
