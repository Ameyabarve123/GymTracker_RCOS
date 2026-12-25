let formatter: Intl.NumberFormat | undefined;

/** Same text as `value.toLocaleString()`, which on Android sets up the language rules again on every call. */
export function formatNumber(value: number): string {
  formatter ??= new Intl.NumberFormat();
  return formatter.format(value);
}
