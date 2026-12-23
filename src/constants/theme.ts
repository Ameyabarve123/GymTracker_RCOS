/**
 * Design tokens. One main color marks everything you can press, plus progress; carbs and fats have
 * their own colors in charts only. People pick a color scheme in Profile.
 */

import '@/global.css';

import { Platform } from 'react-native';

type Palette = {
  text: string;
  textSecondary: string;
  background: string;
  card: string;
  /** Fill for inputs, rows and chips that sit inside a card. */
  backgroundElement: string;
  /** Empty part of progress bars, and the groove of segmented controls. */
  track: string;
  border: string;
  /** The main color: buttons, links, progress and the current tab. */
  tint: string;
  onTint: string;
  /** Quiet fill for secondary buttons, with `tint` text on top. */
  tintSoft: string;
  /** Drag handles and switched-off controls. */
  muted: string;
  danger: string;
  carbs: string;
  fats: string;
  /** Small message bar at the bottom of the screen. */
  notice: string;
  onNotice: string;
  shadow: string;
};

const pine: Palette = {
  text: '#14211C',
  textSecondary: '#56645E',
  background: '#F4F7F5',
  card: '#FFFFFF',
  backgroundElement: '#F4F7F5',
  track: '#E5ECE8',
  border: '#DFE7E3',
  tint: '#0E5C47',
  onTint: '#FFFFFF',
  tintSoft: '#E2EFE9',
  muted: '#84928C',
  danger: '#B3261E',
  carbs: '#D9921F',
  fats: '#5F86BD',
  notice: '#14211C',
  onNotice: '#F4F7F5',
  shadow: '#000000',
};

const blue: Palette = {
  text: '#151A2D',
  textSecondary: '#5A6178',
  background: '#F5F6FA',
  card: '#FFFFFF',
  backgroundElement: '#F5F6FA',
  track: '#E6E9F2',
  border: '#E2E5EF',
  tint: '#2447C6',
  onTint: '#FFFFFF',
  tintSoft: '#E6EBFB',
  muted: '#868DA3',
  danger: '#B3261E',
  carbs: '#DE8A1C',
  fats: '#35A096',
  notice: '#151A2D',
  onNotice: '#F5F6FA',
  shadow: '#000000',
};

const dark: Palette = {
  text: '#F2F4F3',
  textSecondary: '#A6AFAB',
  background: '#111416',
  card: '#1C2023',
  backgroundElement: '#111416',
  track: '#2E3438',
  border: '#2E3438',
  tint: '#FF8F54',
  onTint: '#1A1310',
  tintSoft: '#3A2A21',
  muted: '#6B7478',
  danger: '#FF8A80',
  carbs: '#F0C04C',
  fats: '#7DB2DA',
  notice: '#F2F4F3',
  onNotice: '#111416',
  shadow: '#000000',
};

export const Colors = { pine, blue, dark } as const;

export type ColorScheme = keyof typeof Colors;

export const DEFAULT_SCHEME: ColorScheme = 'pine';

/** The schemes offered in Profile, in order. */
export const SCHEMES: { key: ColorScheme; label: string }[] = [
  { key: 'pine', label: 'Pine' },
  { key: 'blue', label: 'Blue' },
  { key: 'dark', label: 'Dark' },
];

export type ThemeColor = keyof Palette;

/** Manrope faces, loaded in the root layout. Each weight is its own family on Android. */
export const Font = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

export const Fonts = Platform.select({
  ios: { sans: 'system-ui', serif: 'ui-serif', rounded: 'ui-rounded', mono: 'ui-monospace' },
  default: { sans: 'normal', serif: 'serif', rounded: 'normal', mono: 'monospace' },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 12,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

export const MaxContentWidth = 800;
