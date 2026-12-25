import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { NutrientFields } from '@/components/nutrient-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { BarHeader } from '@/components/ui/header';
import { Footer } from '@/components/ui/screen';
import { Segmented } from '@/components/ui/segmented';
import { MAX_QUANTITY, Stepper } from '@/components/ui/stepper';
import { TextField } from '@/components/ui/text-field';
import { Font, Radius, Spacing } from '@/constants/theme';
import { useAddMeals, useRecentMeals, useSavedMeals, type MealInput } from '@/hooks/use-nutrition';
import { useTheme } from '@/hooks/use-theme';
import { useToday } from '@/hooks/use-today';
import { formatNumber } from '@/lib/format-number';
import { chooseLabelSource, describeScan, scanLabelPhoto, type LabelSource } from '@/lib/label-scan';
import { searchMeals } from '@/lib/meal-search';
import { MEAL_TYPES, mealTypeForTime } from '@/lib/meal-types';
import { detailsToText, hasDetails, parseDetails, textToDetails, type DetailText } from '@/lib/nutrition-details';
import type { Meal, MealType, SavedMeal } from '@/types/database';

type Food = Meal | SavedMeal;
type Picked = Record<string, { food: Food; quantity: number }>;

const SOURCES = [
  { value: 'recent', label: 'Recent' },
  { value: 'saved', label: 'Saved' },
] as const;

const whole = (text: string) => Math.max(0, Math.round(Number(text.replace(',', '.')) || 0));
const foodKey = (food: Food) => food.id;

export default function AddMealScreen() {
  const theme = useTheme();
  const router = useRouter();
  // A saved meal opened from Saved Meals arrives pre-filled through these params.
  const params = useLocalSearchParams<{
    type?: string; name?: string; calories?: string; protein?: string; carbs?: string; fats?: string; photo?: string; details?: string;
  }>();
  const addMeals = useAddMeals(useToday());

  const [mealType, setMealType] = useState<MealType>(() => {
    for (const { value } of MEAL_TYPES) {
      if (value === params.type) return value;
    }
    return mealTypeForTime(new Date());
  });
  const [typing, setTyping] = useState(!!params.name);
  const [picked, setPicked] = useState<Picked>({});

  const [name, setName] = useState(params.name ?? '');
  const [calories, setCalories] = useState(params.calories ?? '');
  const [protein, setProtein] = useState(params.protein ?? '');
  const [carbs, setCarbs] = useState(params.carbs ?? '');
  const [fats, setFats] = useState(params.fats ?? '');
  const [details, setDetails] = useState<DetailText>(() => detailsToText(parseDetails(params.details)));
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(params.photo ?? null);
  const [quantity, setQuantity] = useState(1);
  const [saveTemplate, setSaveTemplate] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  // Stable, so changing one amount redraws only that row.
  const changePicked = useCallback((food: Food, next: number) => {
    setPicked((previous) => {
      const copy = { ...previous };
      if (next < 1) delete copy[food.id];
      else copy[food.id] = { food, quantity: Math.min(next, MAX_QUANTITY) };
      return copy;
    });
  }, []);

  async function scanLabel(from: LabelSource) {
    const scan = await scanLabelPhoto(from, (busyScanning) => {
      setScanning(busyScanning);
      if (busyScanning) setScanNote(null);
    });
    if (!scan) return;
    setTyping(true);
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
    setScanNote(describeScan(scan, fillName, 'adding'));
  }

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (!result.canceled) setPhotoUri(result.assets[0].uri);
  }

  function save(inputs: MealInput[]) {
    addMeals.mutate(inputs, {
      onSuccess: () => router.back(),
      onError: (err) => Alert.alert('Could not save', err instanceof Error ? err.message : 'Something went wrong.'),
    });
  }

  function saveTyped() {
    if (!name.trim()) {
      Alert.alert('Missing name', 'Give your meal a name.');
      return;
    }
    save([{
      name: name.trim(),
      meal_type: mealType,
      calories: whole(calories),
      protein: whole(protein),
      carbs: whole(carbs),
      fats: whole(fats),
      details: textToDetails(details),
      photo_url: photoUri,
      quantity,
      saveAsTemplate: saveTemplate,
    }]);
  }

  function savePicked() {
    const inputs: MealInput[] = [];
    for (const { food, quantity: amount } of Object.values(picked)) {
      inputs.push({
        name: food.name,
        meal_type: mealType,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fats: food.fats,
        details: food.details,
        photo_url: food.photo_url,
        quantity: amount,
      });
    }
    if (inputs.length > 0) save(inputs);
  }

  let kcal = 0;
  let count = 0;
  if (typing) {
    kcal = whole(calories) * quantity;
  } else {
    for (const { food, quantity: amount } of Object.values(picked)) {
      kcal += food.calories * amount;
      count++;
    }
  }
  const where = MEAL_TYPES.find((type) => type.value === mealType)?.label.toLowerCase() ?? 'meal';
  const action = typing || count > 0 ? `Add ${formatNumber(kcal)} kcal to ${where}` : 'Pick a food to add';

  function goBack() {
    // From the form, go back to the list first, unless the form is where this screen started.
    if (typing && !params.name) setTyping(false);
    else router.back();
  }

  const top = (
    <View style={styles.top}>
      <Segmented label="Meal" options={MEAL_TYPES} value={mealType} onChange={setMealType} />
    </View>
  );

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <BarHeader
        title="Log a meal"
        icon={typing && !params.name ? 'arrow-back' : 'close'}
        backLabel={typing && !params.name ? 'Back to the food list' : 'Close'}
        onBack={goBack}
      />
      {top}
      {typing ? (
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <ScanButton scanning={scanning} onPress={() => chooseLabelSource(scanLabel)} />
          {scanNote ? (
            <Text accessibilityLiveRegion="polite" style={[styles.note, { color: theme.textSecondary }]}>{scanNote}</Text>
          ) : null}
          <Card style={styles.card}>
            <TextField label="Name" placeholder="e.g. Chicken rice bowl" value={name} onChangeText={setName} />
            <View style={styles.row}>
              <View style={styles.flex}><TextField label="Calories" keyboardType="decimal-pad" placeholder="0" value={calories} onChangeText={setCalories} /></View>
              <View style={styles.flex}><TextField label="Protein (g)" keyboardType="decimal-pad" placeholder="0" value={protein} onChangeText={setProtein} /></View>
            </View>
            <View style={styles.row}>
              <View style={styles.flex}><TextField label="Carbs (g)" keyboardType="decimal-pad" placeholder="0" value={carbs} onChangeText={setCarbs} /></View>
              <View style={styles.flex}><TextField label="Fats (g)" keyboardType="decimal-pad" placeholder="0" value={fats} onChangeText={setFats} /></View>
            </View>
            <NutrientFields text={details} onChange={setDetails} open={detailsOpen} onToggle={() => setDetailsOpen((open) => !open)} />
          </Card>
          <Card style={styles.card}>
            <View style={styles.option}>
              <Text style={[styles.optionText, { color: theme.text }]}>How many?</Text>
              <Stepper name={name.trim() || 'serving'} value={quantity} onChange={(next) => setQuantity(Math.max(1, next))} />
            </View>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: saveTemplate }}
              onPress={() => setSaveTemplate((on) => !on)}
              style={styles.option}>
              <Text style={[styles.optionText, { color: theme.text }]}>Save to my meals</Text>
              <Ionicons name={saveTemplate ? 'checkbox' : 'square-outline'} size={24} color={saveTemplate ? theme.tint : theme.muted} />
            </Pressable>
            <Pressable accessibilityRole="button" onPress={pickPhoto} style={styles.option}>
              <Text style={[styles.optionText, { color: theme.text }]}>{photoUri ? 'Change photo' : 'Add a photo'}</Text>
              <Ionicons name="camera-outline" size={22} color={theme.tint} />
            </Pressable>
            {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} contentFit="cover" /> : null}
          </Card>
        </ScrollView>
      ) : (
        <FoodPicker
          picked={picked}
          onChange={changePicked}
          scanning={scanning}
          onScan={() => chooseLabelSource(scanLabel)}
          onType={() => setTyping(true)}
        />
      )}
      <Footer>
        <Button
          title={action}
          loading={addMeals.isPending}
          disabled={!typing && count === 0}
          onPress={typing ? saveTyped : savePicked}
        />
      </Footer>
    </KeyboardAvoidingView>
  );
}

function ScanButton({ scanning, onPress }: { scanning: boolean; onPress: () => void }) {
  return (
    <Button
      title={scanning ? 'Reading label…' : 'Scan label'}
      icon="scan-outline"
      variant="secondary"
      disabled={scanning}
      accessibilityLabel="Scan nutrition label"
      accessibilityHint="Reads the calories and nutrients from a photo of the label"
      onPress={onPress}
    />
  );
}

/** Recent and saved foods with a plus button each. Lives apart so typing in the form never redraws it. */
function FoodPicker({ picked, onChange, scanning, onScan, onType }: {
  picked: Picked;
  onChange: (food: Food, quantity: number) => void;
  scanning: boolean;
  onScan: () => void;
  onType: () => void;
}) {
  const theme = useTheme();
  const recent = useRecentMeals();
  const saved = useSavedMeals();
  const [source, setSource] = useState<(typeof SOURCES)[number]['value']>('recent');
  const [query, setQuery] = useState('');

  const searching = query.trim().length > 0;
  const list = source === 'recent' ? recent : saved;
  let foods: Food[] = list.data ?? [];
  if (searching) {
    // A search looks everywhere, so nobody has to know which list a food is in.
    const names = new Set<string>();
    foods = [];
    for (const food of searchMeals<Food>([...(recent.data ?? []), ...(saved.data ?? [])], query)) {
      const key = food.name.trim().toLowerCase();
      if (names.has(key)) continue;
      names.add(key);
      foods.push(food);
    }
  }

  let empty = 'Meals you log will show up here for quick adding.';
  if (searching) empty = 'Nothing matches. Tap "Type it in" to add it yourself.';
  else if (list.isPending) empty = 'Loading…';
  else if (source === 'saved') empty = 'Tick "Save to my meals" when you type a meal in to keep it here.';

  return (
    <FlatList
      data={foods}
      keyExtractor={foodKey}
      keyboardShouldPersistTaps="handled"
      initialNumToRender={10}
      contentContainerStyle={styles.list}
      ListHeaderComponent={
        <View style={styles.pickerTop}>
          <TextField
            accessibilityLabel="Search your meals"
            placeholder="Search your meals"
            value={query}
            onChangeText={setQuery}
            onClear={() => setQuery('')}
            clearLabel="Clear search"
            autoCorrect={false}
            returnKeyType="search"
          />
          <View style={styles.row}>
            <View style={styles.flex}><ScanButton scanning={scanning} onPress={onScan} /></View>
            <View style={styles.flex}><Button title="Type it in" icon="create-outline" variant="secondary" onPress={onType} /></View>
          </View>
          {scanning ? <ActivityIndicator color={theme.tint} /> : null}
          {searching ? null : (
            <View accessibilityRole="radiogroup" style={styles.sources}>
              {SOURCES.map((option) => (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: option.value === source }}
                  onPress={() => setSource(option.value)}
                  style={styles.source}>
                  <Text style={[styles.sourceText, { color: option.value === source ? theme.text : theme.textSecondary }]}>{option.label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      }
      ListEmptyComponent={<Text style={[styles.note, { color: theme.textSecondary }]}>{empty}</Text>}
      renderItem={({ item, index }) => (
        <FoodRow
          food={item}
          quantity={picked[item.id]?.quantity ?? 0}
          first={index === 0}
          last={index === foods.length - 1}
          onChange={onChange}
        />
      )}
    />
  );
}

const FoodRow = memo(function FoodRow({ food, quantity, first, last, onChange }: {
  food: Food;
  quantity: number;
  first: boolean;
  last: boolean;
  onChange: (food: Food, quantity: number) => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.food,
        { backgroundColor: theme.card, borderTopColor: first ? theme.card : theme.border },
        first && styles.first,
        last && styles.last,
      ]}>
      <View style={styles.flex}>
        <Text numberOfLines={1} style={[styles.foodName, { color: theme.text }]}>{food.name}</Text>
        <Text style={[styles.foodMeta, { color: theme.textSecondary }]}>{food.calories} kcal, {food.protein} g protein</Text>
      </View>
      {quantity > 0 ? (
        <Stepper name={food.name} value={quantity} onChange={(next) => onChange(food, next)} />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add ${food.name}`}
          onPress={() => onChange(food, 1)}
          style={[styles.plus, { backgroundColor: theme.tintSoft }]}>
          <Ionicons name="add" size={22} color={theme.tint} />
        </Pressable>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', gap: 10 },
  top: { paddingHorizontal: 20, paddingVertical: Spacing.two, width: '100%', maxWidth: 800, alignSelf: 'center' },
  form: { paddingHorizontal: 20, paddingTop: 6, paddingBottom: Spacing.four, gap: 14, width: '100%', maxWidth: 800, alignSelf: 'center' },
  card: { gap: 12 },
  note: { fontSize: 14, lineHeight: 20, fontFamily: Font.medium, paddingHorizontal: 4 },
  option: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  optionText: { fontSize: 16, fontFamily: Font.semibold },
  photo: { width: '100%', height: 180, borderRadius: Radius.md },
  list: { paddingHorizontal: 20, paddingBottom: Spacing.four, width: '100%', maxWidth: 800, alignSelf: 'center' },
  pickerTop: { paddingTop: 6, gap: 12, paddingBottom: 6 },
  sources: { flexDirection: 'row', gap: 20, paddingHorizontal: 4 },
  source: { minHeight: 44, justifyContent: 'center' },
  sourceText: { fontSize: 17, fontFamily: Font.bold },
  food: { minHeight: 66, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 18, paddingRight: 10, borderTopWidth: 1 },
  first: { borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg },
  last: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg },
  foodName: { fontSize: 16, fontFamily: Font.bold },
  foodMeta: { fontSize: 14, fontFamily: Font.medium, marginTop: 2 },
  plus: { width: 44, height: 44, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
});
