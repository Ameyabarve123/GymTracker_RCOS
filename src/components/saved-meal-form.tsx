import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { SavedMealEdits } from '@/components/saved-meal-detail';
import { NutrientFields } from '@/components/nutrient-fields';
import { TextField } from '@/components/ui/text-field';
import { Font, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { detailsToText, hasDetails, textToDetails, type DetailText } from '@/lib/nutrition-details';
import { chooseLabelSource, describeScan, scanLabelPhoto, type LabelSource } from '@/lib/label-scan';

const toInt = (text: string) => Math.max(0, Math.round(Number(text.replace(',', '.')) || 0));

/** Bottom-sheet form to create a new saved-meal template (name, macros, optional photo). */
export function SavedMealFormModal({ visible, busy, onCreate, onClose }: {
  visible: boolean;
  busy?: boolean;
  onCreate: (meal: SavedMealEdits) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [name, setName] = useState('');
  const [calories, setCalories] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fats, setFats] = useState('');
  const [details, setDetails] = useState<DetailText>({});
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  // Clear the form each time it opens (adjust-state-during-render on the visible transition).
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setName('');
      setCalories('');
      setProtein('');
      setCarbs('');
      setFats('');
      setDetails({});
      setDetailsOpen(false);
      setPhotoUri(null);
      setScanning(false);
      setScanNote(null);
    }
  }

  async function scanLabel(from: LabelSource) {
    const scan = await scanLabelPhoto(from, (busyScanning) => {
      setScanning(busyScanning);
      if (busyScanning) setScanNote(null);
    });
    if (!scan) return;
    // Only fill the name when the field is empty, so a name the user typed is never replaced.
    const fillName = !!scan.productName && !name.trim();
    if (fillName && scan.productName) setName(scan.productName);
    const { values } = scan;
    if (values.calories !== undefined) setCalories(String(Math.round(values.calories)));
    if (values.protein !== undefined) setProtein(String(Math.round(values.protein)));
    if (values.carbs !== undefined) setCarbs(String(Math.round(values.carbs)));
    if (values.fats !== undefined) setFats(String(Math.round(values.fats)));
    if (hasDetails(scan.details)) {
      setDetails((previous) => ({ ...previous, ...detailsToText(scan.details) }));
      setDetailsOpen(true);
    }
    setScanNote(describeScan(scan, fillName, 'saving'));
  }

  function pickPhoto() {
    Alert.alert('Meal photo', 'Add a photo of this meal.', [
      { text: 'Take photo', onPress: () => capture('camera') },
      { text: 'Choose photo', onPress: () => capture('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function capture(from: 'camera' | 'library') {
    try {
      if (from === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert('Camera access needed', 'Allow camera access in Settings, or choose a photo instead.');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.6 });
        if (!result.canceled) setPhotoUri(result.assets[0].uri);
      } else {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
        if (!result.canceled) setPhotoUri(result.assets[0].uri);
      }
    } catch (err) {
      Alert.alert('Could not add photo', err instanceof Error ? err.message : 'Something went wrong.');
    }
  }

  function create() {
    if (!name.trim()) {
      Alert.alert('Missing name', 'Give the meal a name.');
      return;
    }
    onCreate({
      name: name.trim(),
      calories: toInt(calories),
      protein: toInt(protein),
      carbs: toInt(carbs),
      fats: toInt(fats),
      photo_url: photoUri,
      details: textToDetails(details),
    });
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} />
        <View style={[styles.sheet, { backgroundColor: theme.card, paddingBottom: insets.bottom + Spacing.three }]}>
          <View style={[styles.grabber, { backgroundColor: theme.border }]} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
          <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>New saved meal</Text>

          {photoUri ? (
            <View>
              <Pressable accessibilityRole="button" accessibilityLabel="Change meal photo" onPress={pickPhoto}>
                <Image source={{ uri: photoUri }} style={styles.photo} contentFit="cover" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove photo"
                hitSlop={8}
                onPress={() => setPhotoUri(null)}
                style={[styles.removePhoto, { backgroundColor: theme.tint }]}>
                <Ionicons name="close" size={16} color={theme.onTint} />
              </Pressable>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add meal photo"
              onPress={pickPhoto}
              style={[styles.photoDrop, { borderColor: theme.textSecondary, backgroundColor: theme.backgroundElement }]}>
              <Ionicons name="camera-outline" size={20} color={theme.text} />
              <Text style={[styles.photoText, { color: theme.text }]}>Add a photo</Text>
            </Pressable>
          )}

          <TextField label="Meal name" placeholder="e.g. Chicken rice bowl" value={name} onChangeText={setName} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Scan nutrition label"
            accessibilityHint="Reads the calories and nutrients from a photo of the label"
            accessibilityState={{ busy: scanning, disabled: scanning }}
            disabled={scanning}
            onPress={() => chooseLabelSource(scanLabel)}
            style={({ pressed }) => [styles.scan, { backgroundColor: theme.tintSoft, opacity: pressed ? 0.85 : 1 }]}>
            {scanning ? (
              <ActivityIndicator color={theme.tint} />
            ) : (
              <Ionicons name="scan-outline" size={20} color={theme.tint} />
            )}
            <Text style={[styles.actionText, { color: theme.tint }]}>
              {scanning ? 'Reading label…' : 'Scan label'}
            </Text>
          </Pressable>
          {scanNote ? (
            <Text accessibilityLiveRegion="polite" style={[styles.scanNote, { color: theme.textSecondary }]}>
              {scanNote}
            </Text>
          ) : null}
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextField label="Calories" keyboardType="numeric" value={calories} onChangeText={setCalories} />
            </View>
            <View style={styles.flex}>
              <TextField label="Protein (g)" keyboardType="numeric" value={protein} onChangeText={setProtein} />
            </View>
          </View>
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextField label="Carbs (g)" keyboardType="numeric" value={carbs} onChangeText={setCarbs} />
            </View>
            <View style={styles.flex}>
              <TextField label="Fats (g)" keyboardType="numeric" value={fats} onChangeText={setFats} />
            </View>
          </View>
          <NutrientFields text={details} onChange={setDetails} open={detailsOpen} onToggle={() => setDetailsOpen((open) => !open)} />

          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={onClose}
              style={[styles.actionBtn, styles.flex, { backgroundColor: theme.backgroundElement }]}>
              <Text style={[styles.actionText, { color: theme.text }]}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: busy }}
              disabled={busy}
              onPress={create}
              style={[styles.actionBtn, styles.flex, { backgroundColor: theme.tint, opacity: busy ? 0.5 : 1 }]}>
              <Text style={[styles.actionText, { color: theme.onTint }]}>{busy ? 'Saving…' : 'Create'}</Text>
            </Pressable>
          </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  flex: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    maxHeight: '92%',
    width: '100%',
    maxWidth: 800,
    alignSelf: 'center',
  },
  sheetContent: { gap: Spacing.two, paddingBottom: Spacing.one },
  grabber: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: Spacing.one },
  title: { fontSize: 20, fontFamily: Font.bold },
  photo: { width: '100%', height: 180, borderRadius: Radius.md },
  photoDrop: {
    height: 64,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  photoText: { fontSize: 14, fontFamily: Font.semibold },
  removePhoto: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', gap: 10 },
  actionBtn: { minHeight: 48, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: Spacing.one },
  actionText: { fontSize: 15, fontFamily: Font.bold },
  scan: { minHeight: 48, borderRadius: Radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: Spacing.three },
  scanNote: { fontSize: 13, fontFamily: Font.medium, lineHeight: 18 },
});
