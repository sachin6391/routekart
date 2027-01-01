import { StyleSheet, View } from 'react-native';
import { colors } from '@/lib/theme';

/** The RouteKart mark: a stop, the road, and the destination. Drawn with views, no image file. */
export function BrandMark() {
  return (
    <View style={styles.tile} accessible={false} importantForAccessibility="no-hide-descendants">
      <View style={styles.start} />
      <View style={styles.dash} />
      <View style={styles.dash} />
      <View style={styles.end}>
        <View style={styles.endDot} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    height: 52,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: colors.card,
  },
  start: { width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text },
  dash: { width: 9, height: 4, borderRadius: 2, backgroundColor: colors.primary },
  end: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.card },
});
