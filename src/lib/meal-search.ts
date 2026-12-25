type Searchable = { name: string };

/** Lowercase and strip accents so "creme" finds "Crème brûlée". */
function normalize(text: string) {
  // Plain names have no accents to strip, and `normalize` is slow on Android.
  const plain = /^[\x20-\x7e]*$/.test(text) ? text : text.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return plain.toLowerCase().trim();
}

/** Names do not change while typing, so each is prepared once instead of once per letter. */
const prepared = new WeakMap<Searchable, string>();

function preparedName(meal: Searchable) {
  let name = prepared.get(meal);
  if (name === undefined) {
    name = normalize(meal.name);
    prepared.set(meal, name);
  }
  return name;
}

/**
 * Free-text search over meal names. Every word in the query must appear somewhere in the
 * name, in any order ("rice chicken" finds "Chicken rice bowl").
 */
export function searchMeals<T extends Searchable>(meals: readonly T[], query: string): T[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return meals.filter((meal) => {
    const name = preparedName(meal);
    return words.every((word) => name.includes(word));
  });
}
