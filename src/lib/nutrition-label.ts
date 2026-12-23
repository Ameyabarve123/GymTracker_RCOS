import type { DetailKey, NutritionDetails } from './nutrition-details';

/**
 * Best-effort reader for OCR text from a nutrition label (US "Nutrition Facts" or EU/UK
 * "Nutrition information" tables). Returns only what it is reasonably sure of; the user
 * always reviews the filled-in values before saving.
 */
export type LabelValues = {
  calories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
};

export type LabelField = keyof LabelValues;

const LIMITS: Record<LabelField, number> = { calories: 5000, protein: 500, carbs: 500, fats: 500 };

/** Fixes common OCR slips and turns decimal commas into dots, leaving thousands separators out. */
function clean(line: string): string {
  return line
    .toLowerCase()
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2') // 1,046 kJ -> 1046 kJ
    .replace(/(\d),(\d{1,2})(?!\d)/g, '$1.$2') // 2,5 g -> 2.5 g
    .replace(/[µμ]g\b/g, 'mcg') // "2µg" -> 2mcg
    .replace(/(\d)\s*q\b/g, '$1g') // "8q" -> 8g
    .replace(/\b[o](?=\s*(?:m|mc)?g\b)/g, '0') // "Og" / "O g" -> 0g
    .replace(/(\d)o\b/g, '$10') // "1Og" read as "1o" -> 10
    .replace(/(\d)[il|](?=\s*g\b)/g, '$11') // "3lg" -> 31g
    .replace(/\b[il|](?=\s*g\b)/g, '1') // "lg" -> 1g
    .replace(/\s+/g, ' ')
    .trim();
}

/** A number not followed by "%" (skips % Daily Value), optionally with a unit. */
const AMOUNT = /(\d+(?:\.\d+)?)\s*(kcal|kj|mcg|mg|g|iu)?(?!\s*\d)(?!\s*%)/g;

function amountsIn(text: string): { value: number; unit?: string }[] {
  return [...text.matchAll(AMOUNT)].map((m) => ({ value: Number(m[1]), unit: m[2] }));
}

/** First gram amount after the keyword on this line, else a bare number starting the next line. */
function gramsAfter(lines: string[], index: number, keyword: RegExp): number | undefined {
  const line = lines[index];
  const match = keyword.exec(line);
  const rest = match ? line.slice(match.index + match[0].length) : line;
  const amounts = amountsIn(rest).filter((a) => a.unit !== 'mg' && a.unit !== 'mcg' && a.unit !== 'iu' && a.unit !== 'kcal' && a.unit !== 'kj');
  const grams = amounts.find((a) => a.unit === 'g') ?? amounts[0];
  if (grams) return grams.value;
  const next = lines[index + 1]?.match(/^(\d+(?:\.\d+)?)\s*g?\b(?!\s*%)/);
  return next ? Number(next[1]) : undefined;
}

const FIELDS: { field: Exclude<LabelField, 'calories'>; keyword: RegExp; skip?: RegExp }[] = [
  { field: 'protein', keyword: /\bprotein[s]?\b/ },
  { field: 'carbs', keyword: /\b(?:total )?carb(?:ohydrate)?s?\b\.?/, skip: /\bfib(?:er|re)\b/ },
  {
    field: 'fats',
    keyword: /\b(?:total )?fats?\b/,
    // Sub-rows and "Calories from Fat" are not the total.
    skip: /saturat|\bsat\b|trans|unsat|calories from/,
  },
];

function readCalories(lines: string[]): number | undefined {
  // An explicit kcal figure is the most reliable (EU labels list kJ first).
  for (const line of lines) {
    const kcal = amountsIn(line).find((a) => a.unit === 'kcal');
    if (kcal) return kcal.value;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/\bcalories\b|\benergy\b/.test(line) || /from fat/.test(line)) continue;
    const after = line.slice(line.search(/\bcalories\b|\benergy\b/));
    const amounts = amountsIn(after);
    const kj = amounts.find((a) => a.unit === 'kj');
    const plain = amounts.find((a) => !a.unit);
    if (plain) return plain.value;
    if (kj) return Math.round(kj.value / 4.184);
    // Big "Calories   230" often lands on two OCR lines.
    const next = lines[i + 1]?.match(/^(\d+)\b(?!\s*%)/);
    if (next) return Number(next[1]);
  }
  return undefined;
}

/** The panel heading, tolerating OCR slips such as "Nutritlon Facts" or "NUTRITION INFORMATION". */
const PANEL_HEADING = /\bnutri\w*\s+(?:facts?|info\w*)\b/i;

/** Lines above the heading that are panel text, not a product name. */
const NOT_A_NAME = /serving|container|amount|calorie|daily value|ingredient|net\s*wt|net weight|per\s+100|typical values|%/i;

/** "CHOPPED BABY SPINACH" -> "Chopped Baby Spinach"; mixed-case names are left as printed. */
function tidyName(line: string): string {
  const text = line.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '').trim();
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|[\s\-/(])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/**
 * Best guess at the product name: the closest plausible line printed above the
 * "Nutrition Facts" heading (where many labels and photos show it). Returns undefined when
 * there is no heading or nothing above it looks like a name, rather than guessing.
 */
export function readProductName(texts: readonly string[]): string | undefined {
  const lines = texts.flatMap((t) => t.split(/\r?\n/)).map((l) => l.trim()).filter(Boolean);
  const heading = lines.findIndex((line) => PANEL_HEADING.test(line));
  if (heading <= 0) return undefined;

  for (let i = heading - 1; i >= 0; i--) {
    const line = lines[i];
    const letters = line.match(/\p{L}/gu)?.length ?? 0;
    const digits = line.match(/\d/g)?.length ?? 0;
    if (NOT_A_NAME.test(line) || letters < 3 || digits > letters / 2 || line.length > 60) continue;
    return tidyName(line);
  }
  return undefined;
}

export function parseNutritionLabel(texts: readonly string[]): LabelValues {
  const lines = texts.flatMap((t) => t.split(/\r?\n/)).map(clean).filter(Boolean);
  const values: LabelValues = {};

  const calories = readCalories(lines);
  if (calories !== undefined) values.calories = calories;

  for (const { field, keyword, skip } of FIELDS) {
    for (let i = 0; i < lines.length; i++) {
      if (!keyword.test(lines[i]) || skip?.test(lines[i])) continue;
      const grams = gramsAfter(lines, i, keyword);
      if (grams !== undefined) {
        values[field] = grams;
        break;
      }
    }
  }

  for (const field of Object.keys(values) as LabelField[]) {
    const value = values[field]!;
    if (!Number.isFinite(value) || value < 0 || value > LIMITS[field]) delete values[field];
  }
  return values;
}

/** A nutrient below the main four. Limits are for one serving, to drop misread numbers. */
type DetailRule = {
  key: DetailKey;
  keyword: RegExp;
  skip?: RegExp;
  unit: 'g' | 'mg' | 'mcg';
  limit: number;
};

const DETAIL_RULES: DetailRule[] = [
  { key: 'saturated_fat', keyword: /\bsat(?:urate[sd]?|\.)?(?:\s*fat)?\b\.?|\bsaturates\b/, skip: /unsat|polyuns|monouns/, unit: 'g', limit: 200 },
  { key: 'trans_fat', keyword: /\btrans\b(?:\s*fat)?/, unit: 'g', limit: 100 },
  { key: 'cholesterol', keyword: /\bchol(?:est(?:erol)?)?\b\.?/, unit: 'mg', limit: 3000 },
  { key: 'sodium', keyword: /\bsodium\b/, unit: 'mg', limit: 20000 },
  { key: 'fiber', keyword: /\bfib(?:er|re)s?\b/, skip: /\bsoluble|insoluble/, unit: 'g', limit: 200 },
  { key: 'sugar', keyword: /\bsugars?\b/, skip: /added|alcohol/, unit: 'g', limit: 500 },
  { key: 'vitamin_d', keyword: /\bvit(?:amin|\.)?\s*d\b/, unit: 'mcg', limit: 1000 },
  { key: 'calcium', keyword: /\bcalcium\b/, unit: 'mg', limit: 10000 },
  { key: 'iron', keyword: /\biron\b/, unit: 'mg', limit: 500 },
  { key: 'potassium', keyword: /\bpotas(?:sium|\.)?\b\.?/, unit: 'mg', limit: 20000 },
];

const TO_MG = { g: 1000, mg: 1, mcg: 0.001 } as const;

/** Turns an amount into the unit we store, so "1g" of sodium becomes 1000 mg. */
function convert(value: number, from: string | undefined, to: 'g' | 'mg' | 'mcg'): number | undefined {
  if (from === undefined || from === to) return value;
  if (from === 'iu') return to === 'mcg' ? value / 40 : undefined; // Vitamin D: 40 IU = 1 mcg
  if (from !== 'g' && from !== 'mg' && from !== 'mcg') return undefined;
  return (value * TO_MG[from]) / TO_MG[to];
}

function detailAmount(lines: string[], index: number, rule: DetailRule): number | undefined {
  const match = rule.keyword.exec(lines[index]);
  if (!match) return undefined;
  const rest = lines[index].slice(match.index + match[0].length);
  for (const amount of amountsIn(rest)) {
    const value = convert(amount.value, amount.unit, rule.unit);
    if (value !== undefined) return value;
  }
  // The amount can be alone on the next line. Anything else there belongs to another nutrient.
  if (/\d/.test(rest)) return undefined;
  const next = lines[index + 1]?.match(/^(\d+(?:\.\d+)?)\s*(mcg|mg|g)(?:\s+\d+\s*%)?$/);
  return next ? convert(Number(next[1]), next[2], rule.unit) : undefined;
}

/** "Includes 10g Added Sugars" puts the number first; "Added Sugars 10g" puts it last. */
function readAddedSugar(lines: string[]): number | undefined {
  for (const line of lines) {
    const match = /\badded\s+sugars?\b/.exec(line);
    if (!match) continue;
    const before = amountsIn(line.slice(0, match.index)).filter((amount) => amount.unit === 'g');
    if (before.length > 0) return before[before.length - 1].value;
    const after = amountsIn(line.slice(match.index + match[0].length)).find((amount) => amount.unit === 'g');
    return after?.value;
  }
  return undefined;
}

/** "Serving size 2/3 cup (55g)" -> "2/3 cup (55g)", kept as printed. */
function readServingSize(texts: readonly string[]): string | undefined {
  const lines = texts.flatMap((text) => text.split(/\r?\n/)).map((line) => line.replace(/\s+/g, ' ').trim());
  for (let i = 0; i < lines.length; i++) {
    const match = /\bserv(?:ing|\.)?\s*size\b\.?:?\s*/i.exec(lines[i]);
    if (!match) continue;
    const rest = lines[i].slice(match.index + match[0].length).trim();
    if (/\d/.test(rest) && rest.length <= 40) return rest;
    const next = lines[i + 1] ?? '';
    if (!rest && /^(?:about\s+)?\d/i.test(next) && next.length <= 40 && !/calorie|serving|%/i.test(next)) return next;
  }
  return undefined;
}

/** Everything else on the label. Only what was really read is returned; nothing is assumed to be 0. */
export function parseLabelDetails(texts: readonly string[]): NutritionDetails {
  const lines = texts.flatMap((text) => text.split(/\r?\n/)).map(clean).filter(Boolean);
  const details: NutritionDetails = {};

  const serving = readServingSize(texts);
  if (serving) details.serving_size = serving;

  for (const rule of DETAIL_RULES) {
    for (let i = 0; i < lines.length; i++) {
      if (rule.skip?.test(lines[i])) continue;
      const value = detailAmount(lines, i, rule);
      if (value === undefined) continue;
      if (Number.isFinite(value) && value >= 0 && value <= rule.limit) {
        details[rule.key] = Math.round(value * 100) / 100;
      }
      break;
    }
  }

  const added = readAddedSugar(lines);
  // Added sugars are part of total sugars, so a larger number is a misread.
  if (added !== undefined && added <= (details.sugar ?? 500)) details.added_sugar = added;

  if (details.sodium === undefined) {
    // European labels print salt instead: 1 g of salt holds 400 mg of sodium.
    for (const line of lines) {
      const match = /\bsalt\b/.exec(line);
      const grams = match ? amountsIn(line.slice(match.index)).find((amount) => amount.unit === 'g') : undefined;
      if (grams && grams.value <= 50) {
        details.sodium = Math.round(grams.value * 400);
        break;
      }
    }
  }
  return details;
}
