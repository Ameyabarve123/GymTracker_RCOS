import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/lib/color-scheme';

/** Colors of the scheme picked in Profile. */
export function useTheme() {
  return Colors[useColorScheme().scheme];
}
