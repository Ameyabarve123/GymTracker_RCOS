import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns/format';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/header';
import { Screen } from '@/components/ui/screen';
import { TextField } from '@/components/ui/text-field';
import { Colors, Font, Radius, SCHEMES } from '@/constants/theme';
import { useProfile, useUpdateProfile } from '@/hooks/use-profile';
import { usePullRefresh } from '@/hooks/use-pull-refresh';
import { useTheme } from '@/hooks/use-theme';
import { useAuth } from '@/lib/auth';
import { setColorScheme, useColorScheme } from '@/lib/color-scheme';
import type { Profile } from '@/types/database';

export default function ProfileScreen() {
  const theme = useTheme();
  const { signOut } = useAuth();
  const profile = useProfile();
  const updateProfile = useUpdateProfile();
  const { refreshing, onRefresh } = usePullRefresh(profile.refetch);

  const [username, setUsername] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [calorieGoal, setCalorieGoal] = useState('');
  const [proteinGoal, setProteinGoal] = useState('');
  const [carbsGoal, setCarbsGoal] = useState('');
  const [fatsGoal, setFatsGoal] = useState('');

  // Copy saved values into the form when they change (adjust-state-during-render). Only fields that
  // really changed are copied, so a background update of the streak cannot wipe unsaved edits.
  const [loaded, setLoaded] = useState<Profile | null>(null);
  const server = profile.data;
  if (server && server !== loaded) {
    setLoaded(server);
    if (server.username !== loaded?.username) setUsername(server.username);
    if (server.is_private !== loaded?.is_private) setIsPrivate(server.is_private);
    if (server.calorie_goal !== loaded?.calorie_goal) setCalorieGoal(String(server.calorie_goal));
    if (server.protein_goal !== loaded?.protein_goal) setProteinGoal(String(server.protein_goal));
    if (server.carbs_goal !== loaded?.carbs_goal) setCarbsGoal(String(server.carbs_goal));
    if (server.fats_goal !== loaded?.fats_goal) setFatsGoal(String(server.fats_goal));
  }

  function handleSave() {
    updateProfile.mutate(
      {
        username: username.trim(),
        is_private: isPrivate,
        calorie_goal: Number(calorieGoal) || 0,
        protein_goal: Number(proteinGoal) || 0,
        carbs_goal: Number(carbsGoal) || 0,
        fats_goal: Number(fatsGoal) || 0,
      },
      {
        onSuccess: () => Alert.alert('Saved', 'Your profile has been updated.'),
        onError: (err) => Alert.alert('Could not save', err instanceof Error ? err.message : 'Something went wrong.'),
      },
    );
  }

  function confirmSignOut() {
    Alert.alert('Sign out', 'Are you sure you want to sign out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => signOut() },
    ]);
  }

  const since = server?.created_at ? format(new Date(server.created_at), 'MMMM yyyy') : null;
  const changed = !!server && (
    username.trim() !== server.username ||
    isPrivate !== server.is_private ||
    Number(calorieGoal) !== server.calorie_goal ||
    Number(proteinGoal) !== server.protein_goal ||
    Number(carbsGoal) !== server.carbs_goal ||
    Number(fatsGoal) !== server.fats_goal
  );

  return (
    <Screen
      header={<PageHeader title="Profile" />}
      tabBar
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={changed ? (
        <View style={[styles.saveBar, { backgroundColor: theme.card, borderTopColor: theme.border }]}>
          <Button title="Save changes" loading={updateProfile.isPending} onPress={handleSave} />
        </View>
      ) : undefined}>
      <Card style={styles.identity}>
        <View>
          <Text numberOfLines={1} style={[styles.username, { color: theme.text }]}>{server?.username ?? '…'}</Text>
          {since ? <Text style={[styles.muted, { color: theme.textSecondary }]}>Member since {since}</Text> : null}
        </View>
        <View style={[styles.streaks, { borderTopColor: theme.border }]}>
          <Streak label="Current streak" days={server?.current_streak ?? 0} />
          <Streak label="Longest streak" days={server?.longest_streak ?? 0} />
        </View>
      </Card>

      <Heading>Daily goals</Heading>
      <Card style={styles.rows}>
        <GoalRow label="Calories" unit="kcal" value={calorieGoal} onChange={setCalorieGoal} first />
        <GoalRow label="Protein" unit="g" value={proteinGoal} onChange={setProteinGoal} />
        <GoalRow label="Carbs" unit="g" value={carbsGoal} onChange={setCarbsGoal} />
        <GoalRow label="Fats" unit="g" value={fatsGoal} onChange={setFatsGoal} />
      </Card>

      <Heading>Color scheme</Heading>
      <SchemePicker />

      <Heading>Account</Heading>
      <Card style={styles.rows}>
        <View style={styles.nameField}>
          <TextField label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} />
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: isPrivate }}
          accessibilityHint={isPrivate ? 'Only you can see your stats' : 'Others can find your profile'}
          onPress={() => setIsPrivate((on) => !on)}
          style={[styles.row, { borderTopWidth: 1, borderTopColor: theme.border }]}>
          <Text style={[styles.rowLabel, { color: theme.text }]}>Private profile</Text>
          <Switch
            value={isPrivate}
            onValueChange={setIsPrivate}
            trackColor={{ true: theme.tint, false: theme.muted }}
            thumbColor="#FFFFFF"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={confirmSignOut}
          style={[styles.row, { borderTopWidth: 1, borderTopColor: theme.border }]}>
          <Text style={[styles.rowLabel, { color: theme.danger }]}>Sign out</Text>
        </Pressable>
      </Card>
    </Screen>
  );
}

function Heading({ children }: { children: string }) {
  const theme = useTheme();
  return <Text accessibilityRole="header" style={[styles.heading, { color: theme.textSecondary }]}>{children}</Text>;
}

function Streak({ label, days }: { label: string; days: number }) {
  const theme = useTheme();
  return (
    <View style={styles.flex}>
      <Text style={[styles.streak, { color: theme.text }]}>{days} day{days === 1 ? '' : 's'}</Text>
      <Text style={[styles.muted, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

/** Each choice is a tiny preview in its own colors. Tapping one changes the whole app at once. */
function SchemePicker() {
  const theme = useTheme();
  const { scheme } = useColorScheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Color scheme" style={styles.schemes}>
      {SCHEMES.map(({ key, label }) => {
        const colors = Colors[key];
        const active = key === scheme;
        return (
          <Pressable
            key={key}
            accessibilityRole="radio"
            accessibilityLabel={label}
            accessibilityState={{ selected: active }}
            onPress={() => setColorScheme(key)}
            style={[styles.scheme, { backgroundColor: theme.card, borderColor: active ? theme.tint : theme.card }]}>
            <View style={[styles.preview, { backgroundColor: colors.background, borderColor: theme.border }]}>
              <View style={[styles.previewCard, { backgroundColor: colors.card }]}>
                <View style={[styles.previewLine, { backgroundColor: colors.text }]} />
                <View style={[styles.previewButton, { backgroundColor: colors.tint }]} />
              </View>
            </View>
            <View style={styles.schemeName}>
              <Text style={[styles.schemeLabel, { color: theme.text }]}>{label}</Text>
              {active ? <Ionicons name="checkmark-circle" size={18} color={theme.tint} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function GoalRow({ label, unit, value, onChange, first }: {
  label: string; unit: string; value: string; onChange: (v: string) => void; first?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.row, !first && { borderTopWidth: 1, borderTopColor: theme.border }]}>
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
      <TextInput
        accessibilityLabel={`${label} goal in ${unit}`}
        keyboardType="number-pad"
        value={value}
        onChangeText={onChange}
        style={[styles.goalInput, { color: theme.text, backgroundColor: theme.backgroundElement }]}
      />
      <Text style={[styles.unit, { color: theme.textSecondary }]}>{unit}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  identity: { padding: 20, gap: 16 },
  username: { fontSize: 20, fontFamily: Font.bold },
  muted: { fontSize: 14, fontFamily: Font.medium, marginTop: 2 },
  streaks: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 14 },
  streak: { fontSize: 22, fontFamily: Font.bold },
  heading: { fontSize: 15, fontFamily: Font.bold, paddingHorizontal: 4, marginTop: 6, marginBottom: -4 },
  rows: { paddingVertical: 2, paddingHorizontal: 18, gap: 0 },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 16, fontFamily: Font.semibold },
  goalInput: { width: 88, minHeight: 42, borderRadius: Radius.sm, textAlign: 'center', fontSize: 16, fontFamily: Font.bold, padding: 0 },
  unit: { width: 34, fontSize: 14, fontFamily: Font.medium },
  nameField: { paddingVertical: 14 },
  schemes: { flexDirection: 'row', gap: 10 },
  scheme: { flex: 1, borderRadius: Radius.lg, borderWidth: 2, padding: 8, gap: 8 },
  preview: { height: 64, borderRadius: Radius.sm, borderWidth: 1, padding: 8 },
  previewCard: { flex: 1, borderRadius: 8, padding: 8, justifyContent: 'space-between' },
  previewLine: { height: 5, width: '60%', borderRadius: 3 },
  previewButton: { height: 12, borderRadius: 5 },
  schemeName: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  schemeLabel: { fontSize: 14, fontFamily: Font.bold },
  saveBar: { borderTopWidth: 1, paddingHorizontal: 20, paddingVertical: 12 },
});
