const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parseNutritionLabel, readProductName } = require('../src/lib/nutrition-label.ts');

test('US Nutrition Facts as ML Kit blocks (multi-line strings)', () => {
  const blocks = [
    'Nutrition Facts\n8 servings per container\nServing size 2/3 cup (55g)',
    'Amount per serving\nCalories 230',
    '% Daily Value*\nTotal Fat 8g 10%\nSaturated Fat 1g 5%\nTrans Fat 0g',
    'Cholesterol 0mg 0%\nSodium 160mg 7%\nTotal Carbohydrate 37g 13%\nDietary Fiber 4g 14%\nTotal Sugars 12g\nIncludes 10g Added Sugars 20%',
    'Protein 3g',
  ];
  assert.deepEqual(parseNutritionLabel(blocks), { calories: 230, protein: 3, carbs: 37, fats: 8 });
});

test('calories split across lines and OCR slips (O for 0, l for 1)', () => {
  const lines = ['Calories', '140', 'Total Fat Og 0%', 'Sat. Fat Og', 'Total Carb. 3lg', 'Protein lg'];
  assert.deepEqual(parseNutritionLabel(lines), { calories: 140, protein: 1, carbs: 31, fats: 0 });
});

test('EU table: kcal preferred over kJ, decimal commas, "of which" rows ignored', () => {
  const lines = ['Typical values per 100g', 'Energy 1,046kJ / 250kcal', 'Fat 8,5 g', 'of which saturates 1,2 g',
    'Carbohydrate 37,0 g', 'of which sugars 12 g', 'Fibre 4 g', 'Protein 6,4 g', 'Salt 0,4 g'];
  assert.deepEqual(parseNutritionLabel(lines), { calories: 250, protein: 6.4, carbs: 37, fats: 8.5 });
});

test('kJ only is converted; "Calories from Fat" is not the total', () => {
  assert.deepEqual(parseNutritionLabel(['Energy 840 kJ']), { calories: 201 });
  assert.equal(parseNutritionLabel(['Calories from Fat 70', 'Calories 250']).calories, 250);
});

test('unreadable text returns nothing rather than guesses', () => {
  assert.deepEqual(parseNutritionLabel(['Best before 12/2026', 'Store in a cool dry place']), {});
  assert.deepEqual(parseNutritionLabel([]), {});
});

test('amounts without units and a big calorie number in its own block (spinach label)', () => {
  const blocks = ['Chopped Baby Spinach', 'Nutrition Facts', 'Serving size OZ', 'Amount Per Serving\nCalories', '7', '% Daily Value*',
    'Total Fat 0\nSaturated Fat 0\nTrans Fat 0\nCholesterol 0\nSodium 22mg\nTotal Carbohydrates 1g\nDietary Fiber 0\nTotal Sugars 0\nIncludes Added Sugars\nProtein 1g',
    'Vitamin D 0\nCalcium 28mg\nIron 1mg\nPotassium 158mg'];
  assert.deepEqual(parseNutritionLabel(blocks), { calories: 7, protein: 1, carbs: 1, fats: 0 });
});

test('product name: closest plausible line above the Nutrition Facts heading', () => {
  // The spinach label as ML Kit may return it: separate blocks, or one block joining name and heading.
  assert.equal(readProductName(['Chopped Baby Spinach', 'Nutrition Facts', 'Serving size OZ']), 'Chopped Baby Spinach');
  assert.equal(readProductName(['Chopped Baby Spinach\nNutrition Facts']), 'Chopped Baby Spinach');
  // Brand on top, product just above the heading: the product wins.
  assert.equal(readProductName(['Fresh Express', 'Organic Kale Salad Kit', 'Nutrition Facts']), 'Organic Kale Salad Kit');
});

test('product name: tidies ALL CAPS and skips panel text above the heading', () => {
  assert.equal(readProductName(['GREEK YOGURT, PLAIN', 'Nutritlon Facts']), 'Greek Yogurt, Plain');
  assert.equal(readProductName(['Peanut Butter', '8 servings per container', 'NET WT 16 OZ (454g)', 'Nutrition Facts']), 'Peanut Butter');
  assert.equal(readProductName(['Whole Wheat Bread', 'Typical values per 100g', 'Nutrition Information']), 'Whole Wheat Bread');
});

test('product name: no guess without a heading or a plausible line', () => {
  assert.equal(readProductName(['Calories 230', 'Total Fat 8g']), undefined);
  assert.equal(readProductName(['Nutrition Facts', 'Calories 230']), undefined);
  assert.equal(readProductName(['12345 67', '% Daily Value', 'Nutrition Facts']), undefined);
});

const { parseLabelDetails } = require('../src/lib/nutrition-label.ts');
const { toRows } = require('../src/lib/text-rows.ts');

test('full US label: every nutrient and the serving size', () => {
  const rows = ['Nutrition Facts', '8 servings per container', 'Serving size 2/3 cup (55g)', 'Calories 230', '% Daily Value*',
    'Total Fat 8g 10%', 'Saturated Fat 1g 5%', 'Trans Fat 0g', 'Cholesterol 0mg 0%', 'Sodium 160mg 7%', 'Total Carbohydrate 37g 13%',
    'Dietary Fiber 4g 14%', 'Total Sugars 12g', 'Includes 10g Added Sugars 20%', 'Protein 3g', 'Vitamin D 2mcg 10%', 'Calcium 260mg 20%',
    'Iron 8mg 45%', 'Potassium 235mg 6%'];
  assert.deepEqual(parseLabelDetails(rows), { serving_size: '2/3 cup (55g)', saturated_fat: 1, trans_fat: 0, cholesterol: 0, sodium: 160,
    fiber: 4, sugar: 12, added_sugar: 10, vitamin_d: 2, calcium: 260, iron: 8, potassium: 235 });
});

test('details: abbreviations, OCR slips, unit conversion and unsaturated fats', () => {
  const rows = ['Sat. Fat 2.5q 13%', 'Polyunsaturated Fat 3g', 'Monounsaturated Fat 4g', 'Cholest. Omg', 'Sodium 1g', 'Vit. D 80 IU', 'Potas. 40mg'];
  assert.deepEqual(parseLabelDetails(rows), { saturated_fat: 2.5, cholesterol: 0, sodium: 1000, vitamin_d: 2, potassium: 40 });
});

test('details: European label, with salt turned into sodium', () => {
  const rows = ['Fat 8,5 g', 'of which saturates 1,2 g', 'of which sugars 12 g', 'Fibre 4 g', 'Salt 0,4 g'];
  assert.deepEqual(parseLabelDetails(rows), { saturated_fat: 1.2, fiber: 4, sugar: 12, sodium: 160 });
});

test('details: missing values stay missing, and impossible ones are dropped', () => {
  assert.deepEqual(parseLabelDetails(['Calories 90', 'Protein 3g', 'Sodium', 'Iron 9999mg']), {});
  assert.deepEqual(parseLabelDetails(['Total Sugars 2g', 'Includes 20g Added Sugars']), { sugar: 2 });
});

const line = (text, left, top, width, height = 20, angle = 0) => ({ text, left, top, right: left + width, bottom: top + height, angle });

test('rows: names and far-away amounts are put back together (the missing calories)', () => {
  // Text recognition returns the left column first and the right column after it.
  const pieces = [line('Nutrition Facts', 10, 0, 300, 40), line('Calories', 10, 60, 130, 34), line('Total Fat 8g', 10, 110, 120),
    line('Sodium 160mg', 10, 140, 130), line('Protein 3g', 10, 170, 100), line('230', 300, 52, 70, 48), line('10%', 330, 111, 40), line('7%', 340, 141, 30)];
  const rows = toRows(pieces);
  assert.deepEqual(rows, ['Nutrition Facts', 'Calories 230', 'Total Fat 8g 10%', 'Sodium 160mg 7%', 'Protein 3g']);
  assert.deepEqual(parseNutritionLabel(rows), { calories: 230, protein: 3, fats: 8 });
});

test('rows: a tilted photo still lines up', () => {
  const slope = Math.tan((5 * Math.PI) / 180);
  const tilted = (text, x, y, width) => line(text, x, y + (x + width / 2) * slope - (width * slope) / 2, width, 20 + width * slope, 5);
  const rows = toRows([tilted('Total Fat', 0, 0, 90), tilted('Sodium', 0, 30, 70), tilted('8g', 380, 0, 25), tilted('160mg', 380, 30, 55)]);
  assert.deepEqual(rows, ['Total Fat 8g', 'Sodium 160mg']);
});
