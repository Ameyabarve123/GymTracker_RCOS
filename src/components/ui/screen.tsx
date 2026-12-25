import type { PropsWithChildren, ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { type AnimatedRef } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = PropsWithChildren<{
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  refreshEnabled?: boolean;
  contentStyle?: ViewStyle;
  /** Full-bleed header (usually from ui/header) drawn above the padded content. */
  header?: ReactNode;
  /** Shown on a main tab, above the tab bar. */
  tabBar?: boolean;
  /** Stays at the bottom while the content scrolls, such as a save button. */
  footer?: ReactNode;
  /** Pad for the top safe area when there is no header. */
  edges?: boolean;
  /** Lets a list inside scroll the page while something is being dragged. */
  scrollRef?: AnimatedRef<ScrollView>;
}>;

export function Screen({
  children,
  scroll = true,
  refreshing,
  onRefresh,
  refreshEnabled = true,
  contentStyle,
  header,
  tabBar = false,
  edges = true,
  footer,
  scrollRef,
}: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const padding: ViewStyle = {
    paddingTop: header ? Spacing.two : edges ? insets.top + Spacing.two : Spacing.three,
    paddingBottom: tabBar || footer ? Spacing.four : Spacing.six + insets.bottom,
    paddingHorizontal: Spacing.three + 4,
  };

  if (!scroll) {
    return (
      <View style={[styles.flex, { backgroundColor: theme.background }]}>
        {header}
        <View style={[styles.inner, padding, contentStyle]}>{children}</View>
      </View>
    );
  }

  const Scroller = scrollRef ? Animated.ScrollView : ScrollView;
  const content = (
    <Scroller
      ref={scrollRef}
      style={{ backgroundColor: theme.background }}
      contentContainerStyle={styles.grow}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            enabled={refreshEnabled}
            onRefresh={() => { if (refreshEnabled) onRefresh(); }}
            tintColor={theme.text}
          />
        ) : undefined
      }>
      {header}
      <View style={[styles.inner, padding, contentStyle]}>{children}</View>
    </Scroller>
  );
  if (!footer) return content;
  return (
    <View style={styles.flex}>
      {content}
      {footer}
    </View>
  );
}

/** Bottom bar for a screen's one main action. */
export function Footer({ children }: PropsWithChildren) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.footer,
        { backgroundColor: theme.card, borderTopColor: theme.border, paddingBottom: insets.bottom + Spacing.three - 4 },
      ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flexGrow: 1 },
  footer: { borderTopWidth: 1, paddingHorizontal: Spacing.three + 4, paddingTop: Spacing.three - 4 },
  inner: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    gap: 14,
  },
});
