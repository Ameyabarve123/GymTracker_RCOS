import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Font, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const SHOWN_FOR = 6000;

/** Short message at the bottom of the screen with a way back. Give it a new `key` per message. */
export function UndoBar({ message, onUndo, onDone }: { message: string; onUndo: () => void; onDone: () => void }) {
  const theme = useTheme();
  useEffect(() => {
    const timer = setTimeout(onDone, SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <View accessibilityLiveRegion="polite" style={[styles.bar, { backgroundColor: theme.notice }]}>
      <Text numberOfLines={1} style={[styles.message, { color: theme.onNotice }]}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onUndo} style={styles.button}>
        <Text style={[styles.undo, { color: theme.onNotice }]}>Undo</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: Spacing.three + 4,
    right: Spacing.three + 4,
    bottom: 12,
    minHeight: 52,
    borderRadius: Radius.md,
    paddingLeft: 18,
    paddingRight: 8,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 12,
  },
  message: { flex: 1, fontSize: 15, fontFamily: Font.semibold },
  button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  undo: { fontSize: 15, fontFamily: Font.bold, textDecorationLine: 'underline' },
});
