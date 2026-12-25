import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { TextField } from '@/components/ui/text-field';
import { Font, Radius } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatNumber } from '@/lib/format-number';
import { DETAIL_FIELDS, roundOne, type DetailText, type NutritionDetails } from '@/lib/nutrition-details';

/** The rest of the label, folded away until it is wanted. Label scans open it. */
export function NutrientFields({ text, onChange, open, onToggle }: {
  text: DetailText;
  onChange: (next: DetailText) => void;
  open: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  return (
    <View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.toggle}>
        <Text style={[styles.toggleText, { color: theme.tint }]}>{open ? 'Fewer nutrients' : 'More nutrients'}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.tint} />
      </Pressable>
      {open ? (
        <View style={styles.list}>
          <TextField
            label="Serving size"
            placeholder="e.g. 2/3 cup (55g)"
            value={text.serving_size ?? ''}
            onChangeText={(value) => onChange({ ...text, serving_size: value })}
          />
          {DETAIL_FIELDS.map(({ key, label, unit }) => (
            <View key={key} style={[styles.row, { borderBottomColor: theme.border }]}>
              <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
              <TextInput
                accessibilityLabel={`${label} (${unit})`}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={theme.textSecondary}
                value={text[key] ?? ''}
                onChangeText={(value) => onChange({ ...text, [key]: value })}
                style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              />
              <Text style={[styles.unit, { color: theme.textSecondary }]}>{unit}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Read-only list of the nutrients that are known. `quantity` turns "per one" into what was eaten. */
export function NutrientList({ details, quantity = 1 }: { details: NutritionDetails | undefined; quantity?: number }) {
  const theme = useTheme();
  if (!details) return null;
  const rows = [];
  for (const { key, label, unit } of DETAIL_FIELDS) {
    const value = details[key];
    if (value === undefined || value === null) continue;
    rows.push(
      <View key={key} style={[styles.row, { borderBottomColor: theme.border }]}>
        <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.amount, { color: theme.textSecondary }]}>{formatNumber(roundOne(value * quantity))} {unit}</Text>
      </View>,
    );
  }
  if (rows.length === 0 && !details.serving_size) return null;
  return (
    <View>
      {details.serving_size ? (
        <Text style={[styles.serving, { color: theme.textSecondary }]}>Serving size: {details.serving_size}</Text>
      ) : null}
      {rows}
    </View>
  );
}

const styles = StyleSheet.create({
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 },
  toggleText: { fontSize: 15, fontFamily: Font.bold },
  list: { gap: 4 },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { flex: 1, fontSize: 15, fontFamily: Font.medium },
  input: { width: 84, minHeight: 40, borderRadius: Radius.sm, textAlign: 'center', fontSize: 15, fontFamily: Font.bold, padding: 0 },
  unit: { width: 34, fontSize: 13, fontFamily: Font.medium },
  amount: { fontSize: 15, fontFamily: Font.semibold },
  serving: { fontSize: 13, fontFamily: Font.medium, paddingVertical: 6 },
});
