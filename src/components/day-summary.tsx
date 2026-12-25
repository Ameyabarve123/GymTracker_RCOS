import { StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { Font } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatNumber } from '@/lib/format-number';
import type { MacroTotals } from '@/lib/nutrition-cache';

/** Calories left today, with the three macros below. `children` is an optional button. */
export function DaySummary({ totals, goals, children }: { totals: MacroTotals; goals: MacroTotals; children?: ReactNode }) {
  const theme = useTheme();
  const eaten = Math.round(totals.calories);
  const left = goals.calories - eaten;
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Text style={[styles.unit, { color: theme.text }]}>
          <Text style={styles.big}>{formatNumber(Math.abs(left))}</Text>
          {left < 0 ? '  kcal over' : '  kcal left'}
        </Text>
        <Text style={[styles.of, { color: theme.textSecondary }]}>
          {formatNumber(eaten)} of {formatNumber(goals.calories)}
        </Text>
      </View>
      <Bar value={totals.calories} goal={goals.calories} color={left < 0 ? theme.danger : theme.tint} height={10} />
      <View style={styles.macros}>
        <Macro label="Protein" value={totals.protein} goal={goals.protein} color={theme.tint} />
        <Macro label="Carbs" value={totals.carbs} goal={goals.carbs} color={theme.carbs} />
        <Macro label="Fats" value={totals.fats} goal={goals.fats} color={theme.fats} />
      </View>
      {children}
    </Card>
  );
}

function Macro({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
  const theme = useTheme();
  return (
    <View style={styles.macro} accessible accessibilityLabel={`${label}: ${Math.round(value)} of ${goal} grams`}>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.value, { color: theme.text }]}>
        {Math.round(value)}
        <Text style={[styles.label, { color: theme.textSecondary }]}> / {goal} g</Text>
      </Text>
      <Bar value={value} goal={goal} color={color} height={4} />
    </View>
  );
}

function Bar({ value, goal, color, height }: { value: number; goal: number; color: string; height: number }) {
  const theme = useTheme();
  const percent = goal > 0 ? Math.min(100, Math.max(0, (value / goal) * 100)) : 0;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: theme.track, overflow: 'hidden' }}>
      <View style={{ height, borderRadius: height / 2, backgroundColor: color, width: `${percent}%` }} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 20, gap: 16 },
  top: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4 },
  big: { fontSize: 44, fontFamily: Font.bold, letterSpacing: -1.5 },
  unit: { fontSize: 16, fontFamily: Font.semibold },
  of: { fontSize: 13, fontFamily: Font.medium, paddingBottom: 8 },
  macros: { flexDirection: 'row', gap: 16 },
  macro: { flex: 1, gap: 6 },
  label: { fontSize: 13, fontFamily: Font.medium },
  value: { fontSize: 15, fontFamily: Font.bold },
});
