import { format } from 'date-fns/format';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DaySummary } from '@/components/day-summary';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader, TextButton } from '@/components/ui/header';
import { Screen } from '@/components/ui/screen';
import { Font, Spacing } from '@/constants/theme';
import { useDailyLog } from '@/hooks/use-nutrition';
import { useGoals, useProfile } from '@/hooks/use-profile';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { useWorkoutDay } from '@/hooks/use-workouts';
import { dateFromKey } from '@/lib/date';
import { formatNumber } from '@/lib/format-number';
import { quantityOf } from '@/lib/nutrition-cache';
import { workoutTotals } from '@/lib/workout-stats';

const NO_TOTALS = { calories: 0, protein: 0, carbs: 0, fats: 0 };
const SHOWN_MEALS = 4;

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = useToday();

  const profile = useProfile();
  const goals = useGoals();
  const dailyLog = useDailyLog(today);
  const workoutDay = useWorkoutDay(today);
  const { refreshing, onRefresh } = usePullRefresh(() =>
    Promise.all([profile.refetch(), dailyLog.refetch(), workoutDay.refetch()])
  );

  const meals = dailyLog.data?.meals ?? [];
  const workouts = workoutDay.data ?? [];
  const lifted = workoutTotals(workouts);
  const streak = profile.data?.current_streak ?? 0;

  const header = (
    <PageHeader
      eyebrow={format(dateFromKey(today), 'EEEE, d MMMM')}
      title="Today"
      right={streak > 0 ? <Text style={[styles.streak, { color: theme.tint }]}>{streak} day streak</Text> : null}
    />
  );

  return (
    <Screen header={header} tabBar refreshing={refreshing} onRefresh={onRefresh}>
      <DaySummary totals={dailyLog.data?.totals ?? NO_TOTALS} goals={goals}>
        <Button title="Log a meal" onPress={() => router.push('/add-meal')} />
      </DaySummary>

      <Card style={styles.workout}>
        <View style={styles.flex}>
          <Text numberOfLines={1} style={[styles.workoutName, { color: theme.text }]}>{workouts[0]?.name ?? 'Workout'}</Text>
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {workouts.length > 0
              ? `${lifted.exercises} exercise${lifted.exercises === 1 ? '' : 's'}, ${formatNumber(lifted.volume)} lb`
              : 'Nothing logged today'}
          </Text>
        </View>
        <Button
          title={workouts.length > 0 ? 'Open' : 'Start'}
          accessibilityLabel={workouts.length > 0 ? "Open today's workout" : 'Start a workout'}
          variant="secondary"
          size="sm"
          fullWidth={false}
          onPress={() => router.push(`/workout/${today}`)}
        />
      </Card>

      <View style={styles.eaten}>
        <View style={styles.between}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, { color: theme.text }]}>Eaten today</Text>
          {meals.length > 0 ? <TextButton title="See all" onPress={() => router.navigate('/nutrition')} /> : null}
        </View>
        {meals.length === 0 ? (
          <Text style={[styles.meta, { color: theme.textSecondary }]}>
            {dailyLog.isPending ? 'Loading…' : 'Meals you log today will show up here.'}
          </Text>
        ) : null}
        {meals.slice(0, SHOWN_MEALS).map((meal, index) => {
          const quantity = quantityOf(meal);
          return (
            <Pressable
              key={meal.id}
              accessibilityRole="button"
              onPress={() => router.navigate('/nutrition')}
              style={[styles.meal, index > 0 && { borderTopWidth: 1, borderTopColor: theme.border }]}>
              <Text numberOfLines={1} style={[styles.mealName, { color: theme.text }]}>
                {quantity > 1 ? `${meal.name} × ${quantity}` : meal.name}
              </Text>
              <Text style={[styles.mealKcal, { color: theme.textSecondary }]}>{formatNumber(meal.calories * quantity)} kcal</Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streak: { fontSize: 14, fontFamily: Font.bold, paddingBottom: 8 },
  workout: { flexDirection: 'row', alignItems: 'center', paddingLeft: 20, gap: 12 },
  workoutName: { fontSize: 17, fontFamily: Font.bold },
  meta: { fontSize: 14, fontFamily: Font.medium, marginTop: 2 },
  eaten: { paddingHorizontal: Spacing.one },
  sectionTitle: { fontSize: 17, fontFamily: Font.bold },
  meal: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  mealName: { flex: 1, fontSize: 15, fontFamily: Font.semibold },
  mealKcal: { fontSize: 15, fontFamily: Font.medium },
});
