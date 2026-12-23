/** The nutrients on a label besides calories, protein, carbs and fats, in label order. */
export const DETAIL_FIELDS = [
  { key: 'saturated_fat', label: 'Saturated fat', unit: 'g' },
  { key: 'trans_fat', label: 'Trans fat', unit: 'g' },
  { key: 'cholesterol', label: 'Cholesterol', unit: 'mg' },
  { key: 'sodium', label: 'Sodium', unit: 'mg' },
  { key: 'fiber', label: 'Fiber', unit: 'g' },
  { key: 'sugar', label: 'Total sugars', unit: 'g' },
  { key: 'added_sugar', label: 'Added sugars', unit: 'g' },
  { key: 'vitamin_d', label: 'Vitamin D', unit: 'mcg' },
  { key: 'calcium', label: 'Calcium', unit: 'mg' },
  { key: 'iron', label: 'Iron', unit: 'mg' },
  { key: 'potassium', label: 'Potassium', unit: 'mg' },
] as const;

export type DetailKey = (typeof DETAIL_FIELDS)[number]['key'];
export type NutritionDetails = Partial<Record<DetailKey, number>> & { serving_size?: string };

/** What the form holds while typing. An empty field means "not on the label", which is not zero. */
export type DetailText = Partial<Record<DetailKey | 'serving_size', string>>;

export function detailsToText(details: NutritionDetails | null | undefined): DetailText {
  const text: DetailText = {};
  if (!details) return text;
  if (details.serving_size) text.serving_size = details.serving_size;
  for (const { key } of DETAIL_FIELDS) {
    const value = details[key];
    if (value !== undefined && value !== null) text[key] = String(value);
  }
  return text;
}

export function textToDetails(text: DetailText): NutritionDetails {
  const details: NutritionDetails = {};
  const serving = text.serving_size?.trim();
  if (serving) details.serving_size = serving;
  for (const { key } of DETAIL_FIELDS) {
    const typed = text[key]?.trim().replace(',', '.');
    if (!typed) continue;
    const value = Number(typed);
    if (Number.isFinite(value) && value >= 0) details[key] = value;
  }
  return details;
}

export function hasDetails(details: NutritionDetails | null | undefined): boolean {
  return !!details && Object.keys(details).length > 0;
}

/** Reads details passed between screens as text. Anything unreadable is ignored. */
export function parseDetails(json: string | undefined): NutritionDetails {
  if (!json) return {};
  try {
    const value: unknown = JSON.parse(json);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as NutritionDetails;
  } catch {
    // Fall through to "no details".
  }
  return {};
}

/** At most one decimal, and none when it is not needed: 12, 2.5. */
export function roundOne(value: number): number {
  return Math.round(value * 10) / 10;
}
