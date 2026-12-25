import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { DragList, type DragItem } from '@/components/drag-list';
import { ExercisePicker } from '@/components/exercise-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, type Confirmation } from '@/components/ui/confirm-dialog';
import { IconButton, TextButton } from '@/components/ui/header';
import { Font, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useWorkoutDraft } from '@/hooks/use-workout-draft';
import { useDeleteWorkout, useSaveWorkout } from '@/hooks/use-workouts';
import {
  draftExercise,
  draftKey,
  fromWorkout,
  groupSets,
  serializeDraft,
  type DraftAction,
  type DraftExercise,
  type DraftSet,
  type WorkoutDraft,
} from '@/lib/workout-draft';
import { formatNumber } from '@/lib/format-number';
import type { Database, WorkoutWithData } from '@/types/database';

type Props = {
  initial: WorkoutDraft;
  workout?: WorkoutWithData;
  onStatus: (key: string, dirty: boolean, busy: boolean) => void;
  onCloseNew: () => void;
  onReload: () => void;
  registerSave: (key: string, save: (() => Promise<boolean>) | null) => void;
  savingOnExit: boolean;
};

export function WorkoutEditor({ initial, workout, onStatus, onCloseNew, onReload, registerSave, savingOnExit }: Props) {
  const theme = useTheme();
  const save = useSaveWorkout(initial.workout_date);
  const remove = useDeleteWorkout(initial.workout_date);
  const busy = save.isPending || remove.isPending || savingOnExit;
  const { draft, dirty, edit, dispatch } = useWorkoutDraft(initial, workout, busy);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(initial.exercises[0]?.key ?? null);
  const toggle = useCallback((key: string) => setOpenKey((current) => (current === key ? null : key)), []);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const locked = useRef(false);
  const saving = useRef<Promise<boolean> | null>(null);
  const request = useRef<Database['public']['Functions']['save_workout']['Args'] | null>(null);

  useLayoutEffect(() => { onStatus(initial.key, dirty, busy); }, [initial.key, dirty, busy, onStatus]);
  useLayoutEffect(() => () => onStatus(initial.key, false, false), [initial.key, onStatus]);

  const mutateAsync = save.mutateAsync;
  const handleSave = useCallback((): Promise<boolean> => {
    // Back during a manual save waits for that same request.
    if (saving.current) return saving.current;
    if (locked.current) return Promise.resolve(false);
    if (!dirty) return Promise.resolve(true);
    locked.current = true;
    setError(null);
    async function persist() {
      try {
        const payload = serializeDraft(draft);
        if (!request.current || JSON.stringify(request.current.p_workout) !== JSON.stringify(payload)) {
          request.current = { p_workout: payload, p_save_token: draftKey() };
        }
        const saved = await mutateAsync(request.current);
        dispatch({ type: 'accept', draft: fromWorkout(saved) });
        request.current = null;
        if (!initial.id) onCloseNew();
        return true;
      } catch (cause) {
        setError(errorMessage(cause));
        return false;
      }
    }
    saving.current = persist().finally(() => {
      locked.current = false;
      saving.current = null;
    });
    return saving.current;
  }, [dirty, draft, dispatch, initial.id, mutateAsync, onCloseNew]);

  useLayoutEffect(() => {
    registerSave(initial.key, handleSave);
    return () => registerSave(initial.key, null);
  }, [initial.key, handleSave, registerSave]);

  function confirmDiscard() {
    setConfirmation({
      title: 'Discard changes?', message: 'Your unsaved changes will be removed.', confirmLabel: 'Discard changes',
      onConfirm: () => {
        request.current = null;
        setError(null);
        if (!initial.id) {
          onCloseNew();
          // A previous save may have committed even if its response was lost.
          onReload();
        }
        else {
          if (workout) dispatch({ type: 'accept', draft: fromWorkout(workout) });
          else dispatch({ type: 'reset' });
          onReload();
        }
      },
    });
  }

  function confirmDelete() {
    setConfirmation({
      title: 'Delete workout?', message: `Delete "${draft.name}" and all its saved sets?`, confirmLabel: 'Delete workout',
      onConfirm: async () => {
        if (locked.current || !draft.id) return;
        locked.current = true;
        setError(null);
        try { await remove.mutateAsync(draft.id); }
        catch (cause) { setError(errorMessage(cause)); }
        finally { locked.current = false; }
      },
    });
  }

  const summary = summarize(draft);
  const items: ExerciseItem[] = [];
  for (const exercise of draft.exercises) items.push({ key: exercise.key, dragLabel: exercise.name, exercise });

  function add(exercise: DraftExercise) {
    edit({ type: 'add-exercise', exercise });
    setOpenKey(exercise.key);
  }

  return (
    <View style={styles.editor}>
      <View style={styles.heading}>
        <TextInput
          accessibilityLabel="Workout name"
          placeholder="Workout name"
          placeholderTextColor={theme.textSecondary}
          value={draft.name}
          editable={!busy}
          onChangeText={(name) => edit({ type: 'name', name })}
          style={[styles.name, { color: theme.text }]}
        />
        <Text style={[styles.muted, { color: theme.textSecondary }]}>
          {summary.exercises} exercise{summary.exercises === 1 ? '' : 's'}, {summary.sets} set{summary.sets === 1 ? '' : 's'}, {formatNumber(summary.volume)} lb lifted
        </Text>
      </View>
      {error ? <Text accessibilityRole="alert" style={[styles.error, { color: theme.danger }]}>{error}</Text> : null}
      {items.length === 0 ? (
        <Card><Text style={[styles.muted, { color: theme.textSecondary }]}>No exercises yet. Add one to start logging sets.</Text></Card>
      ) : (
        <DragList
          items={items}
          disabled={busy}
          onMove={(from, to) => edit({ type: 'move-exercise', from, to })}
          renderRow={(item, handle, index) => (
            <ExerciseBlock
              exercise={item.exercise}
              handle={handle}
              first={index === 0}
              last={index === items.length - 1}
              open={item.key === openKey}
              onToggle={toggle}
              edit={edit}
              disabled={busy}
            />
          )}
        />
      )}
      <Button title="Add exercise" variant="secondary" icon="add" disabled={busy} onPress={() => setPickerOpen(true)} />
      <View style={styles.actions}>
        {dirty ? <TextButton title="Discard changes" color={theme.textSecondary} disabled={busy} onPress={confirmDiscard} /> : null}
        {draft.id ? <TextButton title="Delete workout" color={theme.danger} disabled={busy} onPress={confirmDelete} /> : null}
      </View>
      <ExercisePicker visible={pickerOpen} onClose={() => setPickerOpen(false)}
        onSelect={(exercise) => add(draftExercise(exercise))}
        onCreateDraft={(name) => add(draftExercise(name))} />
      <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
    </View>
  );
}

type ExerciseItem = DragItem & { exercise: DraftExercise };

function summarize(draft: WorkoutDraft) {
  let sets = 0;
  let volume = 0;
  for (const exercise of draft.exercises) {
    for (const set of exercise.sets) {
      sets++;
      const reps = Number(set.reps);
      const weight = Number(set.weight.replace(',', '.'));
      if (Number.isFinite(reps) && Number.isFinite(weight)) volume += reps * weight;
    }
  }
  return { exercises: draft.exercises.length, sets, volume: Math.round(volume) };
}

const ExerciseBlock = memo(function ExerciseBlock({ exercise, handle, first, last, open, onToggle, edit, disabled }: {
  exercise: DraftExercise;
  handle: ReactNode;
  first: boolean;
  last: boolean;
  /** Only one exercise is open at a time, so the screen shows the one being done. */
  open: boolean;
  onToggle: (key: string) => void;
  edit: (action: DraftAction) => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  const groups = groupSets(exercise.sets);
  const lastSet = groups[groups.length - 1];
  return (
    <View
      style={[
        { backgroundColor: theme.card, borderTopColor: first ? theme.card : theme.border },
        styles.exercise,
        first && styles.first,
        last && styles.last,
      ]}>
      <View style={styles.exerciseHead}>
        {handle ?? <View style={styles.noHandle} />}
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${exercise.name}, ${exercise.sets.length} sets`}
          onPress={() => onToggle(exercise.key)}
          style={styles.exerciseTitle}>
          <Text numberOfLines={2} style={[styles.exerciseName, { color: theme.text }]}>{exercise.name}</Text>
          <Text style={[styles.count, { color: theme.textSecondary }]}>
            {exercise.sets.length} set{exercise.sets.length === 1 ? '' : 's'}
          </Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={theme.textSecondary} />
        </Pressable>
      </View>
      {open ? (
        <View style={styles.sets}>
          {groups.length > 0 ? (
            <View style={styles.row}>
              <Text style={[styles.colHead, styles.setCol, { color: theme.textSecondary }]}>Set</Text>
              <Text style={[styles.colHead, styles.inputCol, { color: theme.textSecondary }]}>Reps</Text>
              <Text style={[styles.colHead, styles.inputCol, { color: theme.textSecondary }]}>Weight (lb)</Text>
              <View style={styles.buttonCol} />
            </View>
          ) : null}
          {groups.map((group) => (
            <View key={group.parent.key} style={styles.group}>
              <SetRow set={group.parent} number={group.number} exerciseKey={exercise.key} edit={edit} disabled={disabled} />
              {group.drops.map((drop, i) => (
                <DropRow key={drop.key} set={drop} number={group.number} index={i + 1}
                  exerciseKey={exercise.key} edit={edit} disabled={disabled} />
              ))}
            </View>
          ))}
          <View style={styles.addRow}>
            <TextButton title="Add set" disabled={disabled}
              onPress={() => edit({ type: 'add-set', exerciseKey: exercise.key, key: draftKey() })} />
            {lastSet ? (
              <TextButton title="Add drop set" disabled={disabled}
                onPress={() => edit({ type: 'add-dropset', exerciseKey: exercise.key, setKey: lastSet.parent.key, key: draftKey() })} />
            ) : null}
            <View style={styles.flex} />
            <IconButton icon="trash-outline" size={19} color={theme.textSecondary} accessibilityLabel={`Remove ${exercise.name}`} disabled={disabled}
              onPress={() => edit({ type: 'remove-exercise', key: exercise.key })} />
          </View>
        </View>
      ) : null}
    </View>
  );
});

/** A top-level set. Its number is also a button that adds a drop set under this exact set. */
const SetRow = memo(function SetRow({ set, number, exerciseKey, edit, disabled }: {
  set: DraftSet; number: number; exerciseKey: string; edit: (action: DraftAction) => void; disabled: boolean;
}) {
  const theme = useTheme();
  const input = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border }];
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Add dropset to set ${number}`} disabled={disabled}
        onPress={() => edit({ type: 'add-dropset', exerciseKey, setKey: set.key, key: draftKey() })}
        style={[styles.setCol, styles.setButton]}>
        <Text style={[styles.setNumber, { color: theme.text }]}>{number}</Text>
      </Pressable>
      <View style={styles.inputCol}>
        <TextInput accessibilityLabel={`Set ${number} reps`} style={input} keyboardType="number-pad" editable={!disabled} value={set.reps}
          onChangeText={(reps) => edit({ type: 'update-set', exerciseKey, key: set.key, patch: { reps } })} />
      </View>
      <View style={styles.inputCol}>
        <TextInput accessibilityLabel={`Set ${number} weight`} style={input} keyboardType="decimal-pad" editable={!disabled} value={set.weight}
          onChangeText={(weight) => edit({ type: 'update-set', exerciseKey, key: set.key, patch: { weight } })} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove set ${number}`} disabled={disabled}
        onPress={() => edit({ type: 'remove-set', exerciseKey, key: set.key })}
        style={[styles.iconButton, styles.buttonCol]}>
        <Ionicons name="close" size={18} color={theme.textSecondary} />
      </Pressable>
    </View>
  );
});

/** A dropset nested under its set. It has no "add dropset" button: dropsets only attach to a top-level set. */
const DropRow = memo(function DropRow({ set, number, index, exerciseKey, edit, disabled }: {
  set: DraftSet; number: number; index: number; exerciseKey: string; edit: (action: DraftAction) => void; disabled: boolean;
}) {
  const theme = useTheme();
  const input = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border }];
  const name = `Set ${number} drop ${index}`;
  return (
    <View style={styles.row}>
      <Text style={[styles.setCol, styles.dropLabel, { color: theme.tint }]} accessibilityLabel={name}>Drop</Text>
      <View style={styles.inputCol}>
        <TextInput accessibilityLabel={`${name} reps`} style={input} keyboardType="number-pad" editable={!disabled} value={set.reps}
          onChangeText={(reps) => edit({ type: 'update-set', exerciseKey, key: set.key, patch: { reps } })} />
      </View>
      <View style={styles.inputCol}>
        <TextInput accessibilityLabel={`${name} weight`} style={input} keyboardType="decimal-pad" editable={!disabled} value={set.weight}
          onChangeText={(weight) => edit({ type: 'update-set', exerciseKey, key: set.key, patch: { weight } })} />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${name.toLowerCase()}`} disabled={disabled}
        onPress={() => edit({ type: 'remove-set', exerciseKey, key: set.key })}
        style={[styles.iconButton, styles.buttonCol]}>
        <Ionicons name="close" size={18} color={theme.textSecondary} />
      </Pressable>
    </View>
  );
});

function errorMessage(cause: unknown) {
  if (typeof cause === 'object' && cause && 'message' in cause && typeof cause.message === 'string') return cause.message;
  return 'Could not save changes. Your draft is still here. Please try again.';
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  editor: { gap: 12 },
  heading: { paddingHorizontal: 4 },
  name: { minHeight: 44, fontSize: 24, fontFamily: Font.bold, letterSpacing: -0.4, padding: 0 },
  error: { fontFamily: Font.semibold, paddingHorizontal: Spacing.two },
  muted: { fontSize: 14, fontFamily: Font.medium },
  exercise: { borderTopWidth: 1 },
  first: { borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg },
  last: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg },
  exerciseHead: { flexDirection: 'row', alignItems: 'center', paddingRight: 16 },
  noHandle: { width: 44 },
  exerciseTitle: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8 },
  exerciseName: { flex: 1, fontSize: 16, fontFamily: Font.bold },
  count: { fontSize: 14, fontFamily: Font.medium },
  sets: { paddingLeft: 14, paddingRight: 8, paddingBottom: 8, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  group: { gap: 8 },
  colHead: { fontSize: 13, fontFamily: Font.medium, textAlign: 'center' },
  setCol: { width: 44 },
  setButton: { height: 46, alignItems: 'center', justifyContent: 'center' },
  setNumber: { fontSize: 17, fontFamily: Font.bold },
  dropLabel: { fontSize: 14, fontFamily: Font.bold, textAlign: 'center' },
  inputCol: { flex: 1 },
  buttonCol: { width: 40 },
  input: {
    minHeight: 46,
    borderRadius: Radius.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.two,
    paddingVertical: 0,
    fontSize: 17,
    fontFamily: Font.bold,
    textAlign: 'center',
  },
  iconButton: { height: 44, alignItems: 'center', justifyContent: 'center' },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingLeft: 10 },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 28 },
});
