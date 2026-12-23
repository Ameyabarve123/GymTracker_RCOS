import Ionicons from '@expo/vector-icons/Ionicons';
import { addDays } from 'date-fns/addDays';
import { addMonths } from 'date-fns/addMonths';
import { endOfMonth } from 'date-fns/endOfMonth';
import { format } from 'date-fns/format';
import { startOfMonth } from 'date-fns/startOfMonth';
import { startOfWeek } from 'date-fns/startOfWeek';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { DateData } from 'react-native-calendars';
import Calendar from 'react-native-calendars/src/calendar';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader, TextButton } from '@/components/ui/header';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Font, Spacing } from '@/constants/theme';
import { usePresets } from '@/hooks/use-presets';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { usePrefetchWorkoutDates, useWorkoutDates, useWorkoutDay } from '@/hooks/use-workouts';
import { dateFromKey, formatDateInput, parseDateInput, toDateKey } from '@/lib/date';

export default function WorkoutsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = useToday();

  const [calendarOpen, setCalendarOpen] = useState(false);
  const [month, setMonth] = useState(() => new Date());
  // Changing this rebuilds the calendar on another month. Swiping must not, or each swipe
  // would draw the month twice.
  const [jump, setJump] = useState(() => ({ monthKey: toDateKey(startOfMonth(new Date())), count: 0 }));
  const [dateInput, setDateInput] = useState('');
  const [dateError, setDateError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState(today);
  const enteredDate = parseDateInput(dateInput);
  const fromKey = toDateKey(startOfMonth(month));
  const toKey = toDateKey(endOfMonth(month));

  const workoutDates = useWorkoutDates(fromKey, toKey);
  const todayWorkouts = useWorkoutDay(today);
  const presets = usePresets();
  const weekStart = startOfWeek(dateFromKey(today));
  const weekDates = useWorkoutDates(toDateKey(weekStart), toDateKey(addDays(weekStart, 6)));
  const { refreshing, onRefresh } = usePullRefresh(() =>
    Promise.all([workoutDates.refetch(), weekDates.refetch(), todayWorkouts.refetch(), presets.refetch()])
  );
  const prefetchDates = usePrefetchWorkoutDates();
  const monthLoaded = workoutDates.isSuccess;
  useEffect(() => {
    // Wait for the visible month, then get its neighbours ready for a swipe.
    if (!monthLoaded || !calendarOpen) return;
    const first = dateFromKey(fromKey);
    for (const offset of [-1, 1]) {
      const neighbour = addMonths(first, offset);
      prefetchDates(toDateKey(neighbour), toDateKey(endOfMonth(neighbour)));
    }
  }, [monthLoaded, calendarOpen, fromKey, prefetchDates]);
  const todayWorkout = todayWorkouts.data?.[0];
  const trained = new Set(weekDates.data ?? []);
  const week = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = addDays(weekStart, offset);
    week.push({ date, key: toDateKey(date) });
  }

  // "Bench press, Squat and 2 more"
  const names: string[] = [];
  for (const exercise of todayWorkout?.workout_exercises ?? []) names.push(exercise.exercise?.name ?? 'Exercise');
  let summary = 'Pick a routine below, or start from scratch.';
  if (todayWorkout) summary = names.length > 0 ? names.slice(0, 3).join(', ') : 'No exercises yet';
  if (names.length > 3) summary += ` and ${names.length - 3} more`;

  const markedDates: Record<string, { customStyles: { container: object; text: object } }> = {};
  const mark = (key: string, bg: string, fg: string) => {
    markedDates[key] = {
      customStyles: { container: { backgroundColor: bg, borderRadius: 12 }, text: { color: fg, fontFamily: Font.semibold } },
    };
  };
  for (const date of workoutDates.data ?? []) mark(date, theme.tintSoft, theme.tint);
  if (selectedDate !== today) mark(selectedDate, theme.track, theme.text);
  mark(today, theme.tint, theme.onTint);

  function showMonth(date: Date) {
    const first = startOfMonth(date);
    setMonth(first);
    setJump((previous) => ({ monthKey: toDateKey(first), count: previous.count + 1 }));
  }

  function showEnteredDate() {
    const date = parseDateInput(dateInput);
    if (!date) {
      setDateError('Enter a valid date, like May 25 2023, 5/25/2023, or 05 30 05.');
      return;
    }
    setDateError(null);
    setDateInput(formatDateInput(date));
    setSelectedDate(toDateKey(date));
    showMonth(date);
  }

  function showToday() {
    const now = new Date();
    showMonth(now);
    setSelectedDate(toDateKey(now));
    setDateInput('');
    setDateError(null);
  }

  return (
    <Screen header={<PageHeader title="Workouts" />} tabBar refreshing={refreshing} onRefresh={onRefresh}>
      <Card style={styles.week}>
        <View style={styles.between}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{calendarOpen ? 'Calendar' : 'This week'}</Text>
          <TextButton
            title={calendarOpen ? 'Show week' : 'Full calendar'}
            onPress={() => setCalendarOpen((open) => !open)}
          />
        </View>
        {calendarOpen ? (
          <>
            <Calendar
              key={`${theme.background}-${jump.count}`}
              initialDate={jump.monthKey}
              markingType="custom"
              markedDates={markedDates}
              enableSwipeMonths
              onDayPress={(day: DateData) => {
                setSelectedDate(day.dateString);
                router.push(`/workout/${day.dateString}`);
              }}
              onMonthChange={(m: DateData) => setMonth((previous) =>
                previous.getFullYear() === m.year && previous.getMonth() === m.month - 1
                  ? previous : parseDateInput(`${m.dateString.slice(0, 7)}-01`) ?? previous
              )}
              theme={{
                calendarBackground: theme.card,
                monthTextColor: theme.text,
                dayTextColor: theme.text,
                textDisabledColor: theme.textSecondary,
                todayTextColor: theme.onTint,
                arrowColor: theme.text,
                textSectionTitleColor: theme.textSecondary,
                textDayFontFamily: Font.semibold,
                textMonthFontFamily: Font.bold,
                textDayHeaderFontFamily: Font.semibold,
                textMonthFontSize: 16,
                textDayFontSize: 14,
              }}
            />
            <View style={styles.legend}>
              <Legend color={theme.tintSoft} label="Trained" />
              <Legend color={theme.tint} label="Today" />
            </View>
            <View style={styles.find}>
              <TextField
                label="Go to a date"
                accessibilityLabel="Workout date, for example May 25 2023"
                placeholder="May 25 2023"
                hint={enteredDate ? `Recognized as ${formatDateInput(enteredDate)}` : 'Try May 25 2023 or MM DD YY. Two-digit years mean 2000–2099.'}
                value={dateInput}
                clearLabel="Clear date"
                onClear={() => { setDateInput(''); setDateError(null); }}
                autoCorrect={false}
                autoCapitalize="none"
                returnKeyType="go"
                onChangeText={(value) => { setDateInput(value); setDateError(null); }}
                onSubmitEditing={showEnteredDate}
              />
              {dateError ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{dateError}</Text> : null}
              <View style={styles.findRow}>
                <View style={styles.flex}><Button title="Show date" size="sm" onPress={showEnteredDate} /></View>
                <View style={styles.flex}><Button title="Back to today" size="sm" variant="secondary" onPress={showToday} /></View>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.days}>
            {week.map(({ date, key }) => {
              const isToday = key === today;
              const done = trained.has(key);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={`${format(date, 'EEEE d MMMM')}${done ? ', trained' : ''}${isToday ? ', today' : ''}`}
                  onPress={() => router.push(`/workout/${key}`)}
                  style={styles.day}>
                  <Text style={[styles.dayLetter, { color: theme.textSecondary }]}>{format(date, 'EEEEE')}</Text>
                  <View
                    style={[
                      styles.dayBox,
                      done && { backgroundColor: theme.tintSoft },
                      isToday && { borderColor: theme.tint },
                      isToday && done && { backgroundColor: theme.tint },
                    ]}>
                    <Text style={[styles.dayNumber, { color: isToday && done ? theme.onTint : done || isToday ? theme.tint : theme.text }]}>
                      {format(date, 'd')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>

      <Card style={styles.today}>
        <View>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>Today</Text>
          <Text numberOfLines={1} style={[styles.todayName, { color: theme.text }]}>{todayWorkout?.name ?? 'No workout yet'}</Text>
          <Text style={[styles.muted, { color: theme.textSecondary }]}>{summary}</Text>
        </View>
        <Button title={todayWorkout ? 'Open workout' : 'Start workout'} onPress={() => router.push(`/workout/${today}`)} />
      </Card>

      <View style={[styles.between, styles.routinesHead]}>
        <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>Your routines</Text>
        <TextButton title="Manage" onPress={() => router.push('/presets')} />
      </View>
      <Card style={styles.routines}>
        {(presets.data ?? []).length === 0 ? (
          <Text style={[styles.muted, styles.noRoutines, { color: theme.textSecondary }]}>
            {presets.isPending ? 'Loading…' : 'Save a routine like Push, Pull or Legs to start workouts faster.'}
          </Text>
        ) : null}
        {(presets.data ?? []).map((preset, index) => (
          <Pressable
            key={preset.id}
            accessibilityRole="button"
            accessibilityLabel={`Start ${preset.name}, ${preset.preset_exercises.length} exercises`}
            onPress={() => router.push({ pathname: '/workout/[date]', params: { date: today, preset: preset.id } })}
            style={[styles.routine, index > 0 && { borderTopWidth: 1, borderTopColor: theme.border }]}>
            <Text numberOfLines={1} style={[styles.routineName, { color: theme.text }]}>{preset.name}</Text>
            <Text style={[styles.muted, { color: theme.textSecondary }]}>
              {preset.preset_exercises.length} exercise{preset.preset_exercises.length === 1 ? '' : 's'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={theme.textSecondary} />
          </Pressable>
        ))}
      </Card>
    </Screen>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const theme = useTheme();
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={[styles.legendText, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 17, fontFamily: Font.bold },
  muted: { fontSize: 14, lineHeight: 20, fontFamily: Font.medium },
  week: { paddingTop: 8, paddingBottom: 18, gap: 6 },
  days: { flexDirection: 'row' },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  dayLetter: { fontSize: 13, fontFamily: Font.medium },
  dayBox: { width: 40, height: 44, borderRadius: 13, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dayNumber: { fontSize: 16, fontFamily: Font.bold },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: 14 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendSwatch: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 12, fontFamily: Font.semibold },
  find: { gap: 10, marginTop: 8 },
  findRow: { flexDirection: 'row', gap: Spacing.two },
  error: { fontFamily: Font.medium },
  today: { padding: 20, gap: 16 },
  todayName: { fontSize: 22, fontFamily: Font.bold, letterSpacing: -0.3, marginVertical: 2 },
  routinesHead: { paddingHorizontal: 4, marginBottom: -10 },
  routines: { paddingVertical: 2, paddingHorizontal: 18, gap: 0 },
  noRoutines: { paddingVertical: 16 },
  routine: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8 },
  routineName: { flex: 1, fontSize: 16, fontFamily: Font.bold },
});
