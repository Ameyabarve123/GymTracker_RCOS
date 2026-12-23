import * as ImagePicker from 'expo-image-picker';
import { Alert } from 'react-native';

import { DETAIL_FIELDS, type NutritionDetails } from '@/lib/nutrition-details';
import { parseLabelDetails, parseNutritionLabel, readProductName, type LabelField } from '@/lib/nutrition-label';
import { recognizeText, textRecognitionAvailable } from '@/lib/text-recognition';

/**
 * Nutrition label scanning, shared by the two meal forms. It lives outside the components because
 * React Compiler skips any component that contains `try/finally`, which made typing in them slow.
 */

export type LabelSource = 'camera' | 'library';

export type LabelScan = {
  values: Partial<Record<LabelField, number>>;
  details: NutritionDetails;
  productName: string | null;
};

const LABEL_FIELDS: LabelField[] = ['calories', 'protein', 'carbs', 'fats'];

export const UNREADABLE_LABEL =
  "Couldn't read any values from that photo. Try again closer, in good light, with the label flat.";

function listWords(words: string[]) {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Asks where the photo comes from, or explains why scanning is not available. */
export function chooseLabelSource(onChoose: (source: LabelSource) => void) {
  if (!textRecognitionAvailable) {
    Alert.alert(
      'Update the app to scan labels',
      'Label scanning needs the latest build of GymTracker (it is not available in Expo Go). Enter the values by hand for now.',
    );
    return;
  }
  Alert.alert('Scan nutrition label', 'Take a clear, straight-on photo of the Nutrition Facts panel.', [
    { text: 'Take photo', onPress: () => onChoose('camera') },
    { text: 'Choose photo', onPress: () => onChoose('library') },
    { text: 'Cancel', style: 'cancel' },
  ]);
}

async function pickLabelPhoto(source: LabelSource): Promise<string | null> {
  // Below 1 so Android re-encodes the pick into a standard JPEG/PNG (at 1 it copies the original
  // bytes, e.g. HEIC, under a .jpeg name). 0.9 keeps label text sharp.
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
  let picked: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Camera access needed', 'Allow camera access in Settings to scan labels, or choose a photo instead.');
      return null;
    }
    picked = await ImagePicker.launchCameraAsync(options);
  } else {
    picked = await ImagePicker.launchImageLibraryAsync(options);
  }
  return picked.canceled ? null : picked.assets[0].uri;
}

/**
 * Picks a photo and reads it. Returns null when the user cancels or the photo cannot be opened
 * (after telling them), and always reports when the reading starts and stops.
 */
export async function scanLabelPhoto(
  source: LabelSource,
  onScanning: (scanning: boolean) => void,
): Promise<LabelScan | null> {
  try {
    const uri = await pickLabelPhoto(source);
    if (!uri) return null;
    onScanning(true);
    const text = await recognizeText(uri);
    return { values: parseNutritionLabel(text), details: parseLabelDetails(text), productName: readProductName(text) ?? null };
  } catch (err) {
    // Friendly first; the technical detail stays visible to help with bug reports.
    Alert.alert(
      'Could not scan label',
      `That photo couldn't be read. Try taking a new photo of the label instead.${
        err instanceof Error ? `\n\nDetails: ${err.message}` : ''
      }`,
    );
    return null;
  } finally {
    onScanning(false);
  }
}

/** Tells the user what was filled in and what is missing. */
export function describeScan(scan: LabelScan, filledName: boolean, action: 'adding' | 'saving'): string {
  const found: string[] = [];
  const missing: string[] = [];
  for (const field of LABEL_FIELDS) {
    if (scan.values[field] !== undefined) found.push(field);
    else missing.push(field);
  }
  let others = 0;
  for (const { key } of DETAIL_FIELDS) {
    if (scan.details[key] !== undefined) others++;
  }
  if (found.length === 0 && others === 0 && !filledName) return UNREADABLE_LABEL;

  const filled = filledName ? ['meal name', ...found] : [...found];
  if (others > 0) filled.push(`${others} other nutrient${others === 1 ? '' : 's'}`);
  let note = `Filled ${listWords(filled)}${found.length + others > 0 ? ' for one serving' : ''}. Check them before ${action}.`;
  if (missing.length) note += ` Couldn't find ${listWords(missing)}.`;
  return note;
}
