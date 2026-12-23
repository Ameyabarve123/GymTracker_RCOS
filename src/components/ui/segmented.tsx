import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Font, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** A row of choices where one is always selected. */
export function Segmented<T extends string>({ label, options, value, onChange, disabled }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const theme = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.wrap, { backgroundColor: theme.track }]}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[styles.item, active && { backgroundColor: theme.card }]}>
            <Text numberOfLines={1} style={[styles.text, { color: active ? theme.text : theme.textSecondary }]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', padding: 4, borderRadius: Radius.md },
  item: { flex: 1, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 14, fontFamily: Font.bold },
});
